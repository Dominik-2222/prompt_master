import json
from urllib.request import Request, urlopen

from lfx.custom.custom_component.component import Component
from lfx.io import MessageTextInput, Output, StrInput
from lfx.schema import Data


class PromptAndGetCatalogue(Component):
    display_name = "SQLite · katalog ofert"
    description = "Odczytuje aktywne profile SQLite przez lokalne API i wyszukuje je semantycznie."
    icon = "Database"
    name = "PromptAndGetCatalogue"

    inputs = [
        MessageTextInput(name="request", display_name="Pytanie lub formularz", required=True),
        StrInput(name="api_base", display_name="Lokalne API katalogu", value="http://127.0.0.1:8787"),
    ]
    outputs = [Output(name="context", display_name="Kontekst", method="retrieve")]

    def retrieve(self) -> Data:
        try:
            data = json.loads(self.request)
        except (ValueError, TypeError):
            data = None
        if not isinstance(data, dict):
            data = {"query": self.request}
        if data.get("operation") == "enrich":
            return Data(data=data)
        request = Request(self.api_base.rstrip("/") + "/api/context",
                          json.dumps(data, ensure_ascii=False).encode(), {"Content-Type": "application/json"})
        with urlopen(request, timeout=32) as response:
            result = json.load(response)
        self.status = f"Kandydaci: {len(result['candidates'])} • {result['retrieval']}"
        return Data(data=result)
