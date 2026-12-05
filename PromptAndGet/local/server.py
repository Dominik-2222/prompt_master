import json
import logging
import os
import re
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import URLError
from urllib.request import Request, urlopen

from catalog import KINDS, MODES, draft, initialize, normalized, profiles, save

PORT = 8787
LANGFLOW = os.getenv("LANGFLOW_URL", "http://127.0.0.1:7860").rstrip("/")
OLLAMA = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
FLOW = os.getenv("LANGFLOW_FLOW_ID", "promptandget")
EMBED_MODEL = "qwen3-embedding:0.6b"
ORIGINS = {f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (5173, 4173, PORT)}


def post(url, payload, headers=None, timeout=100):
    request = Request(url, json.dumps(payload, ensure_ascii=False).encode(),
                      {"Content-Type": "application/json", **(headers or {})})
    with urlopen(request, timeout=timeout) as response:
        return json.load(response)


def public_facts(item):
    return {**{field: item[field] for field in
               ("id", "title", "city", "availability", "description", "remote", "tags", "signals")},
            "kind": KINDS[item["kind"]], "mode": MODES[item["mode"]]}


def embed(texts):
    return post(OLLAMA + "/api/embed",
                {"model": EMBED_MODEL, "input": texts, "dimensions": 256, "keep_alive": "10m",
                 "options": {"num_ctx": 3072}},
                timeout=12)["embeddings"]


@lru_cache(maxsize=1)
def catalogue_vectors(texts):
    return tuple(embed(texts))


def match_context(data):
    items = [public_facts(item) for item in profiles() if item["active"]
             and (not data["city"] or normalized(item["city"]) == normalized(data["city"]))
             and (not data["remote"] or item["remote"])]
    if not items:
        return {**data, "candidates": [], "retrieval": "empty"}

    texts = tuple(json.dumps({key: value for key, value in item.items() if key != "id"}, ensure_ascii=False)
                  for item in items)
    search = " ".join(data["history"] + [data["query"]])
    words = set(re.findall(r"\w{3,}", normalized(search)))
    scores = [len(words & set(re.findall(r"\w{3,}", normalized(text)))) for text in texts]
    retrieval = "lexical"
    try:
        # shortcut: one in-memory vector batch, replace with an indexed store for a large catalogue.
        query_vector = embed("Instruct: Znajdź ofertę pasującą do potrzeby opisanej po polsku.\nQuery: " + search)[0]
        scores = [sum(a * b for a, b in zip(vector, query_vector)) + min(overlap, 5) * 0.025
                  for vector, overlap in zip(catalogue_vectors(texts), scores)]
        retrieval = "semantic"
    except (URLError, TimeoutError, ValueError, KeyError, IndexError):
        logging.warning("Ollama embeddings unavailable, using lexical candidate order")
    ranked = sorted(zip(scores, items), key=lambda pair: pair[0], reverse=True)
    return {**data, "candidates": [item for _, item in ranked[:8]], "retrieval": retrieval}


def trimmed(value, limit, required=False):
    if not isinstance(value, str) or len(value.strip()) > limit or (required and not value.strip()):
        raise ValueError(f"Wpisz tekst o długości do {limit} znaków.")
    return value.strip()


def chat_request(data):
    history = data.get("history", [])
    remote = data.get("remote", False)
    if not isinstance(history, list) or len(history) > 3 or not isinstance(remote, bool):
        raise ValueError("Niepoprawna historia lub filtry wyszukiwania.")
    return {"operation": "match", "query": trimmed(data.get("query"), 500, True),
            "history": [trimmed(value, 500, True) for value in history],
            "city": trimmed(data.get("city", ""), 60), "remote": remote}


def enrichment_request(data):
    item = draft(data)
    return {"operation": "enrich", "profile": {field: item[field] for field in
            ("title", "kind", "mode", "city", "availability", "description", "remote")}}


def flow(data):
    key = os.getenv("LANGFLOW_API_KEY")
    if not key:
        raise URLError("Brak konfiguracji Langflow")
    result = post(f"{LANGFLOW}/api/v1/run/{FLOW}", {
        "input_value": json.dumps(data, ensure_ascii=False), "input_type": "chat", "output_type": "chat",
    }, {"x-api-key": key})
    try:
        output = result["outputs"][0]["outputs"][0]["results"]["message"]["text"]
        answer = json.loads(output)
        field = "matches" if data["operation"] == "match" else "tags"
        if not isinstance(answer, dict) or not isinstance(answer.get(field), list):
            raise ValueError("Niepoprawny format odpowiedzi")
        return answer
    except (ValueError, KeyError, TypeError, IndexError) as error:
        raise URLError("Langflow nie zwrócił wyniku") from error


class API(BaseHTTPRequestHandler):
    def answer(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/profiles":
            self.answer(200, profiles())
        elif self.path == "/api/health":
            self.answer(200, {"catalogue": True, "flow": FLOW, "configured": bool(os.getenv("LANGFLOW_API_KEY"))})
        else:
            self.answer(404, {"error": "Nie znaleziono endpointu."})

    def do_PUT(self):
        self.do_POST()

    def do_POST(self):
        if self.headers.get("Origin") and self.headers["Origin"] not in ORIGINS:
            self.answer(403, {"error": "Dozwolone są wyłącznie lokalne adresy aplikacji."})
            return
        try:
            if self.headers.get_content_type() != "application/json":
                raise ValueError("Oczekiwano danych JSON.")
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 16000:
                raise ValueError("Niepoprawny rozmiar danych.")
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError("Oczekiwano obiektu JSON.")
            if self.command == "POST" and self.path == "/api/profiles":
                self.answer(201, save(data))
            elif self.command == "PUT" and self.path.startswith("/api/profiles/"):
                try:
                    self.answer(200, save(data, self.path.removeprefix("/api/profiles/")))
                except KeyError:
                    self.answer(404, {"error": "Profil nie istnieje lub jest przykładem demonstracyjnym."})
            elif self.command == "POST" and self.path == "/api/chat":
                self.answer(200, flow(chat_request(data)))
            elif self.command == "POST" and self.path == "/api/enrich":
                self.answer(200, flow(enrichment_request(data)))
            elif self.command == "POST" and self.path == "/api/context":
                self.answer(200, match_context(chat_request(data)))
            else:
                self.answer(404, {"error": "Nie znaleziono endpointu."})
        except (URLError, TimeoutError, KeyError, IndexError) as error:
            logging.warning("Integration failed on %s (%s)", self.path, type(error).__name__)
            self.answer(503, {"error": "Usługa AI jest chwilowo niedostępna. Sprawdź Langflow i Ollamę, potem spróbuj ponownie."})
        except ValueError as error:
            self.answer(400, {"error": str(error) if not isinstance(error, json.JSONDecodeError) else "Niepoprawne dane JSON."})


if __name__ == "__main__":
    initialize()
    print(f"PromptAndGet API · http://127.0.0.1:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), API).serve_forever()
