"""PostgreSQL adapter for the existing repository queries and UTC text timestamps."""
import os
from functools import lru_cache
from sqlite3 import IntegrityError

import psycopg
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool


@lru_cache(maxsize=1)
def pool(url):
    return ConnectionPool(url, min_size=1, max_size=8, timeout=5,
                          kwargs={"row_factory": dict_row}, open=True)


class Repository:
    def __init__(self, connection):
        self.connection = connection

    def execute(self, query, values=()):
        if query == "BEGIN IMMEDIATE":
            # Preserve the legacy writer lock around purchases and booking confirmation.
            return self.connection.execute("SELECT pg_advisory_xact_lock(277504)")
        if "INSERT OR IGNORE" in query:
            query = query.replace("INSERT OR IGNORE", "INSERT") + " ON CONFLICT DO NOTHING"
        utc = "to_char({} AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')"
        query = query.replace("CURRENT_TIMESTAMP", utc.format("CURRENT_TIMESTAMP"))
        query = query.replace("datetime('now','+14 days')", utc.format("(CURRENT_TIMESTAMP + interval '14 days')"))
        query = query.replace("datetime('now','+3 seconds')", utc.format("(CURRENT_TIMESTAMP + interval '3 seconds')"))
        query = query.replace("?", "%s").replace("%@", "%%@")
        try:
            return self.connection.execute(query, values) if values else self.connection.execute(query)
        except psycopg.IntegrityError as error:
            raise IntegrityError(str(error)) from error

    def executemany(self, query, values):
        with self.connection.cursor() as cursor:
            cursor.executemany(query.replace("?", "%s"), values)


def database():
    return pool(os.environ["PROMPTANDGET_POSTGRES_URL"]).connection()
