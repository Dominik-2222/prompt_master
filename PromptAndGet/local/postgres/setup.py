"""Prepare and verify a local PostgreSQL database before switching the application."""
import argparse
import json
import os
from pathlib import Path
import secrets
from urllib.parse import quote

import psycopg
from psycopg import sql

from index import initialize
from migrate import migrate

ROOT = Path(__file__).resolve().parents[2]


def private_write(path, data):
    temporary = path.with_suffix(path.suffix + ".tmp")
    with os.fdopen(os.open(temporary, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as file:
        file.write(data)
    temporary.replace(path)


def setup(snapshot, database="promptandget", activate=False):
    secrets_path = ROOT / "postgres.local"
    raw_settings = secrets_path.read_text()
    settings = dict(line.split("=", 1) for line in raw_settings.splitlines() if "=" in line and not line.startswith("#"))
    admin_password = quote(settings["PAG_POSTGRES_PASSWORD"], safe="")
    app_password = settings.get("PAG_POSTGRES_APP_PASSWORD")
    if not app_password:
        app_password = secrets.token_urlsafe(27)
        private_write(secrets_path, raw_settings.rstrip("\n") + f"\nPAG_POSTGRES_APP_PASSWORD={app_password}\n")
    admin = f"postgresql://promptandget:{admin_password}@127.0.0.1:55432/{quote(database,safe='')}"
    report = migrate(snapshot, admin)
    initialize(admin)
    with psycopg.connect(admin) as db:
        role = sql.Identifier("pag_app")
        if not db.execute("SELECT 1 FROM pg_roles WHERE rolname='pag_app'").fetchone():
            db.execute(sql.SQL("CREATE ROLE {} LOGIN PASSWORD {}").format(role, sql.Literal(app_password)))
        db.execute(sql.SQL("GRANT CONNECT ON DATABASE {} TO {}").format(sql.Identifier(database), role))
        db.execute(sql.SQL("GRANT USAGE ON SCHEMA public TO {}").format(role))
        names = sql.SQL(",").join(map(sql.Identifier, (*report, "search_preferences", "search_documents", "search_embeddings", "noter_events", "noter_notifications")))
        db.execute(sql.SQL("GRANT SELECT, INSERT, UPDATE, DELETE ON {} TO {}").format(names, role))
        db.execute(sql.SQL("GRANT SELECT ON localities TO {}").format(role))
        db.execute(sql.SQL("GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {}").format(role))
    app_dsn = f"postgresql://pag_app:{quote(app_password,safe='')}@127.0.0.1:55432/{quote(database,safe='')}"
    with psycopg.connect(app_dsn) as db:
        assert db.execute("SELECT count(*) FROM profiles").fetchone()[0] == report["profiles"]["count"]
        assert not db.execute("SELECT rolsuper FROM pg_roles WHERE rolname=current_user").fetchone()[0]
        assert db.execute("SELECT count(*) FROM search_documents").fetchone()[0] == report["profiles"]["count"] + report["market_items"]["count"]
    report_path = ROOT / "data" / f"report-{database}.json"
    private_write(report_path, json.dumps(report, indent=2) + "\n")
    if activate:
        if database != "promptandget":
            raise ValueError("Aktywować można wyłącznie główną bazę promptandget.")
        env_path = ROOT / ".env.local"
        lines = env_path.read_text().splitlines() if env_path.exists() else []
        config = [line for line in lines if not line.startswith("PROMPTANDGET_POSTGRES_URL=")]
        private_write(env_path, "\n".join([*config, f"PROMPTANDGET_POSTGRES_URL={app_dsn}"]) + "\n")
    print(f"Zgodna zawartość {len(report)} tabel. Raport: {report_path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--database", default="promptandget")
    parser.add_argument("--activate", action="store_true")
    args = parser.parse_args()
    setup(args.snapshot, args.database, args.activate)
