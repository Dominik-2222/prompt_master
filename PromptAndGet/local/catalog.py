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
MODES = {"give": "Oddam", "lend": "Pożyczę", "help": "Pomogę", "swap": "Wymienię", "sell": "Sprzedam"}
SPECIALTIES = {"elektryk": "Elektryka", "hydraulik": "Hydraulika", "zlota-raczka": "Montaż i naprawy",
               "malarz": "Malowanie i wykończenia", "agd": "Serwis AGD", "slusarz": "Ślusarstwo"}
TEXT_FIELDS = {"name": 60, "title": 100, "city": 60, "availability": 120, "description": 700, "contact": 150}
CONTACT_EMAIL = re.compile(r"[a-zA-Z0-9._+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}")


@contextmanager
def database():
    if os.getenv("PROMPTANDGET_POSTGRES_URL"):
        import postgres_store
        with postgres_store.database() as connection:
            yield postgres_store.Repository(connection)
        return
    connection = sqlite3.connect(DATABASE)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def initialize():
    if os.getenv("PROMPTANDGET_POSTGRES_URL"):
        with database() as connection:
            connection.execute("SELECT id FROM profiles LIMIT 1")
        return
    DATABASE.parent.mkdir(parents=True, exist_ok=True)
    with database() as connection:
        connection.execute("PRAGMA journal_mode = WAL")
        # Execute migrations and seeds under one write lock so a retry never leaves a half-applied schema.
        connection.execute("BEGIN IMMEDIATE")
        version = connection.execute("PRAGMA user_version").fetchone()[0]
        if version < 1:
            apply_sql(connection, "schema.sql")
            for seed in json.loads((ROOT / "seed.json").read_text()):
                connection.execute("""INSERT OR IGNORE INTO profiles
                    (id, name, title, kind, mode, city, availability, description, tags_json, signals_json, remote, demo)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)""",
                    [*seed[:8], json.dumps(seed[8], ensure_ascii=False), json.dumps(seed[9], ensure_ascii=False), seed[10]])
        if version < 2:
            apply_sql(connection, "migration_002.sql")
            for item in json.loads((ROOT / "market_seed.json").read_text()):
                connection.execute("""INSERT INTO market_items
                   (id,title,category,condition,condition_note,price,city,seller,image,description,specs)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?)""", [*item[:10], json.dumps(item[10], ensure_ascii=False)])
            connection.execute("PRAGMA user_version = 2")
        if version < 3:
            apply_sql(connection, "migration_003.sql")
            for position, item in enumerate(json.loads((ROOT / "market_v3.json").read_text()), 1):
                connection.execute("""UPDATE market_items
                   SET export_id=?, title=?, category=?, condition=?, condition_note=?, price=?,
                       city=?, seller=?, description=?, specs=?, display_order=? WHERE id=?""",
                   [*item[1:10], json.dumps(item[10], ensure_ascii=False), position, item[0]])
            connection.execute("PRAGMA user_version = 3")

        if version < 4:
            apply_sql(connection, "migration_004.sql")
            for identifier, name, title, specialty, price, district, description, label in json.loads(
                    (ROOT / "service_demo.json").read_text()):
                connection.execute("""INSERT OR IGNORE INTO profiles
                    (id,name,title,kind,mode,city,availability,description,demo,tags_json,specialty,demo_price)
                    VALUES (?,?,?,'skill','help','Kraków','Termin do uzgodnienia',?,1,?,?,?)""",
                    (identifier, name, title, f"{description} Dzielnica: {district}.",
                     json.dumps([label, district], ensure_ascii=False), specialty, price))
            connection.execute("PRAGMA user_version = 4")
        if version < 5:
            apply_sql(connection, "migration_005.sql")
            for identifier, services in json.loads((ROOT / "service_prices.json").read_text()).items():
                connection.execute("UPDATE profiles SET services_json=? WHERE id=? AND demo=1",
                                   (json.dumps(services, ensure_ascii=False), identifier))
            connection.execute("PRAGMA user_version = 5")
        if version < 6:
            apply_sql(connection, "migration_006.sql")
            for identifier, availability in json.loads((ROOT / "service_availability.json").read_text()).items():
                connection.execute("UPDATE profiles SET demo_meta_json=? WHERE id=? AND demo=1",
                                   (json.dumps(availability, ensure_ascii=False), identifier))
            connection.execute("PRAGMA user_version = 6")
        if version < 7:
            apply_sql(connection, "migration_007.sql")
            connection.execute("PRAGMA user_version = 7")
        if version < 8:
            connection.execute("ALTER TABLE profiles ADD COLUMN archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1))")
            connection.execute("PRAGMA user_version = 8")


def apply_sql(connection, filename):
    for statement in (ROOT / filename).read_text().split(";"):
        if statement.strip():
            connection.execute(statement)


