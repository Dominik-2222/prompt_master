"""Integration checks with a PostgreSQL test database served by the application."""
from datetime import date, timedelta
from http.cookiejar import CookieJar
import json
import os
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, Request, build_opener
from uuid import uuid4

BASE = os.getenv("PAG_TEST_URL", "http://127.0.0.1:8788")
PASSWORD = "Test-Password-12345!"


def client():
    opener = build_opener(HTTPCookieProcessor(CookieJar()))

    def api(path, body=None, method=None, status=200):
        payload = json.dumps(body).encode() if body is not None else None
        request = Request(BASE + "/api/" + path, payload, {"Content-Type": "application/json"}, method=method)
        try:
            response = opener.open(request, timeout=60)
        except HTTPError as error:
            response = error
        with response:
            result = json.load(response)
            assert response.status == status, (path, response.status, result)
            return result
    return api


def run():
    guest, owner, customer = client(), client(), client()
    assert guest("health")["search"] == "postgres-hybrid"
    guest("search-preferences", status=401)
    for api in (owner, customer):
        account = api("auth/register", {"name": "Search Test", "email": uuid4().hex + "@example.test", "password": PASSWORD})["user"]
        assert api("session")["user"] == account
        api("auth/logout", {})
        assert api("auth/login", {"email": account["email"], "password": PASSWORD})["user"] == account

    doc = {"name": "Konto testowe", "title": "Monitor RTX 4070 do wypożyczenia", "kind": "thing", "mode": "lend",
           "city": "Gdańsk", "availability": "Sobota, niedziela", "description": "Panel RTX 4070. RTX 4070 i HDMI.",
           "listing_price": 1700, "quantity_available": 2, "price_unit": "item"}
    offer = owner("profiles", doc, status=201)
    pid = offer["id"]
    guest("profiles/" + pid, doc, "PUT", status=401)
    customer("profiles/" + pid, doc, "PUT", status=404)
    customer("search-preferences", {"city": "Gdańsk", "max_km": 10, "max_price": 3000, "needs": "Próbne potrzeby"}, "PUT")
    assert owner("search-preferences") == {}
    assert customer("search-preferences")["needs"] == "Próbne potrzeby"

    def selected(api, query, **filters):
        return {match["id"]: match for match in api("chat", {"query": query, **filters})["matches"]}

    assert pid in selected(customer, "RTX 4070")
    assert pid not in selected(owner, "RTX 4070")
    assert pid not in selected(customer, "RTX 4070 Ti")
    assert pid not in selected(customer, "RTX 4070 do 10 zł")
    assert pid not in selected(customer, "RTX 4070 2 sztuki")
    assert pid in selected(customer, "RTX 4070 2 sztuki do 40 zł")
    assert pid not in selected(customer, "RTX 4070 w Krakowie")
    assert pid not in selected(customer, "RTX 4070", max_km=5, city="Warszawa")
    assert guest("chat", {"query": "RTX 4070 w promieniu 5 km"})["requirements"]["issue"]

    day = (date.today() + timedelta(days=2)).isoformat()
    booking = {"profile_id": pid, "date": day, "time": "14:00", "expected_price": 1600, "expected_service": ""}
    customer("bookings", booking, status=409)
    customer("bookings", {**booking, "expected_price": 1700})
    pending = owner("workspace")["bookings"][0]["id"]
    owner("bookings/" + pending, {"status": "accepted"}, "PUT")
    customer("bookings", {**booking, "expected_price": 1700}, status=409)
    customer("messages", {"profile_id": pid, "body": "Sprawdzenie rozmowy po migracji."})
    assert owner("workspace")["messages"][0]["body"] == "Sprawdzenie rozmowy po migracji."

    owner("profiles/" + pid, {**doc, "direction": "request", "title": "Zlecenie naprawy monitora RTX 4070"}, "PUT")
    assert pid not in selected(customer, "RTX 4070")
    assert pid in selected(customer, "RTX 4070", direction="request")
    customer("messages", {"profile_id": pid, "body": "Mogę wykonać zlecenie."})
    assert owner("workspace")["messages"][-1]["body"] == "Mogę wykonać zlecenie."
    owner("profiles/" + pid, {**doc, "mode": "sell"}, "PUT")
    assert pid in selected(customer, "Chcę kupić RTX 4070", mode="sell")
    owner("profiles/" + pid, {**doc, "active": False}, "PUT")
    assert pid not in selected(customer, "RTX 4070")
    assert pid in {p["id"] for p in owner("profiles")}
    assert pid not in {p["id"] for p in guest("profiles")}
    print("PostgreSQL HTTP: accounts, login, privacy, preferences, indexing, geo, price, units, technical IDs, booking and directions.")


if __name__ == "__main__":
    run()
