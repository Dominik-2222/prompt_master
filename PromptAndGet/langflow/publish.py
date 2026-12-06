"""Regenerate the importable graph and publish it to the local Langflow instance."""
import json
import os
import sys
from copy import deepcopy
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from dotenv import dotenv_values

HERE = Path(__file__).resolve().parent
BASE = os.getenv("LANGFLOW_URL", "http://127.0.0.1:7860") + "/api/v1"
FLOW_ID = "c425499a-7217-4e31-beb4-e97736f30a6d"


INTELLIGENCE_IDS = {'query': '2efd2d65-9a67-4828-882e-e6dbcc7314ca', 'listing': '0b97901e-9f59-4591-a1a6-876c081656b0', 'profile': '6b350d8f-7f16-4f96-b08e-be4957d029af', 'explain': '345e9f6c-181d-4897-8bff-fb9d262427c2', 'solution': 'd1ce6849-8f84-4fac-a706-f6f71419653c'}


def api(path, payload=None, method=None, token=None):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    if isinstance(payload, dict):
        payload = json.dumps(payload, ensure_ascii=False).encode()
        headers["Content-Type"] = "application/json"
    elif payload:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    with urlopen(Request(BASE + path, payload, headers, method=method), timeout=30) as response:
        return json.load(response)


def edge(source, target, output, field):
    source_data = source["data"]
    target_data = target["data"]
    source_port = next(port for port in source_data["node"]["outputs"] if port["name"] == output)
    target_port = target_data["node"]["template"][field]
    start = dict(dataType=source_data["type"], id=source["id"], name=output, output_types=source_port["types"])
    end = dict(fieldName=field, id=target["id"], inputTypes=target_port["input_types"], type=target_port["type"])
    start_handle, end_handle = (json.dumps(port).replace('"', 'œ') for port in (start, end))
    return {"id": f"reactflow__edge-{source['id']}{start_handle}-{target['id']}{end_handle}",
            "source": source["id"], "target": target["id"], "sourceHandle": start_handle, "targetHandle": end_handle,
            "data": {"sourceHandle": start, "targetHandle": end}, "animated": False, "className": "", "selected": False}


def graph_node(node, kind):
    identifier = kind + "-pag"
    return {"id": identifier, "type": "genericNode", "data": {
        "id": identifier, "type": kind, "node": node, "display_name": node["display_name"],
        "description": node["description"], "selected_output": node["outputs"][0]["name"],
    }}


def publish(export, filename, token):
    (HERE / (filename + ".json")).write_text(json.dumps(export, ensure_ascii=False, indent=2) + "\n")
    try:
        api("/flows/" + export["id"], {key: export[key] for key in ("name", "description", "data", "endpoint_name")},
            method="PATCH", token=token)
    except HTTPError as error:
        if error.code not in (403, 404):
            raise
        if filename == "PromptAndGet" and len(sys.argv) > 1 and not sys.argv[1].startswith("--"):
            original = api("/flows/" + sys.argv[1], token=token)
            export["folder_id"] = original["folder_id"]
        api("/flows/", export, token=token)


def main():
    env = dotenv_values(HERE.parent / ".env")
    credentials = urlencode({
        "username": os.getenv("LANGFLOW_SUPERUSER") or env["LANGFLOW_SUPERUSER"],
        "password": os.getenv("LANGFLOW_SUPERUSER_PASSWORD") or env["LANGFLOW_SUPERUSER_PASSWORD"],
    }).encode()
    token = api("/login", credentials)["access_token"]
    catalogue = api("/all", token=token)["input_output"]
    first, last = (graph_node(catalogue[kind], kind) for kind in ("ChatInput", "ChatOutput"))
    for node in (first, last):
        template = node["data"]["node"]["template"]
        template["should_store_message"]["value"] = False
        template["input_value"]["value"] = ""
    middle = []
    for filename in ("retrieval.py", "ranker.py"):
        custom = api("/custom_component", {"code": (HERE / filename).read_text()}, token=token)
        middle.append(graph_node(custom["data"], custom["type"]))
    retrieval, ranker = middle
    nodes = [first, retrieval, ranker, last]
    for index, node in enumerate(nodes):
        node["position"] = node["positionAbsolute"] = {"x": index * 400, "y": 0}
        node["selected"] = False
    data = {"nodes": nodes, "edges": [edge(first, retrieval, "message", "request"),
                                    edge(retrieval, ranker, "context", "context"),
                                    edge(ranker, last, "message", "input_value")],
            "viewport": {"x": 40, "y": 80, "zoom": 0.75}}
    export = {"name": "PromptAndGet · lokalne dopasowanie", "endpoint_name": "promptandget",
              "description": "Aktywne oferty SQLite → lokalne wyszukiwanie i dobór w Ollamie. Obsługuje też sugestie tagów.",
              "id": FLOW_ID, "data": data, "is_component": False, "last_tested_version": "1.13.5"}
    if "--intelligence-only" not in sys.argv:
        publish(export, "PromptAndGet", token)
    custom = api("/custom_component", {"code": (HERE / "intelligence.py").read_text()}, token=token)
    for task, title in (
        ("query", "Query Intelligence"), ("listing", "Listing Intelligence"),
        ("profile", "Profile Intelligence"), ("explain", "Explainable Recommendations"),
        ("solution", "Solution Builder"),
    ):
        component = graph_node(deepcopy(custom["data"]), custom["type"])
        component["data"]["node"]["template"]["task"]["value"] = task
        for index, node in enumerate((first, component, last)):
            node["position"] = node["positionAbsolute"] = {"x": index * 400, "y": 0}
            node["selected"] = False
        graph = {
            "name": "PromptAndGet · " + title, "endpoint_name": "pag-" + task,
            "description": "Lokalna analiza w Ollamie. Wynik w JSON.", "is_component": False,
            "last_tested_version": "1.13.5", "id": INTELLIGENCE_IDS[task],
            "data": {"nodes": [first, component, last], "edges": [
                edge(first, component, "message", "request"), edge(component, last, "message", "input_value")
            ], "viewport": {"x": 40, "y": 80, "zoom": 0.75}},
        }
        publish(graph, title.replace(" ", ""), token)
    config = HERE.parent / ".env.local"
    if not (dotenv_values(config).get("LANGFLOW_API_KEY") or os.getenv("LANGFLOW_API_KEY")):
        key = api("/api_key/", {"name": "PromptAndGet lokalnie"}, token=token)["api_key"]
        config.touch(mode=0o600, exist_ok=True)
        config.chmod(0o600)
        with config.open("a") as file:
            file.write(f"\nLANGFLOW_API_KEY={key}\n")
    print(f"Flow gotowy: {BASE.removesuffix('/api/v1')}/flow/{FLOW_ID}")


if __name__ == "__main__":
    main()
