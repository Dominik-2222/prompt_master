"""Check ordered, inventory-bound reports and private, bounded history."""
import base64
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import URLError
from unittest.mock import patch

import catalog
import community
import noter
from resume import extract, redact
from server import read_cv


def run():
    with TemporaryDirectory() as working:
        catalog.DATABASE = Path(working) / "noter.sqlite3"
        catalog.initialize()
        bicycle = "rower-miejski-oliwkowy-28"
        chair = "krzeslo-debowe-skandynawskie"
        monitor = "monitor-27-qhd-ips"

        def fake_model(_instructions, _payload, _schema, **_):
            return {"items": [
                {"segment": 3, "mention": "monitor", "name": "Monitor", "keyword": "monitor HDMI",
                 "category": "", "ids": [monitor, "nieistniejący"]},
                {"segment": 2, "mention": "krzesło", "name": "Krzesło", "keyword": "krzesło",
                 "category": "agd", "ids": [chair, chair]},
                {"segment": 1, "mention": "torbę", "name": "Torba", "keyword": "torba", "category": "", "ids": [bicycle]},
            ]}

        plain = noter.search("Chcę krzesło i monitor; lampę, rower", total_budget=45000)
        assert plain["interpretation"] == "local"
        assert [x["name"] for x in plain["items"]] == ["Krzesło", "Monitor", "Lampa", "Rower"]
        assert [x["id"] for x in plain["budget"]["selected"]] == ["lampa-kreslarska-mosiadz"]
        assert not noter.search("krzesło do 300,50 zł")["items"][0]["ids"]
        assert not noter.search("wiertaka 18 V 5 Ah")["items"][0]["ids"]
        assert noter.search("wiertaka 20 V 5 Ah")["items"][0]["ids"] == ["wkretarka-dewalt-18v"]
        assert not noter.search("monitor w Warszawie")["items"][0]["ids"]
        assert noter.search("Szukam czegoś do oświetlenia biurka")["items"][0]["ids"] == ["lampa-kreslarska-mosiadz"]
        with catalog.database() as con:
            con.execute("UPDATE market_items SET title=? WHERE id=?", ("Monitor do stanowiska RTX-4070", monitor))
        assert noter.search("RTX 4070")["items"][0]["ids"] == [monitor]
        assert not noter.search("RTX 4070 Ti")["items"][0]["ids"]

        with catalog.database() as con:
            con.execute("UPDATE market_items SET title=? WHERE id=?", ("Rower miejski z torbą i bagażnikiem", bicycle))
        assert not noter.search("torba na rower")["items"][0]["ids"]
        bundle = noter.search("rower z torbą oraz bagażnikiem")
        assert len(bundle["items"]) == 1 and bundle["items"][0]["ids"] == [bicycle]
        bundled = noter.search("lampę, lampę", total_budget=50000)
        assert len(bundled["budget"]["selected"]) == 1

        def offline(*_args, **_kwargs):
            raise URLError("Ollama offline")

        fallback = noter.search("krzesło", offline)
        assert fallback["interpretation"] == "fallback" and fallback["items"][0]["ids"] == [chair]

        result = noter.search("torbę, krzesło, monitor, tablicę", fake_model)
        assert result["interpretation"] == "assisted"
        assert [x["mention"] for x in result["items"]] == ["torbę", "krzesło", "monitor", "tablicę"]
        assert [x["ids"] for x in result["items"]] == [[], [chair], [monitor], []]
        assert result["items"][1]["category"] == "meble"
        assert noter.history(None) == [] and noter.remember(None, result) == result

        person, _ = community.identity("register", {"name": "Test", "email": "noter@example.test", "password": "test-noter-12345"}, None)
        assert noter.remember(person, result)["id"]
        assert len(noter.history(person)) == 1
        noter.remember(person, result)
        assert len(noter.history(person)) == 1
        assert noter.history({"id": "outsider"}) == []
        with catalog.database() as con:
            con.execute("UPDATE market_items SET available=0 WHERE id=?", (chair,))
        assert not noter.search("torbę, krzesło, monitor, tablicę", fake_model)["items"][1]["ids"]

        content = base64.b64encode("Anna Testowa\nGdańsk. Naprawiam rowery i prowadzę warsztaty. user@example.test".encode()).decode()
        upload = {"filename": "cv.md", "content": content}
        cv, images = extract(upload)
        assert "warsztaty" in cv and "user@example.test" not in redact(cv) and not images
        with patch("server.infer_local", return_value={"name": "Anna Testowa", "city": "Gdańsk", "contact": "user@example.test"}):
            result = read_cv(upload)
        assert result["name"] == "Anna Testowa" and result["city"] == "Gdańsk" and result["contact"] == "user@example.test"
        assert not result["title"] and not result["description"] and not result["tags"]
        with patch("server.infer_local", return_value={"name": "Anna Testowa", "city": "Kraków", "contact": "other@example.test"}):
            result = read_cv(upload)
        assert result["name"] == "Anna Testowa" and not result["city"] and not result["contact"]


def check_market_migration():
    with TemporaryDirectory() as working:
        catalog.DATABASE = Path(working) / "legacy.sqlite3"
        item_id = "wkretarka-dewalt-18v"
        with catalog.database() as con:
            catalog.apply_sql(con, "schema.sql")
            catalog.apply_sql(con, "migration_002.sql")
            con.execute("""INSERT INTO market_items
                       (id,title,category,condition,condition_note,price,city,seller,image,description,specs)
                       VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
                        (item_id, "Stara wkrętarka", "narzedzia", "dobry", "", 46000, "Kraków", "Test", "", "", "[]"))
            con.execute("PRAGMA user_version = 2")
        person, _ = community.identity("register", {"name": "Zakup", "email": "zakup@example.test", "password": "test-noter-12345"}, None)
        community.mutate("orders", "POST", {"items": [item_id], "delivery": "pickup", "payment": "blik"}, person)
        catalog.initialize()
        item = community.market()[0]
        assert item["id"] == item_id and item["export_id"] == "used-drill-dewalt" and item["price"] == 49000
        assert item["available"] == 0
        order = community.workspace(person)["orders"][0]
        assert order["subtotal"] == 46000 and order["items"][0]["title"] == "Stara wkrętarka"


if __name__ == "__main__":
    run()
    check_market_migration()
    print("NoterAI: kolejność, akcesoria, stan magazynu, historia i import MD działają.")
