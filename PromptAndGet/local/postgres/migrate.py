"""Copy a verified SQLite snapshot to an empty PostgreSQL database atomically."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sqlite3

import psycopg
from psycopg import sql

HERE = Path(__file__).resolve().parent
TABLES = (
    "accounts", "profiles", "sessions", "bookmarks", "messages", "bookings", "reviews",
    "archived_support_tickets", "archived_support_messages", "market_items", "market_orders",
    "noter_searches", "demo_hires",
)
ROW_IDS = {"profiles", "messages", "bookings", "market_items", "market_orders", "demo_hires"}
IDENTITIES = {"archived_support_messages", "noter_searches"}


def fingerprint(rows):
    serialized = sorted(json.dumps(list(row), ensure_ascii=False, default=lambda value: {"bytes": value.hex()}) for row in rows)
    return {"count": len(serialized), "sha256": hashlib.sha256("\n".join(serialized).encode()).hexdigest()}


def migrate(source, target):
    with sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True) as original, psycopg.connect(target) as db:
        original.execute("BEGIN")
        if original.execute("PRAGMA user_version").fetchone()[0] not in (7, 8):
            raise ValueError("Oczekiwano kopii SQLite w wersji 7 lub 8.")
        if original.execute("PRAGMA integrity_check").fetchall() != [("ok",)] or original.execute("PRAGMA foreign_key_check").fetchall():
            raise ValueError("Kopia SQLite nie przeszła kontroli integralności.")
        db.execute("SELECT pg_advisory_xact_lock(277504)")
        create = db.execute("SELECT to_regclass('public.accounts') IS NULL").fetchone()[0]
        if create:
            db.execute((HERE / "schema.sql").read_text(), prepare=False)
        report = {}
        for table in TABLES:
            columns = [row[1] for row in original.execute(f'PRAGMA table_info("{table}")')]
            if table in ROW_IDS:
                columns.append("rowid")
            fields = sql.SQL(",").join(map(sql.Identifier, columns))
            selection = ",".join(f'"{name}"' for name in columns)
            records = original.execute(f'SELECT {selection} FROM "{table}"').fetchall()
            if create and records:
                insert = sql.SQL("INSERT INTO {} ({}) VALUES ({})").format(
                    sql.Identifier(table), fields, sql.SQL(",").join(sql.Placeholder() for _ in columns))
                with db.cursor() as cursor:
                    cursor.executemany(insert, records)
            copied = db.execute(sql.SQL("SELECT {} FROM {}").format(fields, sql.Identifier(table))).fetchall()
            before, after = fingerprint(records), fingerprint(copied)
            if before != after:
                raise ValueError(f"{table}: różnica danych. Transakcja została wycofana.")
            report[table] = before
            if create and (table in ROW_IDS or table in IDENTITIES):
                identity = "rowid" if table in ROW_IDS else "id"
                highest = max((row[columns.index(identity)] for row in records), default=0)
                db.execute("SELECT setval(pg_get_serial_sequence(%s,%s),%s,false)", (table, identity, highest + 1))
        return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    args = parser.parse_args()
    print(json.dumps(migrate(args.snapshot, os.environ["PROMPTANDGET_POSTGRES_URL"]), indent=2))
