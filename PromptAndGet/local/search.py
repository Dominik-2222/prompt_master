"""Hybrid search for the PostgreSQL catalogue. Generative AI never sets ranking facts."""
from datetime import date, datetime, timedelta
from decimal import Decimal
from functools import lru_cache
import logging
import math
import os
import re
from threading import BoundedSemaphore
from urllib.error import URLError
from zoneinfo import ZoneInfo

from catalog import normalized

MODEL = "qwen3-embedding:0.6b"
MODEL_DIGEST = "ac6da0dfba84"
VERSION = f"{MODEL}/{MODEL_DIGEST}/text-v1/256"
DIMENSIONS = 256
SLOTS = BoundedSemaphore(2)
CITIES = {
    "gdansk": ("Gdańsk", r"gdansk(?:u|a|iem)?"),
    "krakow": ("Kraków", r"krak(?:ow|owa|owem|owie)"),
    "warszawa": ("Warszawa", r"warszaw(?:a|ie|y|e|o)"),
    "zywiec": ("Żywiec", r"zyw(?:iec|cu|ca|cem)"),
}
TRADES = {"elektryk": r"elektryk\w*", "hydraulik": r"hydraulik\w*",
          "malarz": r"malarz\w*", "agd": r"serwis agd", "slusarz": r"slusarz\w*",
          "zlota-raczka": r"zlot\w+ raczk\w*"}
WEEKDAYS = ("poniedzial", "wtork", "srod", "czwart", "piat", "sobot", "niedziel")
DAY_NAMES = (r"poniedzial(?:ek|ku)", r"wtorek", r"srode", r"czwartek", r"piatek", r"sobote", r"niedziele")
STOP = set("chce szukam potrzebuje prosze moze ktos kogos mi pomoc oferte rzeczy osoba osobe osoby zrobic rzecz ktora ktory wykonac na do dla lub oraz za jest sie mam nie cos max maksymalnie budzet bede narzedzia zlecen zlecenia zlecenie".split())
ALIASES = {
    "wiertarka": ("wiertak", "wiertar", "wiercen", "otwor"),
    "wiertar": ("wiertaka", "wiertarki", "wiertarka", "wiertarke", "wiercenie"),
    "rower": ("przerzutk", "rowerow"),
    "napraw": ("regulac", "serwis"),
    "gniazd": ("elektryk", "wymian"),
    "monitor": ("wyswietlacz", "ekran"),
    "druk": ("drukark", "wydruk"),
}
TRANSACTIONS = {"sell": "Sprzedaż", "give": "Oddanie", "lend": "Wypożyczenie",
                "help": "Pomoc / usługa", "swap": "Wymiana"}
DEEP = re.compile(r"\b((?:wy)?remont\w*|w zamian|kilku fachowc\w*|ale nie mam|jak zrobic|jak rozwiazac)\b")


def enabled():
    return bool(os.getenv("PROMPTANDGET_POSTGRES_URL"))


def prefs(uid, payload=None):
    if not uid:
        return {}
    from postgres_store import database
    from psycopg.types.json import Jsonb
    with database() as db:
        if payload is None:
            row = db.execute("SELECT data FROM search_preferences WHERE user_id=%s", (uid,)).fetchone()
            return row["data"] if row else {}
        data = {}
        for field in ("city", "transport", "skills", "needs", "resources", "availability"):
            value = payload.get(field, "")
            if not isinstance(value, str) or len(value.strip()) > (60 if field == "city" else 400):
                raise ValueError(f"Niepoprawna wartość pola {field}.")
            data[field] = value.strip()
        for field, maximum in (("max_price", 100_000_000), ("max_km", 1000)):
            value = payload.get(field)
            if value is not None and (type(value) is not int or not 0 <= value <= maximum):
                raise ValueError(f"Niepoprawny limit {field}.")
            data[field] = value
        for field in ("used_first", "allow_swap"):
            value = payload.get(field, False)
            if type(value) is not bool:
                raise ValueError(f"Niepoprawna wartość pola {field}.")
            data[field] = value
        db.execute("SELECT pg_advisory_xact_lock(277504)")
        if not db.execute("SELECT 1 FROM accounts WHERE id=%s AND email NOT LIKE '%%@deleted.invalid'", (uid,)).fetchone():
            raise ValueError("Sesja konta wygasła.")
        db.execute("""INSERT INTO search_preferences VALUES (%s,%s)
                      ON CONFLICT (user_id) DO UPDATE SET data=excluded.data""", (uid, Jsonb(data)))
        return data


