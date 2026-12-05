import json
import os
import re
import sqlite3
import unicodedata
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parent
DATABASE = Path(os.getenv("PROMPTANDGET_DB", ROOT.parent / "data" / "promptandget.sqlite3"))
KINDS = {"thing": "Rzeczy", "skill": "Umiejętności", "time": "Czas"}
MODES = {"give": "Oddam", "lend": "Pożyczę", "help": "Pomogę", "swap": "Wymienię"}
TEXT_FIELDS = {"name": 60, "title": 100, "city": 60, "availability": 120, "description": 700, "contact": 150}


@contextmanager
def database():
    connection = sqlite3.connect(DATABASE)
    connection.row_factory = sqlite3.Row
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def initialize():
    DATABASE.parent.mkdir(parents=True, exist_ok=True)
    with database() as connection:
        connection.execute("PRAGMA journal_mode = WAL")
        version = connection.execute("PRAGMA user_version").fetchone()[0]
        if version == 0:
            connection.executescript((ROOT / "schema.sql").read_text())
            for seed in json.loads((ROOT / "seed.json").read_text()):
                connection.execute("""INSERT OR IGNORE INTO profiles
                    (id, name, title, kind, mode, city, availability, description, tags_json, signals_json, remote, demo)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)""",
                    [*seed[:8], json.dumps(seed[8], ensure_ascii=False), json.dumps(seed[9], ensure_ascii=False), seed[10]])
            connection.execute("PRAGMA user_version = 1")


def profile(row):
    result = dict(row)
    for field in ("tags", "signals"):
        result[field] = json.loads(result.pop(field + "_json"))
    for field in ("active", "remote", "demo"):
        result[field] = bool(result[field])
    return result


def profiles():
    with database() as connection:
        return [profile(row) for row in connection.execute("SELECT * FROM profiles ORDER BY demo, updated_at DESC, rowid")]


def clean_list(values, size, limit):
    if not isinstance(values, list) or len(values) > size:
        raise ValueError(f"Wpisz maksymalnie {size} pozycji.")
    if any(not isinstance(item, str) or len(item.strip()) > limit for item in values):
        raise ValueError(f"Każda pozycja może mieć do {limit} znaków.")
    return list(dict.fromkeys(item.strip() for item in values if item.strip()))


def draft(data):
    result = {}
    for field, limit in TEXT_FIELDS.items():
        value = data.get(field, "")
        if not isinstance(value, str) or len(value.strip()) > limit:
            raise ValueError(f"Pole {field} może mieć do {limit} znaków.")
        if field != "contact" and not value.strip():
            raise ValueError("Uzupełnij wymagane pola.")
        result[field] = value.strip()
    for field, options in (("kind", KINDS), ("mode", MODES)):
        value = data.get(field)
        if not isinstance(value, str) or value not in options:
            raise ValueError("Wybierz poprawną kategorię i sposób dzielenia się.")
        result[field] = value
    for field, default in (("remote", False), ("active", True)):
        value = data.get(field, default)
        if not isinstance(value, bool):
            raise ValueError("Sprawdź ustawienia dostępności.")
        result[field] = value
    if result["contact"] and not re.fullmatch(r"[a-zA-Z0-9._+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}", result["contact"]):
        raise ValueError("Wpisz poprawny adres e-mail.")
    result["tags"] = clean_list(data.get("tags", []), 6, 32)
    result["signals"] = clean_list(data.get("signals", []), 6, 64)
    return result


def save(data, identifier=None):
    values = draft(data)
    for field in ("tags", "signals"):
        values[field + "_json"] = json.dumps(values.pop(field), ensure_ascii=False)
    columns = list(values)
    with database() as connection:
        if identifier is None:
            identifier = uuid4().hex
            placeholders = ",".join("?" for _ in columns)
            connection.execute(f"INSERT INTO profiles (id,{','.join(columns)}) VALUES (?,{placeholders})",
                               (identifier, *values.values()))
        else:
            assignments = ",".join(f"{column}=?" for column in columns)
            updated = connection.execute(f"""UPDATE profiles SET {assignments}, updated_at=CURRENT_TIMESTAMP
                                         WHERE id=? AND demo=0""", (*values.values(), identifier))
            if not updated.rowcount:
                raise KeyError(identifier)
        return profile(connection.execute("SELECT * FROM profiles WHERE id=?", (identifier,)).fetchone())


def normalized(text):
    folded = unicodedata.normalize("NFKD", text.casefold().replace("ł", "l"))
    return "".join(char for char in folded if not unicodedata.combining(char))