def profile(row, user_id=None):
    result = dict(row)
    result.pop("rowid", None)
    result.pop("archived", None)
    owner = result.pop("owner_id")
    for field, value in (("direction", "offer"), ("listing_price", None), ("price_unit", "total"), ("quantity_available", 1)):
        result.setdefault(field, value)
    result["demo_meta"] = json.loads(result.pop("demo_meta_json")) or None
    result["owned"] = not result["demo"] and owner is not None and owner == user_id
    result["messageable"] = owner is not None and owner != user_id
    result["bookable"] = result["messageable"] and result["direction"] == "offer"
    for field in ("tags", "signals", "services"):
        result[field] = json.loads(result.pop(field + "_json"))
    for field in ("active", "remote", "demo"):
        result[field] = bool(result[field])
    return result


def profiles(user_id=None):
    with database() as connection:
        return [profile(row, user_id) for row in connection.execute("""
            SELECT * FROM profiles WHERE archived=0 AND (active=1 OR (demo=0 AND owner_id=?))
            ORDER BY demo, updated_at DESC, rowid
            """, (user_id,))]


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
    if result["contact"] and not CONTACT_EMAIL.fullmatch(result["contact"]):
        raise ValueError("Wpisz poprawny adres e-mail.")
    specialty = data.get("specialty", "")
    if not isinstance(specialty, str) or specialty and specialty not in SPECIALTIES:
        raise ValueError("Wybierz znaną specjalizację.")
    result["specialty"] = specialty if result["kind"] == "skill" else ""
    years = data.get("experience_years")
    if years is not None and (type(years) is not int or not 0 <= years <= 80):
        raise ValueError("Liczba lat doświadczenia musi być od 0 do 80.")
    result["experience_years"] = years if result["kind"] == "skill" else None
    services = data.get("services", [])
    if not isinstance(services, list) or len(services) > 8:
        raise ValueError("Dodaj maksymalnie osiem pozycji cennika.")
    result["services"] = []
    if result["kind"] == "skill":
        for service in services:
            if not isinstance(service, dict):
                raise ValueError("Sprawdź pozycję cennika.")
            name, price = service.get("name"), service.get("price")
            if not isinstance(name, str) or not 1 <= len(name.strip()) <= 100 or type(price) is not int or not 0 <= price <= 10_000_000:
                raise ValueError("Podaj nazwę pozycji i cenę od 0 do 100 000 zł.")
            result["services"].append({"name": name.strip(), "price": price})
    result["tags"] = clean_list(data.get("tags", []), 6, 32)
    result["signals"] = clean_list(data.get("signals", []), 6, 64)
    return result


def save(data, identifier=None, user_id=None):
    values = draft(data)
    if values["mode"] == "sell" and not os.getenv("PROMPTANDGET_POSTGRES_URL"):
        raise ValueError("Dodawanie sprzedaży wymaga aktywnej bazy PostgreSQL.")
    for flag in ("remote", "active"):
        values[flag] = int(values[flag])
    for field in ("tags", "signals", "services"):
        values[field + "_json"] = json.dumps(values.pop(field), ensure_ascii=False)
    with database() as connection:
        if os.getenv("PROMPTANDGET_POSTGRES_URL"):
            direction = data.get("direction", "offer")
            unit = data.get("price_unit", "total")
            price = data.get("listing_price")
            quantity = data.get("quantity_available", 1)
            if direction not in ("offer", "request") or unit not in ("total", "item", "hour", "day"):
                raise ValueError("Sprawdź kierunek ogłoszenia i jednostkę ceny.")
            if price is not None and (type(price) is not int or not 0 <= price <= 100_000_000):
                raise ValueError("Podaj poprawną cenę.")
            if type(quantity) is not int or not 0 <= quantity <= 100_000:
                raise ValueError("Podaj poprawną liczbę sztuk.")
            if values["mode"] == "give" and (price not in (None, 0) or any(
                entry["price"] for entry in json.loads(values["services_json"])
            )):
                raise ValueError("Ogłoszenie „Oddam” może być tylko bezpłatne.")
            connection.execute("BEGIN IMMEDIATE")
            values.update(direction=direction, price_unit=unit, listing_price=price, quantity_available=quantity)
        columns = list(values)
        if identifier is None:
            identifier = uuid4().hex
            placeholders = ",".join("?" for _ in columns)
            connection.execute(f"INSERT INTO profiles (id,owner_id,{','.join(columns)}) VALUES (?,?,{placeholders})",
                               (identifier, user_id, *values.values()))
        else:
            assignments = ",".join(f"{column}=?" for column in columns)
            updated = connection.execute(f"""UPDATE profiles SET {assignments}, updated_at=CURRENT_TIMESTAMP
                                         WHERE id=? AND demo=0 AND archived=0 AND owner_id=?""", (*values.values(), identifier, user_id))
            if not updated.rowcount:
                raise KeyError(identifier)
        return profile(connection.execute("SELECT * FROM profiles WHERE id=?", (identifier,)).fetchone(), user_id)


def archive(identifier, user_id):
    with database() as connection:
        connection.execute("BEGIN IMMEDIATE")
        changed = connection.execute("""UPDATE profiles SET active=0,archived=1,updated_at=CURRENT_TIMESTAMP
                                      WHERE id=? AND owner_id=? AND demo=0 AND archived=0""", (identifier, user_id))
        if not changed.rowcount:
            raise KeyError(identifier)


def normalized(text):
    folded = unicodedata.normalize("NFKD", text.casefold().replace("ł", "l"))
    return "".join(char for char in folded if not unicodedata.combining(char))