def technical(text):
    specifications = set()
    model_pattern = r"\b(?:rtx|gtx|rx)\s*[- ]?\s*\d{3,5}(?:\s*[- ]?\s*(?:ti|super|xtx|xt))?\b|\b[a-z]{2,6}-?\d{2,6}[a-z0-9]{0,4}\b"
    for model in re.finditer(model_pattern, text):
        specifications.add(re.sub(r"[- ]+", "", model.group()))
    measurements = re.sub(model_pattern, " ", text)
    city_patterns = "|".join(pattern for _, pattern in CITIES.values())
    measurements = re.sub(rf"\bw\s+(?:{city_patterns})\b", " ", measurements)
    for value, unit in re.findall(r"(?<!\w)(\d+(?:[.,]\d+)?)\s*(v|ah|mah|w|gb|tb|mm|cm)\b", measurements):
        specifications.add(format(Decimal(value.replace(",", ".")).normalize(), "f") + unit)
    return specifications


def intent(query, filters, settings, today=None):
    today = today or datetime.now(ZoneInfo("Europe/Warsaw")).date()
    text = normalized(query)
    specific = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", text)
    try:
        when = date.fromisoformat(specific[1]) if specific else None
    except ValueError as error:
        raise ValueError("Podaj poprawną datę w formacie RRRR-MM-DD.") from error
    if when is None:
        if re.search(r"\bpojutrze\b", text):
            when = today + timedelta(days=2)
        elif re.search(r"\bjutro\b", text):
            when = today + timedelta(days=1)
        elif re.search(r"\bdzis(?:iaj)?\b", text):
            when = today
    if when is None:
        for index, pattern in enumerate(DAY_NAMES):
            if re.search(r"\b(?:w|na) " + pattern + r"\b", text):
                when = today + timedelta(days=(index - today.weekday()) % 7)
                break
    time_match = re.search(r"\b(?:o|godz\.?)\s*([01]?\d|2[0-3]):([0-5]\d)\b", text)
    at = f"{int(time_match[1]):02d}:{time_match[2]}" if time_match else ""
    budget = re.search(r"\b(?:do|budzet(?:em)?|maks(?:ymalnie|imum)?|max|za)\s*(\d{1,7}(?:[.,]\d{1,2})?)\s*(?:zl|pln)\b", text)
    radius = re.search(r"\b(\d{1,4})\s*km\b", text)
    named = [name for key, (name, pattern) in CITIES.items() if re.search(r"\b" + pattern + r"\b", text)]
    free = bool(re.search(r"\b(darmo|bezplatn\w*|bez wydawania pieniedzy|bez kosztow)\b", text))
    modes = [
        ("swap", r"\b(w zamian|wymien\w*|barter\w*)\b"),
        ("lend", r"\b(pozycz\w*|wypozycz\w*)\b"),
        ("give", r"\b(odda\w*|otrzymac za darmo)\b"),
        ("sell", r"\b(kup\w*|zakup\w*)\b"),
    ]
    mode = filters.get("mode") or next((key for key, pattern in modes if re.search(pattern, text)), "")
    city = filters.get("city") or (named[0] if len(named) == 1 else "")
    km = filters.get("max_km")
    if km is None:
        km = int(radius[1]) if radius else settings.get("max_km") if not city else None
    if not city and km is not None:
        city = settings.get("city", "")
    limit = filters.get("max_price")
    if limit is None:
        limit = 0 if free else int(Decimal(budget[1].replace(",", ".")) * 100) if budget else settings.get("max_price")
    trades = [key for key, pattern in TRADES.items() if re.search(r"\b" + pattern + r"\b", text)]
    technical_ids = technical(text)
    quantity = re.search(r"\b(\d{1,5})\s*(?:szt(?:uk\w*)?)\b", text)
    direction = filters.get("direction") or ("request" if re.search(r"\b(?:szukam|znajdz) (?:mi )?zlecen", text) else "offer")
    unit = re.search(r"\b(?:zl|pln)\s*(?:/|za)\s*(h\b|godz\w*|dni\w*|dzien\b|szt\w*)", text)
    price_unit = ("hour" if unit[1].startswith(("h", "godz")) else "item" if unit[1].startswith("szt") else "day") if unit else ""
    issue = ""
    if len(named) > 1 and not filters.get("city"):
        issue = "Wybierz jedną miejscowość wyszukiwania."
    elif at and when is None:
        issue = "Podaj dzień dla wskazanej godziny."
    elif km is not None and normalized(city).split(",")[0].strip() not in CITIES:
        issue = "Podaj obsługiwaną miejscowość, od której mam liczyć odległość."
    elif re.search(r"\b(?:eur|usd|gbp|euro|dolar\w*)\b", text):
        issue = "Podaj limit w PLN."
    return {"city": city, "max_km": km, "max_price": limit, "mode": mode, "kind": filters.get("kind", ""),
            "specialty": filters.get("specialty") or (trades[0] if len(trades) == 1 else ""), "remote": bool(filters.get("remote") or re.search(r"\b(online|zdalnie|zdalna)\b", text)),
            "date": when.isoformat() if when else "", "time": at, "weekend": bool(re.search(r"\bweekend\w*\b", text)),
            "technical": sorted(technical_ids), "path": "deep" if DEEP.search(text) else "fast",
            "source": filters.get("source", ""), "direction": direction, "price_unit": price_unit,
            "quantity": int(quantity[1]) if quantity else 1, "issue": issue}


