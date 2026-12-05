import base64
import binascii
import io
import re
import shutil
import subprocess
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree

from community import text

MAX_BYTES = 10 * 1024 * 1024
MAX_B64 = ((MAX_BYTES + 2) // 3) * 4
IMAGE_EXTENSIONS = {".png": "PNG", ".jpg": "JPEG", ".jpeg": "JPEG", ".webp": "WEBP"}


def prepare_image(raw, expected):
    try:
        from PIL import Image, ImageOps, UnidentifiedImageError
    except ImportError as error:
        raise ValueError("Zainstaluj Pillow w środowisku lokalnego API, aby wczytać zdjęcie CV.") from error
    try:
        with Image.open(io.BytesIO(raw)) as opened:
            if opened.format != expected or opened.width * opened.height > 32_000_000:
                raise ValueError("Sprawdź format i rozdzielczość obrazu CV.")
            if getattr(opened, "n_frames", 1) != 1:
                raise ValueError("Wybierz pojedyncze zdjęcie CV.")
            image = ImageOps.exif_transpose(opened)
            image.thumbnail((1800, 1800))
            output = io.BytesIO()
            image.convert("RGB").save(output, "JPEG", quality=88)
            return base64.b64encode(output.getvalue()).decode("ascii")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise ValueError("Nie można odczytać obrazu CV.") from error


def scanned_pdf(raw):
    renderer = shutil.which("pdftoppm")
    if not renderer:
        raise ValueError("PDF nie zawiera tekstu. Zapisz strony jako obrazy PNG/JPG lub zainstaluj Poppler (pdftoppm).")
    with TemporaryDirectory() as working:
        try:
            subprocess.run([renderer, "-f", "1", "-l", "3", "-scale-to", "1800", "-png", "-", str(Path(working) / "page")],
                           input=raw, capture_output=True, timeout=25, check=True)
        except (OSError, subprocess.SubprocessError) as error:
            raise ValueError("Nie można odczytać stron skanu PDF.") from error
        files = sorted(Path(working).glob("page-*.png"))
        if not files:
            raise ValueError("PDF nie zawiera stron do odczytu.")
        return [prepare_image(path.read_bytes(), "PNG") for path in files]


def extract(data):
    suffix = Path(text(data, "filename", 180, 1)).suffix.lower()
    value = data.get("content")
    if not isinstance(value, str) or not 1 <= len(value) <= MAX_B64:
        raise ValueError("Plik CV może mieć do 10 MB.")
    try:
        raw = base64.b64decode(value, validate=True)
        if len(raw) > MAX_BYTES:
            raise ValueError("Plik CV może mieć do 10 MB.")
        if suffix in IMAGE_EXTENSIONS:
            return "", [prepare_image(raw, IMAGE_EXTENSIONS[suffix])]
        if suffix in (".txt", ".md"):
            content = raw.decode("utf-8-sig")
        elif suffix == ".docx":
            with zipfile.ZipFile(io.BytesIO(raw)) as archive:
                entry = archive.getinfo("word/document.xml")
                if entry.file_size > 1_000_000:
                    raise ValueError("Dokument jest zbyt obszerny.")
                document = ElementTree.fromstring(archive.read(entry))
                content = "\n".join(" ".join(paragraph.itertext()) for paragraph in document.iter("{*}p"))
        elif suffix == ".pdf":
            try:
                from pypdf import PdfReader
                from pypdf.errors import PdfReadError
            except ImportError as error:
                raise ValueError("Zainstaluj pypdf w środowisku lokalnego API, aby wczytać PDF.") from error
            try:
                reader = PdfReader(io.BytesIO(raw))
                if reader.is_encrypted:
                    raise ValueError("Zapisz CV jako PDF bez hasła.")
                content = "\n".join(page.extract_text() or "" for page in reader.pages[:8])
            except (PdfReadError, TypeError, RecursionError) as error:
                raise ValueError("PDF jest uszkodzony lub nie można odczytać tekstu.") from error
            if len(content.strip()) < 20:
                return "", scanned_pdf(raw)
        else:
            raise ValueError("Wybierz CV w formacie PDF, DOCX, TXT, MD, PNG, JPG lub WebP.")
    except (binascii.Error, UnicodeError, zipfile.BadZipFile, KeyError, ElementTree.ParseError) as error:
        raise ValueError("Nie można odczytać pliku CV.") from error
    content = redact(content).strip()
    if len(content) < 20:
        raise ValueError("W CV nie znaleziono tekstu. Wybierz inny plik.")
    return content[:9000], []


def redact(content):
    return re.sub(r"\b\S+@\S+\b|(?:\+\d{2}[ -]?)?(?:\d[ -]?){9,}", "[pominięto]", content)
