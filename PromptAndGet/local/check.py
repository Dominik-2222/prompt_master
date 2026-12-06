"""Minimal catalogue smoke check using a fresh temporary database."""
from pathlib import Path
from tempfile import TemporaryDirectory

import catalog


with TemporaryDirectory() as temporary:
    catalog.DATABASE = Path(temporary) / "smoke.sqlite3"
    catalog.initialize()
    catalog.initialize()
    items = catalog.profiles()
    assert len(items) == 24 and all(item["demo"] for item in items)
    data = {"name": "Test", "title": "Projektor 1080p", "kind": "thing", "mode": "lend", "city": "Poznań",
            "availability": "Soboty", "description": "Projektor z pilotem i wejściem HDMI.", "tags": ["HDMI"]}
    created = catalog.save(data)
    updated = catalog.save({**data, "signals": ["pilot w zestawie"], "active": False}, created["id"])
    catalog.initialize()
    persisted = next(item for item in catalog.profiles() if item["id"] == created["id"])
    assert updated == persisted and persisted["signals"] == ["pilot w zestawie"] and not persisted["active"]
    try:
        catalog.save(data, items[0]["id"])
    except KeyError:
        pass
    else:
        raise AssertionError("Profile demonstracyjne muszą pozostać tylko do odczytu.")
    print("SQLite: inicjalizacja, zapis, edycja, metadane i ochrona danych demo działają.")
