"""Benchmark typical local search requests and compare embedding dimensions."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from statistics import mean, quantiles
from sys import argv
from time import perf_counter
from urllib.request import Request, urlopen

CASES = (
    ("Szukam w Gdańsku wiertarki do pożyczenia na weekend", "ola"),
    ("Potrzebuję elektryka do wymiany gniazdka w Krakowie", "jan-kowalski"),
    ("Chcę pożyczyć pompkę rowerową w Krakowie", "piotr"),
    ("Wiertarko-wkrętarka DeWalt 20 V 5 Ah", "wkretarka-dewalt-18v"),
    ("RTX 4070 Ti", None),
    ("Akumulator 18 V 5 Ah", None),
)


def http(url, payload):
    req = Request(url, json.dumps(payload).encode(), {"Content-Type": "application/json"})
    with urlopen(req, timeout=100) as response:
        return json.load(response)


def api():
    endpoint = os.getenv("PAG_TEST_URL", "http://localhost:5173") + "/api/chat"

    def call(case):
        query, correct = case
        start = perf_counter()
        result = http(endpoint, {"query": query})
        ids = [row["id"] for row in result["matches"]]
        rank = ids.index(correct) + 1 if correct in ids else 1 if correct is None and not ids else 0
        return (perf_counter() - start) * 1000, rank

    def summary(results, seconds):
        times, ranks = zip(*results)
        return {"requests": len(times), "p50_ms": round(quantiles(times, n=100)[49], 2),
                "p95_ms": round(quantiles(times, n=100)[94], 2), "p99_ms": round(quantiles(times, n=100)[98], 2),
                "qps": round(len(times) / seconds, 1),
                "mrr": round(mean(1 / rank if rank else 0 for rank in ranks), 4),
                "top_1": sum(rank == 1 for rank in ranks)}

    first = [(q, *call((q, correct))) for q, correct in CASES]
    report = {"initial": first}
    for workers in (1, 4):
        start = perf_counter()
        with ThreadPoolExecutor(max_workers=workers) as pool:
            report[str(workers)] = summary(list(pool.map(call, CASES * 8)), perf_counter() - start)
    return report


def embeddings():
    import numpy as np
    import psycopg
    with psycopg.connect(os.environ["PROMPTANDGET_POSTGRES_URL"]) as db:
        documents = db.execute("SELECT source_id,embedding_text FROM search_documents WHERE active=1 ORDER BY id").fetchall()
    endpoint = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434") + "/api/embed"
    texts = [text for _, text in documents]
    tests = [case for case in CASES if case[1] and any(pid == case[1] for pid, _ in documents)]
    queries = ["Instruct: Znajdź ofertę pasującą do potrzeby opisanej po polsku.\nQuery: " + q for q, _ in tests]
    result = {}
    for dimension in (256, 512, 1024):
        start = perf_counter()
        values = http(endpoint, {"model": "qwen3-embedding:0.6b", "input": [*texts, *queries],
                                 "dimensions": dimension, "keep_alive": "10m", "options": {"num_ctx": 3072}})
        vectors = np.array(values["embeddings"], dtype=np.float32)
        assert vectors.shape == (len(texts) + len(queries), dimension)
        scores = vectors[len(texts):] @ vectors[:len(texts)].T
        ranked = np.argsort(-scores, axis=1)
        ranks = [next(rank for rank, index in enumerate(row, 1) if documents[index][0] == expected)
                 for row, (_, expected) in zip(ranked, tests)]
        result[dimension] = {"batch_ms": round((perf_counter() - start) * 1000, 2), "bytes": vectors[:len(texts)].nbytes,
                             "mrr": round(mean(1 / rank for rank in ranks), 4), "ranks": ranks}
    return result


if __name__ == "__main__":
    print(json.dumps(embeddings() if "--embeddings" in argv else api(), indent=2, ensure_ascii=False))
