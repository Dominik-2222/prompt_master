"""Check ordered, inventory-bound reports and private, bounded history."""
import base64
from pathlib import Path
from tempfile import TemporaryDirectory

import catalog
import community
import noter
from resume import extract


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

        result = noter.search("torbę, krzesło, monitor, tablicę", fake_model)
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

        content = base64.b64encode("Gdańsk. Naprawiam rowery i prowadzę warsztaty. user@example.test".encode()).decode()
        cv, images = extract({"filename": "cv.md", "content": content})
        assert "warsztaty" in cv and "user@example.test" not in cv and not images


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