def query_terms(query):
    text = normalized(query)
    # The second clause of an exchange describes the user's own skills.
    text = re.split(r"\bw zamian\b", text, maxsplit=1)[0]
    text = re.sub(r"\b\d+(?:[.,]\d+)?\s*(?:zl|pln|km)\b", "", text)
    skip = re.compile(r"(?:pozycz\w*|wypozycz\w*|weekend\w*|darmo|bezplat\w*|dzis\w*|jutro|pojutrze|kup\w*|zamian|wymien\w*)$")
    location = "|".join(pattern for _, pattern in CITIES.values())
    words = [word for word in re.findall(r"[a-z0-9]{3,}", text)
             if word not in STOP and not skip.fullmatch(word) and not re.fullmatch(location, word)]
    expanded = list(dict.fromkeys(words + [alias for word in words for key, aliases in ALIASES.items()
                                          if word.startswith(key) for alias in aliases]))
    return words[:20], expanded[:32]


def vector_text(vector):
    if not isinstance(vector, list) or len(vector) != DIMENSIONS or not all(type(v) in (float, int) and math.isfinite(v) for v in vector):
        raise ValueError("Ollama zwróciła nieprawidłowy wektor.")
    return "[" + ",".join(map(str, vector)) + "]"


@lru_cache(maxsize=256)
def query_vector(query, embed):
    if not SLOTS.acquire(timeout=0.08):
        raise URLError("Kolejka embeddingów jest zajęta.")
    try:
        return vector_text(embed("Instruct: Znajdź ofertę pasującą do potrzeby opisanej po polsku.\nQuery: " + query)[0])
    finally:
        SLOTS.release()


def available(row, demand):
    availability = normalized(row["availability"])
    if (demand["date"] or demand["weekend"]) and re.search(r"\b(niedostep\w*|nie pracuje|oprocz|z wyjatkiem)\b", availability):
        return False
    if demand["date"]:
        day = date.fromisoformat(demand["date"])
        if demand["date"] not in availability and WEEKDAYS[day.weekday()] not in availability:
            return False
    if demand["weekend"] and not ("weekend" in availability or "sobot" in availability or "niedziel" in availability):
        return False
    if demand["time"]:
        minutes = int(demand["time"][:2]) * 60 + int(demand["time"][3:])
        schedule = re.search(r"\b(?:od|po)\s*(\d{1,2})(?::([0-5]\d))?(?:\s*(?:do|[–-])\s*(\d{1,2})(?::([0-5]\d))?)?", availability)
        if not schedule:
            return False
        start = int(schedule[1]) * 60 + int(schedule[2] or 0)
        end = int(schedule[3]) * 60 + int(schedule[4] or 0) if schedule[3] else 24 * 60
        if not start <= minutes < end:
            return False
    return True


