import hashlib
import hmac
import json
import re
import secrets
from datetime import datetime
from sqlite3 import IntegrityError
from uuid import uuid4

from catalog import database
import hires


class Problem(ValueError):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def text(data, field, limit, minimum=0):
    value = data.get(field, "")
    if not isinstance(value, str) or not minimum <= len(value.strip()) <= limit:
        raise ValueError(f"Pole {field} wymaga od {minimum} do {limit} znaków.")
    return value.strip()


def hash_password(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 600_000)


def digest(token):
    return hashlib.sha256(token.encode()).digest()


def account(token):
    if not token:
        return None
    with database() as con:
        row = con.execute("""SELECT accounts.id, name, email FROM sessions JOIN accounts ON accounts.id=user_id
                              WHERE token_hash=? AND expires_at > CURRENT_TIMESTAMP AND email NOT LIKE '%@deleted.invalid'""", (digest(token),)).fetchone()
        return dict(row) if row else None


def identity(path, data, old_token):
    if path == "logout":
        with database() as con:
            if old_token:
                con.execute("DELETE FROM sessions WHERE token_hash=?", (digest(old_token),))
        return None, ""
    email = text(data, "email", 150, 3).casefold()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise ValueError("Podaj poprawny adres e-mail.")
    password = data.get("password")
    if not isinstance(password, str) or not 8 <= len(password) <= 128:
        raise ValueError("Hasło powinno mieć od 8 do 128 znaków.")
    new_token = secrets.token_urlsafe(32)
    with database() as con:
        if path == "register":
            name = text(data, "name", 60, 2)
            uid, salt = uuid4().hex, secrets.token_bytes(16)
            try:
                con.execute("INSERT INTO accounts VALUES (?,?,?,?,?)",
                            (uid, name, email, hash_password(password, salt), salt))
            except IntegrityError as error:
                raise Problem(409, "Konto z tym adresem już istnieje.") from error
        else:
            row = con.execute("SELECT id,name,password_hash,salt FROM accounts WHERE email=?", (email,)).fetchone()
            calculated = hash_password(password, row["salt"] if row else bytes(16))
            if not row or not hmac.compare_digest(calculated, row["password_hash"]):
                raise Problem(401, "Niepoprawny e-mail lub hasło.")
            uid, name = row["id"], row["name"]
        con.execute("DELETE FROM sessions WHERE expires_at <= CURRENT_TIMESTAMP OR token_hash=?",
                    (digest(old_token or ""),))
        con.execute("INSERT INTO sessions VALUES (?,?,datetime('now','+14 days'))", (digest(new_token), uid))
    return {"id": uid, "name": name, "email": email}, new_token


def required(user):
    if not user:
        raise Problem(401, "Zaloguj się, aby kontynuować.")
    return user["id"]


def rows(cursor):
    return [{key: value for key, value in dict(row).items() if key != "rowid"} for row in cursor]


def workspace(user):
    if not user:
        return {"bookmarks": [], "messages": [], "bookings": [], "orders": [], "hires": [], "noter_unread": 0}
    uid = user["id"]
    with database() as con:
        hires.process_due(con, uid)
        unread = con.execute("""SELECT count(*) AS total FROM noter_notifications n
                                JOIN noter_searches p ON p.id=n.plan_id
                                JOIN search_documents d ON d.source=n.source AND d.source_id=n.source_id
                                WHERE p.user_id=? AND NOT n.seen AND d.active=1 AND d.direction='offer'""",
                             (uid,)).fetchone()["total"] if hasattr(con, "connection") else 0
        return {
            "noter_unread": unread,
            "hires": hires.view(con, uid),
            "bookmarks": [row["profile_id"] for row in con.execute("SELECT profile_id FROM bookmarks WHERE user_id=?", (uid,))],
            "messages": rows(con.execute("""SELECT m.*, p.title, p.name AS provider_name, a.name AS customer_name,
                                          p.owner_id AS provider_id
                                          FROM messages m JOIN profiles p ON p.id=m.profile_id
                                          JOIN accounts a ON a.id=m.customer_id
                                          WHERE m.customer_id=? OR p.owner_id=? ORDER BY m.rowid""", (uid, uid))),
            "bookings": rows(con.execute("""SELECT b.*, p.title, p.name AS provider_name, a.name AS customer_name,
                                           p.owner_id AS provider_id, p.specialty, p.city,
                                           (r.booking_id IS NOT NULL) AS reviewed
                                           FROM bookings b JOIN profiles p ON p.id=b.profile_id
                                           JOIN accounts a ON a.id=b.customer_id
                                           LEFT JOIN reviews r ON r.booking_id=b.id
                                           WHERE b.customer_id=? OR p.owner_id=? ORDER BY b.rowid DESC""", (uid, uid))),
            "orders": [{**order, "items": json.loads(order["items"])} for order in rows(con.execute(
                "SELECT * FROM market_orders WHERE user_id=? ORDER BY rowid DESC", (uid,)
            ))],
        }


