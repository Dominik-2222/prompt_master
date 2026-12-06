"""Install live NoterAI tables and optionally connect fixture offers to local test accounts."""
import argparse
import json
from pathlib import Path
import secrets
import sys

import psycopg

from setup import private_write

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "local"))
from community import hash_password


def upgrade(database, demo_accounts):
    config = dict(line.split("=", 1) for line in (ROOT / "postgres.local").read_text().splitlines()
                  if "=" in line and not line.startswith("#"))
    with psycopg.connect(host="127.0.0.1", port=55432, dbname=database, user="promptandget",
                         password=config["PAG_POSTGRES_PASSWORD"]) as db:
        db.execute("SELECT pg_advisory_xact_lock(277504)")
        db.execute(Path(__file__).with_name("noter.sql").read_text(), prepare=False)
        db.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON noter_events, noter_notifications TO pag_app")
        db.execute("GRANT USAGE, SELECT ON SEQUENCE noter_events_id_seq TO pag_app")
        if demo_accounts:
            seed(db, database)


def seed(db, database):
    path = ROOT / "data" / f"konta-testowe-{database}.md"
    path.parent.mkdir(exist_ok=True)
    records = {row[0]: row[1] for fixture in ("seed.json", "service_demo.json")
               for row in json.loads((ROOT / "local" / fixture).read_text())}
    existing = {}
    if path.exists():
        for line in path.read_text().splitlines():
            if line.startswith("| ") and "@promptandget.test" in line:
                _, _, address, password, _ = line.split("|")
                existing[address.strip()[1:-1]] = password.strip()[1:-1]
    credentials = {}
    for key, name in records.items():
        uid = "fixture-" + key
        email = key + "@promptandget.test"
        account = db.execute("SELECT id,email FROM accounts WHERE id=%s OR email=%s", (uid, email)).fetchone()
        if account and account != (uid, email):
            continue
        if account and email not in existing:
            raise RuntimeError(f"Brakuje hasła istniejącego konta testowego {email} w {path.name}.")
        credentials[key] = (name, email, existing.get(email) or secrets.token_urlsafe(15))

    # Save the generated passwords before applying the transactional account changes.
    private_write(path, "# Konta testowe PromptAndGet\n\n"
                  f"Baza lokalna `{database}`. Są to fikcyjne konta przeznaczone do testów.\n\n"
                  "| Osoba | E-mail | Hasło |\n| --- | --- | --- |\n"
                  + "".join(f"| {name} | `{email}` | `{password}` |\n"
                            for name, email, password in credentials.values()))
    for key, (name, email, password) in credentials.items():
        uid = "fixture-" + key
        if not db.execute("SELECT 1 FROM accounts WHERE id=%s", (uid,)).fetchone():
            salt = secrets.token_bytes(16)
            db.execute("INSERT INTO accounts VALUES (%s,%s,%s,%s,%s)", (uid, name, email, hash_password(password, salt), salt))
        db.execute("""UPDATE profiles SET owner_id=%s,demo=0 WHERE id=%s AND owner_id IS NULL AND demo=1""", (uid, key))
        if key in {"ola", "lena", "adam"}:
            examples = {
                "ola": ("Szukam projektora na sobotę", "Organizuję sąsiedzki pokaz filmowy we Wrzeszczu. Potrzebuję projektora z HDMI na jeden wieczór.", "Gdańsk", "thing", "lend"),
                "lena": ("Szukam pomocy przy regulacji roweru", "Tylny hamulec ociera o tarczę. Chętnie podjadę do kogoś na Podgórzu z rowerem.", "Kraków", "skill", "help"),
                "adam": ("Szukam statywu do telefonu", "Pożyczę statyw do nagrania warsztatu na Mokotowie. Odbiorę i oddam tego samego dnia.", "Warszawa", "thing", "lend"),
            }
            title, description, city, kind, mode = examples[key]
            db.execute("""INSERT INTO profiles(id,owner_id,name,title,description,city,kind,mode,availability,direction)
                          VALUES (%s,%s,%s,%s,%s,%s,%s,%s,'Po uzgodnieniu','request') ON CONFLICT (id) DO NOTHING""",
                       ("fixture-request-" + key, uid, name, title, description, city, kind, mode))
    print(f"Konta testowe: {len(credentials)}. Dane logowania: {path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", default="promptandget")
    parser.add_argument("--accounts", action="store_true")
    args = parser.parse_args()
    upgrade(args.database, args.accounts)
