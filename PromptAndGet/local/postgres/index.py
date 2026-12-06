"""Install or rebuild the transactional search projection, reusing valid embeddings."""
import argparse
import os
from pathlib import Path

import psycopg

HERE = Path(__file__).resolve().parent


def initialize(dsn, rebuild=False):
    with psycopg.connect(dsn) as db:
        db.execute("SELECT pg_advisory_xact_lock(277504)")
        db.execute((HERE / "search.sql").read_text(), prepare=False)
        if rebuild:
            db.execute("DELETE FROM search_documents")
        db.execute("""UPDATE profiles p SET title=p.title WHERE NOT EXISTS
                       (SELECT FROM search_documents d WHERE d.id='profile:' || p.id)""")
        db.execute("""UPDATE market_items m SET title=m.title WHERE NOT EXISTS
                       (SELECT FROM search_documents d WHERE d.id='market:' || m.id)""")
        if rebuild:
            db.execute("DELETE FROM search_embeddings e WHERE NOT EXISTS (SELECT FROM search_documents d WHERE d.hash=e.hash)")
        db.execute((HERE / "noter.sql").read_text(), prepare=False)
        return db.execute("SELECT count(*) FROM search_documents").fetchone()[0]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rebuild", action="store_true")
    args = parser.parse_args()
    print(f"Dokumenty w indeksie: {initialize(os.environ['PROMPTANDGET_POSTGRES_URL'], args.rebuild)}")
