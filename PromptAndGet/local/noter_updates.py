"""Refresh saved NoterAI plans from committed catalogue changes."""
import json

import noter
import search
from postgres_store import database


def offers(items, inventory):
    references = {
        ("market", identifier): inventory[identifier]["title"] if identifier in inventory else ""
        for position in items for identifier in position["ids"]
    }
    references.update({("profile", entry["id"]): entry["title"]
                       for position in items for entry in position.get("alternatives", [])})
    return references


def process():
    with database() as db:
        if not db.execute("SELECT pg_try_advisory_xact_lock(277505) AS locked").fetchone()["locked"]:
            return False
        events = db.execute("SELECT * FROM noter_events ORDER BY id LIMIT 100").fetchall()
        if not events:
            return False
        listings = {(event["source"], event["source_id"]) for event in events if event["source"] != "plan"}
        recheck = {int(event["source_id"]) for event in events if event["source"] == "plan"}
        plans = db.execute("""SELECT id,user_id,report,budget_minor FROM noter_searches
                              WHERE %s OR id=ANY(%s) ORDER BY id""", (bool(listings), list(recheck))).fetchall()
        if plans:
            inventory, indexed = noter.catalogue()
        preferences = {}
        candidates = {}
        for plan in plans:
            uid, identifier = plan["user_id"], plan["id"]
            previous = json.loads(plan["report"])
            positions = [(item["mention"], item["keyword"]) for item in previous]
            if uid not in preferences:
                preferences[uid] = search.prefs(uid)
            def lookup(need):
                key = (uid, need)
                if key not in candidates:
                    candidates[key] = search.search(need, {"direction": "offer"}, uid, None, preferences[uid], limit=40)["matches"]
                return candidates[key]
            current = noter.match_positions(positions, inventory, indexed, lookup, plan["budget_minor"])
            if current == previous:
                continue
            updated = db.execute("""UPDATE noter_searches SET report=%s
                                    WHERE id=%s AND report=%s AND budget_minor IS NOT DISTINCT FROM %s""",
                                 (json.dumps(current, ensure_ascii=False), identifier, plan["report"], plan["budget_minor"]))
            if not updated.rowcount:
                continue
            before, after = offers(previous, inventory), offers(current, inventory)
            for source, source_id in before.keys() - after.keys():
                db.execute("""UPDATE noter_notifications SET seen=true
                              WHERE plan_id=%s AND source=%s AND source_id=%s AND NOT seen""",
                           (identifier, source, source_id))
            for source, source_id in after.keys() - before.keys():
                match = (source, source_id)
                if match in listings or identifier in recheck:
                    db.execute("""INSERT INTO noter_notifications(plan_id,source,source_id,title) VALUES (%s,%s,%s,%s)
                                  ON CONFLICT DO NOTHING""", (identifier, source, source_id, after[match]))
        db.execute("DELETE FROM noter_events WHERE id=ANY(%s)", ([event["id"] for event in events],))
        return True
