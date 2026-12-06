"""Measure vector and geographic indexes on isolated, seeded synthetic data."""
import argparse
import json
import os
from pathlib import Path
from statistics import mean
from tempfile import TemporaryDirectory
from time import perf_counter

import numpy as np
import psycopg
from scipy.spatial import cKDTree


def vector(values):
    return "[" + ",".join(map(str, values.tolist())) + "]"


def evaluate(method, inputs, truth, prepare_seconds, size=None):
    elapsed, recall = [], []
    for query, expected in zip(inputs, truth):
        start = perf_counter()
        identifiers = method(query)
        elapsed.append((perf_counter() - start) * 1000)
        recall.append(len(set(identifiers) & set(expected)) / max(1, len(expected)))
    return {f"p{p}_ms": round(float(np.percentile(elapsed, p)), 3) for p in (50, 95, 99)} | {
        "mean_ms": round(mean(elapsed), 3), "serial_qps": round(len(elapsed) * 1000 / sum(elapsed), 1),
        "recall_at_10": round(mean(recall), 4), "build_s": round(prepare_seconds, 2), "bytes": size,
    }


def unit_points(latlon):
    lat, lon = np.radians(latlon).T
    return np.column_stack((np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)))


def run(dsn, rows, queries, chroma, numpy_only=False):
    rng = np.random.default_rng(20261206)
    start = perf_counter()
    matrix = rng.standard_normal((rows, 256), dtype=np.float32)
    norms = np.sqrt(np.einsum("ij,ij->i", matrix, matrix))
    matrix /= norms[:,None]
    build = perf_counter() - start
    inputs = matrix[rng.choice(rows, min(queries, rows), replace=False)].copy()
    inputs += rng.normal(0, 0.02, inputs.shape)
    inputs /= np.linalg.norm(inputs, axis=1, keepdims=True)
    locations = rng.uniform([49, 14.1], [54.8, 24.2], (rows, 2))

    def numpy_exact(query):
        distances = matrix @ query
        sample = np.argpartition(distances, -10)[-10:]
        return sample[np.argsort(-distances[sample])].tolist()

    expected = [numpy_exact(query) for query in inputs]
    report = {"numpy_exact": evaluate(numpy_exact, inputs, expected, build, matrix.nbytes)}
    if numpy_only:
        return report
    if not dsn:
        raise ValueError("Ustaw połączenie do testowego PostgreSQL.")
    with psycopg.connect(dsn) as db:
        db.execute("""CREATE TEMP TABLE candidates(id integer PRIMARY KEY, category integer,
                     embedding vector(256), location geography(Point,4326))""")
        db.execute("SET maintenance_work_mem='256MB'")
        start = perf_counter()
        with db.cursor().copy("COPY candidates (id,category,embedding,location) FROM STDIN") as copy:
            for index, values in enumerate(matrix):
                lat, lon = locations[index]
                copy.write_row((index, index % 20, vector(values), f"SRID=4326;POINT({lon} {lat})"))
        db.execute("ANALYZE candidates")
        build = perf_counter() - start
        pg_inputs = [vector(query) for query in inputs]

        def pg_query(query, half=False, category=None):
            field = "embedding::halfvec(256)" if half else "embedding"
            typ = "halfvec" if half else "vector"
            filter_sql = "WHERE category=%s" if category is not None else ""
            parameters = (category, query) if category is not None else (query,)
            return [row[0] for row in db.execute(f"""SELECT id FROM candidates {filter_sql}
                      ORDER BY {field} <=> %s::{typ} LIMIT 10""", parameters)]

        filtered = [pg_query(query, category=4) for query in pg_inputs]
        pg_size = db.execute("SELECT pg_total_relation_size('candidates')").fetchone()[0]
        report["pgvector_exact"] = evaluate(pg_query, pg_inputs, expected, build, pg_size)
        db.execute("SET enable_seqscan=off")
        db.execute("SET hnsw.iterative_scan='strict_order'")
        for key, expression, index_name in (
            ("pgvector_hnsw", "embedding vector_cosine_ops", "bench_hnsw"),
            ("pgvector_halfvec_hnsw", "(embedding::halfvec(256)) halfvec_cosine_ops", "bench_half"),
        ):
            start = perf_counter()
            db.execute(f"CREATE INDEX {index_name} ON candidates USING hnsw ({expression})")
            duration = perf_counter() - start
            half = key == "pgvector_halfvec_hnsw"
            index_size = db.execute("SELECT pg_relation_size(%s::regclass)", (index_name,)).fetchone()[0]
            report[key] = evaluate(lambda q: pg_query(q, half), pg_inputs, expected, duration, index_size)
            report[key + "_filter_5pct"] = evaluate(lambda q: pg_query(q, half, 4), pg_inputs, filtered, duration, index_size)
        start = perf_counter()
        db.execute("CREATE INDEX bench_geo ON candidates USING gist(location)")
        geo_build = perf_counter() - start
        start = perf_counter()
        tree = cKDTree(unit_points(locations))
        kd_build = perf_counter() - start
        radius = 2 * np.sin(20 / (2 * 6371))
        geo_inputs = locations[:len(inputs)]
        points = unit_points(geo_inputs)
        truth = tree.query_ball_point(points, radius)

        def postgis(point):
            return [row[0] for row in db.execute("""SELECT id FROM candidates WHERE ST_DWithin(location,
                ST_Point(%s,%s,4326)::geography,20000,false)""", (float(point[1]), float(point[0])))]

        report["geography_ckdtree"] = evaluate(lambda q: tree.query_ball_point(q, radius), points, truth, kd_build)
        report["geography_postgis"] = evaluate(postgis, geo_inputs, truth, geo_build)

    if chroma:
        import chromadb
        from chromadb.config import Settings
        settings = Settings(anonymized_telemetry=False)
        with TemporaryDirectory() as path:
            for key, client in (("chroma_memory", chromadb.EphemeralClient(settings=settings)),
                                ("chroma_persistent", chromadb.PersistentClient(path=path, settings=settings))):
                start = perf_counter()
                collection = client.create_collection("bench", configuration={"hnsw": {"space": "cosine"}})
                for offset in range(0, rows, 1024):
                    subset = matrix[offset:offset + 1024]
                    collection.add(ids=[str(index) for index in range(offset, offset + len(subset))],
                                   embeddings=subset.tolist())
                build = perf_counter() - start

                def query(chosen):
                    result = collection.query(query_embeddings=[chosen.tolist()], n_results=10, include=[])
                    return list(map(int, result["ids"][0]))

                size = sum(p.stat().st_size for p in Path(path).rglob("*") if p.is_file()) if key.endswith("persistent") else None
                report[key] = evaluate(query, inputs, expected, build, size)
                client.delete_collection("bench")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rows", type=int, default=1000, choices=(1000, 10000, 100000, 500000, 1000000))
    parser.add_argument("--queries", type=int, default=30)
    parser.add_argument("--chroma", action="store_true")
    parser.add_argument("--numpy-only", action="store_true")
    args = parser.parse_args()
    print(json.dumps({"rows": args.rows, "queries": args.queries, "engines": run(
        os.getenv("PROMPTANDGET_POSTGRES_URL"), args.rows, args.queries, args.chroma, args.numpy_only)}, indent=2))
