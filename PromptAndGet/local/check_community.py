"""Exercise account isolation and a complete local transaction on a temporary database."""
from datetime import date, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

import catalog
import community


def rejects(status, operation, *args):
    try:
        operation(*args)
    except community.Problem as error:
        assert error.status == status
    else:
        raise AssertionError(f"Expected HTTP {status}")


def register(name):
    return community.identity("register", {"name": name, "email": f"{name}@example.test",
                                           "password": "test-password-123"}, None)


def run():
    with TemporaryDirectory() as temporary:
        catalog.DATABASE = Path(temporary) / "community.sqlite3"
        catalog.initialize()
        catalog.initialize()
        provider, token = register("Provider")
        client, _ = register("Client")
        outsider, _ = register("Outsider")
        assert community.account(token) == provider
        _, rotated = community.identity("login", {"email": provider["email"], "password": "test-password-123"}, token)
        assert not community.account(token) and community.account(rotated) == provider
        community.identity("logout", {}, rotated)
        assert community.account(rotated) is None

        offer = catalog.save({"name": "Provider", "title": "Pomoc z rowerem", "kind": "skill", "mode": "help",
                              "city": "Gdańsk", "availability": "Soboty", "description": "Regulacja przerzutek."},
                             user_id=provider["id"])
        pid = offer["id"]
        assert offer["owned"] and not offer["bookable"]
        assert next(row for row in catalog.profiles(client["id"]) if row["id"] == pid)["bookable"]
        try:
            catalog.save(offer, pid, outsider["id"])
        except KeyError:
            pass
        else:
            raise AssertionError("Outsider modified a profile")
        community.mutate("bookmarks", "POST", {"profile_id": pid, "saved": True}, client)
        community.mutate("messages", "POST", {"profile_id": pid, "body": "Cześć!"}, client)
        community.mutate("messages", "POST", {"profile_id": pid, "customer_id": client["id"], "body": "Witaj!"}, provider)
        assert len(community.workspace(client)["messages"]) == 2
        assert not community.workspace(outsider)["messages"]

        day = (date.today() + timedelta(days=2)).isoformat()
        community.mutate("bookings", "POST", {"profile_id": pid, "date": day, "time": "14:00"}, client)
        booking = community.workspace(provider)["bookings"][0]["id"]
        rejects(404, community.mutate, "bookings/" + booking, "PUT", {"status": "accepted"}, outsider)
        rejects(409, community.mutate, "bookings/" + booking, "PUT", {"status": "accepted"}, client)
        rejects(403, community.mutate, "reviews", "POST", {"booking_id": booking, "rating": 5}, client)
        for status in ("accepted", "completed"):
            community.mutate("bookings/" + booking, "PUT", {"status": status}, provider)
        community.mutate("reviews", "POST", {"booking_id": booking, "rating": 5}, client)
        assert community.reviews(pid)[0]["rating"] == 5

        community.mutate("tickets", "POST", {"category": "inne", "subject": "Test pomocy",
                                                "body": "Sprawdzenie zapisu zgłoszenia.", "booking_id": booking}, client)
        ticket = community.workspace(client)["tickets"][0]["id"]
        rejects(404, community.mutate, "tickets/" + ticket, "PUT", {}, outsider)
        community.mutate("tickets/" + ticket, "POST", {"body": "Dopisek"}, client)
        community.mutate("tickets/" + ticket, "PUT", {}, client)
        assert community.workspace(client)["tickets"][0]["status"] == "resolved"

        item = community.market()[0]
        order = {"items": [item["id"]], "delivery": "cod", "payment": "cod"}
        saved = community.mutate("orders", "POST", order, client)
        assert saved["total"] == item["price"] + (500 if item["price"] >= 35000 else 2400)
        rejects(409, community.mutate, "orders", "POST", order, outsider)
        assert len(community.workspace(client)["orders"]) == 1
        assert not community.workspace(outsider)["orders"]


if __name__ == "__main__":
    run()
    print("SQLite: konta, sesje, izolacja użytkowników, wiadomości, terminy, opinie, zgłoszenia i zamówienie demo działają.")
