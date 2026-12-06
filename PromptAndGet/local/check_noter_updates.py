"""Exercise automatic NoterAI updates, visibility and messaging on the test database."""
from time import monotonic, sleep
from uuid import uuid4

from check_search import PASSWORD, client


def wait(check, timeout=16):
    deadline = monotonic() + timeout
    while monotonic() < deadline:
        if result := check():
            return result
        sleep(0.25)
    raise AssertionError("Nie pojawiła się oczekiwana aktualizacja NoterAI.")


def run():
    buyer, seller, other = client(), client(), client()
    for connection in (buyer, seller, other):
        connection("auth/register", {
            "name": "Konto testowe NoterAI",
            "email": uuid4().hex + "@example.test",
            "password": PASSWORD,
        })
    model = "PK-" + str(int(uuid4().hex[:6], 16))[:6]
    query = "Projektor " + model + " w Krakowie do 120 zł"
    saved = buyer("noter-ai", {"query": query, "total_budget": 15000})
    uid = saved["id"]
    key = f"noter-ai/{uid}"
    assert not saved["items"][0]["alternatives"]
    assert other("noter-ai") == []
    other(key + "/seen", {}, status=404)
    other(key + "/delete", {}, status=404)

    draft = {"name": "Lokalny oferujący", "title": "Projektor " + model, "kind": "thing",
             "mode": "sell", "city": "Kraków", "availability": "Po 16:00",
             "description": "Sprawny projektor " + model + " z kablem HDMI, do odbioru osobistego.",
             "direction": "offer", "price_unit": "item", "listing_price": 17000}
    item = seller("profiles", draft, status=201)
    pid = item["id"]
    assert item["owned"]
    buyer(f"profiles/{pid}/archive", {}, status=404)
    assert not buyer("workspace")["noter_unread"]
    seller("profiles/" + pid, {**draft, "listing_price": 11000}, "PUT")
    plan = wait(lambda: next((row for row in buyer("noter-ai") if row["new_matches"]), None))
    assert plan["id"] == uid
    assert [row["source_id"] for row in plan["new_matches"]] == [pid]
    assert [row["id"] for row in plan["items"][0]["alternatives"]] == [pid]
    assert buyer("workspace")["noter_unread"] == 1
    assert not seller("workspace")["noter_unread"]
    assert not other("workspace")["noter_unread"]

    buyer(key + "/seen", {})
    assert not buyer("workspace")["noter_unread"]
    assert not buyer("noter-ai")[0]["new_matches"]
    context = buyer("messages", {"profile_id": pid, "body": "Czy mogę odebrać jutro?"})
    assert seller("workspace")["messages"][-1]["id"] == context["id"]
    other("messages", {"profile_id": pid, "customer_id": context["customer_id"], "body": "Własna rozmowa"}, status=200)
    assert not any(row["body"] == "Własna rozmowa" for row in buyer("workspace")["messages"])
    reply = seller("messages", {"profile_id": pid, "customer_id": context["customer_id"], "body": "Tak, po 16:00."})
    assert buyer("workspace")["messages"][-1]["id"] == reply["id"]

    seller(f"profiles/{pid}/archive", {})
    assert not any(row["id"] == pid for row in seller("profiles"))
    wait(lambda: not buyer("noter-ai")[0]["items"][0]["alternatives"])
    assert buyer("workspace")["messages"][-1]["id"] == reply["id"]
    buyer(key + "/delete", {})
    assert buyer("noter-ai") == []
    print("NoterAI: automatyczne dopasowanie, budżet, prywatność, odczyt, archiwizacja i dwustronne wiadomości.")


if __name__ == "__main__":
    run()
