import base64
import binascii
import io
import re
import zipfile
from xml.etree import ElementTree

from community import text


def extract(data):
    filename = text(data, "filename", 180, 1).lower()
    value = data.get("content")
    if not isinstance(value, str) or not 1 <= len(value) <= 2_800_000:
        raise ValueError("Plik CV może mieć do 2 MB.")
    try:
        raw = base64.b64decode(value, validate=True)
        if len(raw) > 2_097_152:
            raise ValueError("Plik CV może mieć do 2 MB.")
        if filename.endswith(".txt"):
            content = raw.decode("utf-8-sig")
        elif filename.endswith(".docx"):
            with zipfile.ZipFile(io.BytesIO(raw)) as archive:
                entry = archive.getinfo("word/document.xml")
                if entry.file_size > 1_000_000:
                    raise ValueError("Dokument jest zbyt obszerny.")
                document = ElementTree.fromstring(archive.read(entry))
                content = "\n".join(" ".join(paragraph.itertext()) for paragraph in document.iter("{*}p"))
        elif filename.endswith(".pdf"):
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
        else:
            raise ValueError("Wybierz CV w formacie PDF, DOCX lub TXT.")
    except (binascii.Error, UnicodeError, zipfile.BadZipFile, KeyError, ElementTree.ParseError) as error:
        raise ValueError("Nie można odczytać pliku CV.") from error
    content = re.sub(r"\b\S+@\S+\b|(?:\+\d{2}[ -]?)?(?:\d[ -]?){9,}", "[pominięto]", content).strip()
    if len(content) < 20:
        raise ValueError("W CV nie znaleziono tekstu. Użyj pliku tekstowego lub PDF z zaznaczalnym tekstem.")
    return content[:9000]