def market():
    with database() as con:
        return [{**item, "specs": json.loads(item["specs"])} for item in rows(
            con.execute("SELECT * FROM market_items ORDER BY display_order IS NULL, display_order, rowid")
        )]


def reviews(profile_id):
    with database() as con:
        return rows(con.execute("""SELECT r.rating,r.comment,r.created_at,a.name AS author
                                  FROM reviews r JOIN bookings b ON r.booking_id=b.id
                                  JOIN accounts a ON a.id=b.customer_id
                                  WHERE b.profile_id=? ORDER BY r.created_at DESC""", (profile_id,)))


def target(con, profile_id):
    fields = "id,owner_id,active,services_json"
    if hasattr(con, "connection"):
        fields += ",direction,listing_price,price_unit"
    offer = con.execute(f"SELECT {fields} FROM profiles WHERE id=?", (profile_id,)).fetchone()
    if not offer:
        raise Problem(404, "Oferta nie istnieje.")
    return offer


def booking_party(con, booking_id, uid):
    booking = con.execute("""SELECT b.*, p.owner_id AS provider_id FROM bookings b JOIN profiles p ON p.id=b.profile_id
                          WHERE b.id=? AND (b.customer_id=? OR p.owner_id=?)""", (booking_id, uid, uid)).fetchone()
    if not booking:
        raise Problem(404, "Nie znaleziono terminu.")
    return booking


def booking_details(data, services_json, base_price=None):
    index = data.get("service_index")
    items = json.loads(services_json)
    if index is not None and (type(index) is not int or not 0 <= index < len(items)):
        raise ValueError("Wybierz pozycję z aktualnego cennika.")
    selected = items[index] if index is not None else {"name": "", "price": base_price}
    if "expected_service" in data and (
        data["expected_service"] != selected.get("name") or data.get("expected_price") != selected.get("price")
    ):
        raise Problem(409, "Cennik uległ zmianie. Odśwież formularz i wybierz aktualną cenę.")
    return text(data, "address", 200), selected.get("name", ""), selected.get("price"), text(data, "note", 1000)


def delete_account(user, password):
    uid = required(user)
    if not isinstance(password, str) or not 8 <= len(password) <= 128:
        raise Problem(401, "Podaj bieżące hasło.")
    with database() as con:
        con.execute("BEGIN IMMEDIATE")
        row = con.execute("SELECT password_hash,salt FROM accounts WHERE id=?", (uid,)).fetchone()
        if not row or not hmac.compare_digest(hash_password(password, row["salt"]), row["password_hash"]):
            raise Problem(401, "Podaj poprawne bieżące hasło.")
        for table in ("sessions", "bookmarks", "noter_searches"):
            con.execute(f"DELETE FROM {table} WHERE user_id=?", (uid,))
        if hasattr(con, "connection"):
            con.execute("DELETE FROM search_preferences WHERE user_id=?", (uid,))
        con.execute("DELETE FROM demo_hires WHERE user_id=?", (uid,))
        con.execute("DELETE FROM market_orders WHERE user_id=?", (uid,))
        con.execute("DELETE FROM archived_support_messages WHERE ticket_id IN (SELECT id FROM archived_support_tickets WHERE user_id=?)", (uid,))
        con.execute("DELETE FROM archived_support_tickets WHERE user_id=?", (uid,))
        con.execute("UPDATE messages SET body='Wiadomość usunięta' WHERE sender_id=?", (uid,))
        con.execute("DELETE FROM reviews WHERE booking_id IN (SELECT id FROM bookings WHERE customer_id=?)", (uid,))
        con.execute("UPDATE bookings SET address='',note='' WHERE customer_id=?", (uid,))
        con.execute("""UPDATE bookings SET status='cancelled',cancelled_by=?,cancellation_seen=0
                       WHERE status IN ('pending','accepted') AND (customer_id=? OR
                         profile_id IN (SELECT id FROM profiles WHERE owner_id=?))""", (uid, uid, uid))
        con.execute("""UPDATE profiles SET active=0, name='Usunięty użytkownik',title='Usunięta oferta',contact='',
                       description='', availability='',city='',tags_json='[]',signals_json='[]',services_json='[]'
                       WHERE owner_id=?""", (uid,))
        # Keep a pseudonymous key so counterparties can still see the status of their historical bookings.
        con.execute("UPDATE accounts SET name='Usunięty użytkownik',email=?,password_hash=?,salt=? WHERE id=?",
                    (uid + "@deleted.invalid", secrets.token_bytes(32), secrets.token_bytes(16), uid))


