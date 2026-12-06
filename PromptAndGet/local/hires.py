"""Account-scoped demo assignments and cancellation processing."""
from datetime import datetime
from uuid import uuid4

ACTIVE = ("active", "replacement")


def process_due(con, user_id):
    due = """SELECT h.id,h.profile_id,p.specialty,p.city,h.date,h.time FROM demo_hires h JOIN profiles p ON p.id=h.profile_id
             WHERE h.user_id=? AND h.status='active' AND h.simulate_at<=CURRENT_TIMESTAMP"""
    if not con.execute(due, (user_id,)).fetchone():
        return
    con.execute("BEGIN IMMEDIATE")
    for item in con.execute(due, (user_id,)).fetchall():
        con.execute("UPDATE demo_hires SET status='provider_cancelled',simulate_at=NULL,seen=0 WHERE id=?", (item["id"],))
        match = con.execute("""SELECT p.id FROM profiles p WHERE p.active=1 AND p.demo=1 AND p.specialty=? AND p.city=?
            AND p.id!=? AND NOT EXISTS (SELECT 1 FROM demo_hires h WHERE h.user_id=? AND h.profile_id=p.id
                            AND h.status IN ('active','replacement','provider_cancelled'))
            ORDER BY p.demo_price IS NULL,p.demo_price,p.id LIMIT 1""",
            (item["specialty"], item["city"], item["profile_id"], user_id)).fetchone()
        if match:
            con.execute("""INSERT INTO demo_hires(id,user_id,profile_id,status,replaces_id,date,time)
                         VALUES(?,?,?,'replacement',?,?,?)""",
                         (uuid4().hex, user_id, match["id"], item["id"], item["date"], item["time"]))


def view(con, user_id):
    return [{key: value for key, value in dict(row).items() if key != "rowid"} for row in con.execute("""SELECT h.*, p.name AS provider_name,p.title,p.city,p.specialty,
                        p.demo_price, former.name AS former_name
        FROM demo_hires h JOIN profiles p ON p.id=h.profile_id
        LEFT JOIN demo_hires original ON original.id=h.replaces_id
        LEFT JOIN profiles former ON former.id=original.profile_id
        WHERE h.user_id=? AND h.archived=0 ORDER BY h.rowid DESC""", (user_id,))]


def change(con, method, key, data, user_id, problem, details):
    if method == "POST" and key == "seen":
        con.execute("UPDATE demo_hires SET seen=1 WHERE user_id=? AND seen=0", (user_id,))
        con.execute("""UPDATE bookings SET cancellation_seen=1 WHERE customer_id=? AND cancelled_by!=customer_id
                       AND cancellation_seen=0""", (user_id,))
        return
    if method == "POST" and not key:
        profile = con.execute("SELECT id,services_json FROM profiles WHERE id=? AND active=1 AND demo=1 AND specialty!=''",
                              (data.get("profile_id") if isinstance(data.get("profile_id"), str) else "",)).fetchone()
        if not profile:
            raise problem(404, "Nie ma takiej oferty demonstracyjnej.")
        day, time = data.get("date"), data.get("time")
        if day is not None or time is not None:
            if not isinstance(day, str) or not isinstance(time, str) or len(day) != 10 or len(time) != 5:
                raise ValueError("Wybierz prawidłowy dzień i godzinę.")
            if datetime.fromisoformat(day + "T" + time) <= datetime.now():
                raise ValueError("Wybierz termin w przyszłości.")
        address, service, price, note = details(data, profile["services_json"])
        con.execute("""INSERT OR IGNORE INTO demo_hires(id,user_id,profile_id,date,time,address,service_name,service_price,note)
                       VALUES(?,?,?,?,?,?,?,?,?)""", (uuid4().hex, user_id, profile["id"], day, time, address, service, price, note))
        return
    row = con.execute("SELECT * FROM demo_hires WHERE id=? AND user_id=? AND archived=0", (key, user_id)).fetchone()
    if not row or method != "PUT":
        raise problem(404, "Zlecenie nie istnieje.")
    status, action = row["status"], data.get("action")
    if action == "simulate" and status == "active":
        con.execute("UPDATE demo_hires SET simulate_at=COALESCE(simulate_at,datetime('now','+3 seconds')) WHERE id=?", (key,))
    elif action == "accept" and status == "replacement":
        con.execute("UPDATE demo_hires SET status='active' WHERE id=?", (key,))
    elif action == "cancel" and status in ACTIVE:
        con.execute("UPDATE demo_hires SET status='client_cancelled',simulate_at=NULL WHERE id=?", (key,))
    elif action == "complete" and status == "active":
        con.execute("UPDATE demo_hires SET status='completed',simulate_at=NULL WHERE id=?", (key,))
    elif action == "rate" and status == "completed" and row["rating"] is None:
        rating = data.get("rating")
        if type(rating) is not int or not 1 <= rating <= 5:
            raise ValueError("Wybierz ocenę od 1 do 5.")
        con.execute("UPDATE demo_hires SET rating=? WHERE id=?", (rating, key))
    elif action == "archive" and status not in ACTIVE:
        con.execute("UPDATE demo_hires SET archived=1,seen=1 WHERE id=?", (key,))
    else:
        raise problem(409, "Ta czynność nie jest dostępna dla tego statusu.")
