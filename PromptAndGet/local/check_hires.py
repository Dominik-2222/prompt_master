"""Verify demo cancellation, a valid replacement and account isolation without touching live data."""
from pathlib import Path
from tempfile import TemporaryDirectory

import catalog
from uuid import uuid4

import community


def run():
    with TemporaryDirectory() as working:
        catalog.DATABASE = Path(working) / "hires.sqlite3"
        catalog.initialize()
        user, _ = community.identity("register", {"name": "Klient testowy", "email": f"hire-{uuid4().hex}@example.test",
                                                  "password": "testowanie-2026"}, None)
        other, _ = community.identity("register", {"name": "Inna osoba", "email": f"other-{uuid4().hex}@example.test",
                                                   "password": "testowanie-2026"}, None)
        request = {"profile_id": "jan-kowalski"}
        community.mutate("hires", "POST", request, user)
        community.mutate("hires", "POST", request, user)
        active = community.workspace(user)["hires"]
        assert len(active) == 1 and active[0]["status"] == "active"
        identifier = active[0]["id"]
        assert community.workspace(other)["hires"] == []
        try:
            community.mutate("hires/" + identifier, "PUT", {"action": "simulate"}, other)
        except community.Problem as error:
            assert error.status == 404
        else:
            raise AssertionError("Another account could act on the hire")
        community.mutate("hires/" + identifier, "PUT", {"action": "simulate"}, user)
        with catalog.database() as con:
            con.execute("UPDATE demo_hires SET simulate_at=? WHERE id=?", ('2000-01-01 00:00:00', identifier))
        records = community.workspace(user)["hires"]
        replacement, cancelled = records
        assert cancelled["status"] == "provider_cancelled" and not cancelled["seen"]
        assert replacement["replaces_id"] == identifier and replacement["specialty"] == cancelled["specialty"]
        assert replacement["city"] == cancelled["city"] and replacement["profile_id"] != cancelled["profile_id"]
        community.mutate("hires/seen", "POST", {}, user)
        assert all(record["seen"] for record in community.workspace(user)["hires"])
        for action in ("accept", "complete", "rate", "archive"):
            community.mutate("hires/" + replacement["id"], "PUT", {"action": action, "rating": 5}, user)
        assert len(community.workspace(user)["hires"]) == 1


if __name__ == "__main__":
    run()
    print("Zlecenia: izolacja kont, rezygnacja, zastępstwo, ocena i historia działają.")