def search(query, filters, uid, embed, settings=None, semantic_query="", limit=8):
    from postgres_store import database
    settings = prefs(uid) if settings is None else settings
    constraints = intent(query, filters, settings)
    base = {"matches": [], "requirements": constraints, "retrieval": "hybrid", "model": None}
    if constraints["issue"]:
        return base
    words, terms = query_terms(query)
    if constraints["technical"]:
        terms = list(dict.fromkeys([*terms, *(piece for piece in re.findall(r"[a-z0-9]{2,}", normalized(query)) if piece.isdigit()),
                                    *constraints["technical"]]))
    if not terms and constraints["direction"] != "request":
        return {**base, "requirements": {**constraints, "issue": "Opisz rzecz lub usługę, której potrzebujesz."}}
    exact = bool(constraints["technical"])
    fts = " | ".join(term + (":*" if term.isalpha() and len(term) >= 4 else "") for term in terms)
    qtext = " ".join(words)
    browse_requests = constraints["direction"] == "request" and not qtext.strip()
    vector = None
    if not exact and embed and not browse_requests:
        try:
            vector = query_vector(semantic_query or qtext, embed)
        except (URLError, TimeoutError, ValueError, KeyError, TypeError, IndexError):
            base["retrieval"] = "lexical"
    city = normalized(constraints["city"])
    locality = city.split(",")[0].strip()
    center = locality or normalized(settings.get("city", "")).split(",")[0].strip()
    clauses = ["d.active=1", "d.quantity_available>=%(quantity)s", "d.owner_id IS DISTINCT FROM %(owner)s OR d.owner_id IS NULL"]
    params = {"owner": uid, "fts": fts, "qtext": qtext, "center": center, "vector": vector, "version": VERSION, "quantity": constraints["quantity"], "browse_requests": browse_requests}
    for key, column in (("kind", "kind"), ("mode", "transaction_type"), ("specialty", "specialty"), ("source", "source"), ("direction", "direction")):
        if constraints[key]:
            clauses.append(f"d.{column}=%({key})s")
            params[key] = constraints[key]
    if constraints["remote"]:
        clauses.append("d.remote=1")
    if constraints["max_price"] is not None:
        clauses.append("d.max_price_minor<=%(price)s")
        params["price"] = constraints["max_price"]
        if constraints["price_unit"]:
            clauses.append("d.price_unit=%(price_unit)s")
            params["price_unit"] = constraints["price_unit"]
        else:
            clauses.append("d.price_unit IN ('total','item')")
            clauses.append("(d.price_unit='total' OR d.max_price_minor::bigint * %(quantity)s<=%(price)s)")
    if constraints["max_km"] is not None:
        clauses.append("ST_DWithin(l.point,center.point,%(meters)s)")
        params["meters"] = constraints["max_km"] * 1000
    elif city:
        clauses.append("d.locality_id=%(center)s" if city == locality and locality in CITIES else "pag_search_text(d.city)=%(city)s")
        params["city"] = city
    if constraints["date"]:
        clauses.append("""NOT EXISTS (SELECT FROM bookings b JOIN profiles p ON p.id=b.profile_id
                       WHERE d.source='profile' AND b.status='accepted' AND b.date=%(date)s
                       AND (%(at)s='' OR b.time=%(at)s)
                       AND (b.profile_id=d.source_id OR (d.owner_id IS NOT NULL AND d.owner_id=p.owner_id)))""")
        params["date"] = constraints["date"]
        params["at"] = constraints["time"]
    where = " AND ".join("(" + clause + ")" for clause in clauses)
    with database() as db:
        found = db.execute(f"""
            WITH eligible AS NOT MATERIALIZED (
                SELECT d.*, ST_Distance(l.point, center.point) AS meters
                FROM search_documents d LEFT JOIN localities l ON d.locality_id=l.id
                LEFT JOIN localities center ON center.id=%(center)s WHERE {where}
            ), lexical AS (
                SELECT id,ts_rank_cd(terms,to_tsquery('simple',%(fts)s)) AS score FROM eligible
                WHERE terms @@ to_tsquery('simple',%(fts)s) ORDER BY score DESC,id LIMIT 80
            ), fuzzy AS (
                SELECT id,word_similarity(%(qtext)s,search_text) AS score FROM eligible
                WHERE search_text %%> %(qtext)s ORDER BY score DESC,id LIMIT 50
            ), semantic AS (
                SELECT d.id,e.embedding <=> %(vector)s::vector AS distance FROM eligible d
                JOIN search_embeddings e ON e.hash=d.hash AND e.model_version=%(version)s
                WHERE %(vector)s::vector IS NOT NULL ORDER BY distance,id LIMIT 80
            )
            SELECT d.id,d.source,d.source_id,d.title,d.city,d.transaction_type,d.kind,d.price_minor,
                d.availability,d.price_unit,d.direction,d.search_text,d.meters,l.score AS lexical,f.score AS fuzzy,s.distance AS semantic
            FROM eligible d LEFT JOIN lexical l USING(id) LEFT JOIN fuzzy f USING(id) LEFT JOIN semantic s USING(id)
            WHERE %(browse_requests)s OR l.id IS NOT NULL OR f.id IS NOT NULL OR s.id IS NOT NULL
            ORDER BY d.id LIMIT 400
            """, params).fetchall()
    required_specs = set(constraints["technical"])
    found = [row for row in found if available(row, constraints) and
             (not required_specs or required_specs <= technical(row["search_text"]))]
    if exact:
        found = [row for row in found if row["lexical"] or row["fuzzy"]]
    else:
        found = [row for row in found if browse_requests or row["lexical"] or row["fuzzy"] or
                 (row["semantic"] is not None and row["semantic"] <= 0.53)]
    scores = {row["id"]: 0.0 for row in found}
    # Each rank contributes in its own scale. Unrelated scores never enter fusion.
    for field, weight in (("lexical", 4 if exact else 2), ("fuzzy", 1), ("semantic", 2 if not exact else 0)):
        rows = [row for row in found if row[field] is not None and weight]
        rows.sort(key=lambda row: (row[field] if field == "semantic" else -row[field], row["id"]))
        for rank, row in enumerate(rows, 1):
            scores[row["id"]] += weight / (30 + rank)
    def priority(row):
        preferred = (settings.get("used_first") and row["source"] == "market") or (
            settings.get("allow_swap") and row["transaction_type"] == "swap")
        personal = 0.008 if preferred and not constraints["mode"] else 0
        return (-scores[row["id"]] - personal, row["meters"] if row["meters"] is not None else math.inf, row["id"])

    ordered = sorted(found, key=priority)
    matches = []
    for row in ordered[:limit]:
        reasons = []
        if exact:
            reasons.append("Zgodne oznaczenia techniczne")
        if row["lexical"]:
            reasons.append("Zgodne słowa w ofercie")
        if row["meters"] is not None:
            reasons.append(f"Około {row['meters']/1000:.1f} km między miejscowościami")
        if constraints["max_price"] is not None:
            reasons.append("Mieści się w budżecie")
        if constraints["date"] or constraints["weekend"]:
            reasons.append("Zgodna deklaracja dostępności")
        matches.append({"id": row["source_id"], "source": row["source"], "title": row["title"], "city": row["city"],
                        "price": row["price_minor"], "price_unit": row["price_unit"], "direction": row["direction"], "availability": row["availability"], "transaction": row["transaction_type"],
                        "distance_km": round(row["meters"]/1000, 1) if row["meters"] is not None else None,
                        "score": round(scores[row["id"]], 5), "reason": " · ".join(reasons) or "Podobna treść oferty"})
    return {**base, "matches": matches}


