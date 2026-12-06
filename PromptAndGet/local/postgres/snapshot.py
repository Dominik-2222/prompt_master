"""Write a verified, private, WAL-consistent SQLite backup and table inventory."""
import argparse
import json
import os
from pathlib import Path
import sqlite3

from migrate import TABLES, fingerprint


def backup(source, destination):
    with sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True) as db:
        os.close(os.open(destination, os.O_CREAT | os.O_EXCL | os.O_RDWR, 0o600))
        with sqlite3.connect(destination) as snapshot:
            db.backup(snapshot)
            if snapshot.execute("PRAGMA integrity_check").fetchall() != [("ok",)] or snapshot.execute("PRAGMA foreign_key_check").fetchall():
                raise ValueError("Kopia SQLite nie przeszła kontroli integralności.")
            definitions = snapshot.execute("SELECT name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").fetchall()
            report = {"schema": dict(definitions), "tables": {
                table: fingerprint(snapshot.execute(f'SELECT * FROM "{table}"')) for table in TABLES
            }}
    report_path = destination.with_suffix(".json")
    with os.fdopen(os.open(report_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as file:
        json.dump(report, file, indent=2)
    print(f"SQLite: {len(TABLES)} tabel, kopia i raport w {destination.parent}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    backup(args.source, args.destination)