def mutate(path, method, data, user):
    uid = required(user)
    resource, _, key = path.partition("/")
    with database() as con:
        # State checks and writes share the same transaction, including availability and participant checks.
        con.execute("BEGIN IMMEDIATE")
        if not con.execute("SELECT 1 FROM accounts WHERE id=? AND email NOT LIKE '%@deleted.invalid'", (uid,)).fetchone():
            raise Problem(401, "Zaloguj się, aby kontynuować.")
        if resource == "hires":
            hires.change(con, method, key, data, uid, Problem, booking_details)
        elif resource == "bookmarks" and not key and method == "POST":
            offer = target(con, text(data, "profile_id", 64, 1))
            if data.get("saved") is True and offer["active"]:
                con.execute("INSERT OR IGNORE INTO bookmarks VALUES (?,?)", (uid, offer["id"]))
            elif data.get("saved") is False:
                con.execute("DELETE FROM bookmarks WHERE user_id=? AND profile_id=?", (uid, offer["id"]))
            else:
                raise ValueError("Wybierz aktywną ofertę.")
        elif resource == "messages" and not key and method == "POST":
            offer = target(con, text(data, "profile_id", 64, 1))
            if not offer["owner_id"]:
                raise Problem(409, "Ta oferta nie obsługuje wiadomości w aplikacji.")
            customer = uid
            if offer["owner_id"] == uid:
                customer = text(data, "customer_id", 64, 1)
                exists = con.execute("""SELECT 1 FROM messages WHERE profile_id=? AND customer_id=?
                                      UNION SELECT 1 FROM bookings WHERE profile_id=? AND customer_id=?""",
                                     (offer["id"], customer, offer["id"], customer)).fetchone()
                if not exists:
                    raise Problem(404, "Nie ma takiej rozmowy.")
            elif not offer["active"]:
                exists = con.execute("""SELECT 1 FROM messages WHERE profile_id=? AND customer_id=?
                                      UNION SELECT 1 FROM bookings WHERE profile_id=? AND customer_id=?""",
                                     (offer["id"], customer, offer["id"], customer)).fetchone()
                if not exists:
                    raise Problem(404, "Oferta jest ukryta.")
            recipient = customer if offer["owner_id"] == uid else offer["owner_id"]
            if not con.execute("SELECT 1 FROM accounts WHERE id=? AND email NOT LIKE '%@deleted.invalid'", (recipient,)).fetchone():
                raise Problem(409, "To konto jest już niedostępne.")
            identifier = uuid4().hex
            con.execute("INSERT INTO messages (id,profile_id,customer_id,sender_id,body) VALUES (?,?,?,?,?)",
                        (identifier, offer["id"], customer, uid, text(data, "body", 1500, 1)))
            return dict(con.execute("""SELECT m.id,m.profile_id,m.customer_id,m.sender_id,m.body,m.created_at,
                        p.owner_id AS provider_id,p.name AS provider_name,p.title,a.name AS customer_name
                        FROM messages m JOIN profiles p ON p.id=m.profile_id
                        JOIN accounts a ON a.id=m.customer_id WHERE m.id=?""", (identifier,)).fetchone())
        elif resource == "bookings" and not key and method == "POST":
            offer = target(con, text(data, "profile_id", 64, 1))
            offer = dict(offer)
            if not offer["active"] or not offer["owner_id"] or offer["owner_id"] == uid or offer.get("direction") == "request":
                raise Problem(409, "Dla tej oferty nie można utworzyć rezerwacji online.")
            day, time = text(data, "date", 10, 10), text(data, "time", 5, 5)
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}", day + " " + time):
                raise ValueError("Wybierz poprawny termin.")
            if datetime.fromisoformat(day + "T" + time) <= datetime.now():
                raise ValueError("Wybierz termin w przyszłości.")
            duplicate = con.execute("""SELECT 1 FROM bookings WHERE profile_id=? AND customer_id=? AND date=?
                                      AND time=? AND status IN ('pending','accepted')""",
                                    (offer["id"], uid, day, time)).fetchone()
            if duplicate:
                raise Problem(409, "Masz już propozycję tego terminu.")
            base_price = offer.get("listing_price") if offer.get("price_unit") in ("total", "item") else None
            address, service, price, note = booking_details(data, offer["services_json"], base_price)
            con.execute("""INSERT INTO bookings (id,profile_id,customer_id,date,time,note,address,service_name,service_price)
                           VALUES (?,?,?,?,?,?,?,?,?)""",
                        (uuid4().hex, offer["id"], uid, day, time, note, address, service, price))
        elif resource == "bookings" and key and method == "PUT":
            booking = booking_party(con, key, uid)
            status = booking["status"]
            transitions = {"pending": ("accepted", "declined"), "accepted": ("completed", "cancelled"),}
            allowed = (transitions.get(status, ()) if booking["provider_id"] == uid else
                       ("cancelled",) if status in ("pending", "accepted") else ())
            action = data.get("status")
            if action not in allowed:
                raise Problem(409, "Ta zmiana terminu jest już niedostępna.")
            if action == "accepted" and con.execute("""SELECT 1 FROM bookings b JOIN profiles p ON p.id=b.profile_id
                 WHERE p.owner_id=? AND b.date=? AND b.time=? AND b.status='accepted'""",
                 (uid, booking["date"], booking["time"])).fetchone():
                raise Problem(409, "Masz już potwierdzony inny termin o tej porze.")
            con.execute("UPDATE bookings SET status=?,cancelled_by=? WHERE id=?",
                        (action, uid if action in ("cancelled", "declined") else None, key))
        elif resource == "reviews" and not key and method == "POST":
            booking = booking_party(con, text(data, "booking_id", 64, 1), uid)
            rating = data.get("rating")
            if booking["customer_id"] != uid or booking["status"] != "completed":
                raise Problem(403, "Opinię może dodać klient po zakończonym spotkaniu.")
            if type(rating) is not int or not 1 <= rating <= 5:
                raise ValueError("Wybierz ocenę od 1 do 5.")
            try:
                con.execute("INSERT INTO reviews (booking_id,rating,comment) VALUES (?,?,?)",
                            (booking["id"], rating, text(data, "comment", 800)))
            except IntegrityError as error:
                raise Problem(409, "Opinia do tego terminu już istnieje.") from error
        elif resource == "orders" and not key and method == "POST":
            return checkout(con, data, uid)
        else:
            raise Problem(404, "Nie znaleziono endpointu.")
    return {"ok": True}


