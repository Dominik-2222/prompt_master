"""Small current-catalogue comparison of SQLite BM25 and PostgreSQL FTS."""
import json
import os
import sqlite3

import psycopg

from benchmark import evaluate
from benchmark_api import CASES

QUERIES = ("wiertarka weekend", "elektryk gniazdka", "pompka rowerowa", "wiertarko wkretarka dewalt")
LABELS = [[identifier] for _, identifier in CASES[:4]]

with psycopg.connect(os.environ["PROMPTANDGET_POSTGRES_URL"]) as db, sqlite3.connect(":memory:") as sqlite:
    rows = db.execute("SELECT source_id,pag_search_text(title),search_text FROM search_documents WHERE active=1").fetchall()
    sqlite.execute("CREATE VIRTUAL TABLE catalogue USING fts5(id UNINDEXED,title,body, tokenize='unicode61')")
    sqlite.executemany("INSERT INTO catalogue VALUES (?,?,?)", rows)

    def bm25(query):
        expression = " OR ".join(word + "*" for word in query.split())
        return [r[0] for r in sqlite.execute("""SELECT id FROM catalogue WHERE catalogue MATCH ?
                ORDER BY bm25(catalogue,0,4,1), id LIMIT 10""", (expression,))]

    def fts(query):
        expression = " | ".join(word + ":*" for word in query.split())
        return [r[0] for r in db.execute("""SELECT source_id FROM search_documents WHERE active=1
                  AND terms @@ to_tsquery('simple',%s)
                  ORDER BY ts_rank_cd(terms,to_tsquery('simple',%s)) DESC,id LIMIT 10""", (expression, expression))]

    report = {method.__name__: evaluate(method, QUERIES * 10, LABELS * 10, 0) for method in (bm25, fts)}
    print(json.dumps(report, indent=2))