def index_batch(embed):
    from postgres_store import database
    with database() as db:
        rows = db.execute("""WITH jobs AS (
            SELECT id FROM search_documents d WHERE active=1 AND retry_at<=now() AND NOT EXISTS
                (SELECT FROM search_embeddings e WHERE e.hash=d.hash AND e.model_version=%s)
            ORDER BY retry_at,id LIMIT 24 FOR UPDATE SKIP LOCKED
        ) UPDATE search_documents d SET attempts=d.attempts+1,
            retry_at=now()+least(60, power(2,least(d.attempts,6))) * interval '1 minute'
            FROM jobs WHERE d.id=jobs.id RETURNING d.hash,d.embedding_text""", (VERSION,)).fetchall()
    documents = {row["hash"]: row["embedding_text"] for row in rows}
    if not documents:
        return 0
    try:
        with SLOTS:
            vectors = embed(list(documents.values()))
        if len(vectors) != len(documents):
            raise ValueError("Niepełna odpowiedź embeddingów.")
        records = [(digest, VERSION, vector_text(vector)) for digest, vector in zip(documents, vectors)]
        with database() as db, db.cursor() as cursor:
            db.execute("SELECT pg_advisory_xact_lock(277504)")
            cursor.executemany("""INSERT INTO search_embeddings SELECT %s,%s,%s::vector
                              WHERE EXISTS (SELECT FROM search_documents WHERE hash=%s AND active=1)
                              ON CONFLICT DO NOTHING""",
                               ((digest, version, vector, digest) for digest, version, vector in records))
    except (URLError, TimeoutError, ValueError, KeyError, TypeError):
        logging.warning("Indexing paused until retry: Ollama embedding batch failed")
    return len(documents)