def checkout(con, data, uid):
    ids, delivery, payment = (data.get(key) for key in ("items", "delivery", "payment"))
    if not isinstance(ids, list) or not 1 <= len(ids) <= 12 or not all(isinstance(item, str) and len(item) <= 80 for item in ids):
        raise ValueError("Wybierz przedmioty do zamówienia.")
    if delivery not in ("courier", "pickup", "cod") or payment not in ("blik", "card", "cod") or (delivery == "cod") != (payment == "cod"):
        raise ValueError("Sprawdź opcje dostawy i płatności.")
    items = rows(con.execute(f"SELECT id,title,price,seller,image FROM market_items WHERE available=1 AND id IN ({','.join('?' for _ in ids)})", ids))
    if len(items) != len(ids):
        raise Problem(409, "Część koszyka jest już niedostępna. Odśwież katalog.")
    subtotal = sum(item["price"] for item in items)
    shipping = 0 if delivery == "pickup" else (500 if delivery == "cod" else 0) if subtotal >= 35000 else (2400 if delivery == "cod" else 1900)
    order_id = uuid4().hex
    con.execute("INSERT INTO market_orders (id,user_id,items,subtotal,shipping,delivery,payment) VALUES (?,?,?,?,?,?,?)",
                (order_id, uid, json.dumps(items, ensure_ascii=False), subtotal, shipping, delivery, payment))
    con.executemany("UPDATE market_items SET available=0 WHERE id=?", [(item,) for item in ids])
    return {"id": order_id, "total": subtotal + shipping}
