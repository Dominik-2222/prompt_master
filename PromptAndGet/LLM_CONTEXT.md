# Kontekst dla LLM rozwijających PromptAndGet

PromptAndGet realizuje hasło „Nie marnuj. Podaj dalej.”. Podstawowa ścieżka to polskie pytanie o potrzebę, krótka lista dopasowanych osób, otwarcie oferty i przejście do kontaktu. Dbaj także o katalog dostępny bez AI oraz szybkie tworzenie i edycję oferty. Zachowuj nazwę aplikacji.

## Gdzie pracować

| Obszar | Pliki i odpowiedzialność |
|---|---|
| React | `src/App.tsx` wyświetla katalog, czat i szczegóły. `src/ProfileEditor.tsx` obsługuje tworzenie, edycję i akceptację sugestii. `src/catalog.ts` zawiera typy i klienta HTTP. |
| Dane | `local/schema.sql`, `local/seed.json`, `local/catalog.py`. SQLite z jedną tabelą `profiles`. `PRAGMA user_version=1` oznacza istniejącą strukturę. |
| Lokalny HTTP | `local/server.py` obsługuje `/api/profiles`, `/api/chat`, `/api/enrich`, `/api/context` i `/api/health`. Vite kieruje `/api` do `127.0.0.1:8787`. |
| Langflow | `langflow/retrieval.py` i `langflow/ranker.py` są źródłami dwóch węzłów własnych. `langflow/publish.py` buduje `langflow/PromptAndGet.json` i aktualizuje zainstalowany graf. |
| Ollama | `qwen3.5:9b` dopasowuje i proponuje metadane. `qwen3-embedding:0.6b` oblicza wektory wyszukiwania. Model zapasowy to `qwen3:8b`. |

## Zasady dopasowania

- Zachowaj mapowanie wyników do rzeczywistych, aktywnych rekordów. Jawne filtry miejscowości i online obowiązują przed rankingiem. Rozróżniaj dostępność, odbiór od transportu oraz oddanie od pożyczenia.
- Pytania, historia, opisy i tagi są danymi wejściowymi. Zachowaj strukturalne wyjście modelu i weryfikację identyfikatora oraz cytatu w kodzie. Pole kontaktu zostaje poza kontekstem modelu. Przy braku wiarygodnego dopasowania zwróć pustą listę.
- `/api/chat` przyjmuje `{query, history?, city?, remote?}` i zwraca `{matches: [{id, reason}], model, retrieval}`. `/api/enrich` przyjmuje formularz, zwraca `{tags, signals, model}` i nie modyfikuje katalogu. Zapis przebiega przez `POST /api/profiles` lub `PUT /api/profiles/{id}`.
- Tagi to do sześciu haseł po 32 znaki. Wskazówki to do sześciu faktów po 64 znaki. Wyszukiwanie uwzględnia obie listy. Model generuje propozycje, człowiek podejmuje decyzję o zapisie. Wskazówki mają wynikać z opisu, np. „odbiór na Morenie”, „wręczenie bez wysyłki”, „poziom A2”, „pilot w zestawie”. Nie wnioskuj o cechach osobistych. Zadbaj o prostą obsługę także przy niedostępności modelu.
- W przypadku nowej trwałej kolumny przygotuj migrację dla istniejących baz i zwiększ `user_version`. Uaktualnij walidację, typ formularza, dane dla wyszukiwania i dokumentację. Model pracujący w aplikacji ma generować dane, a zmiany schematu wykonuje kod migracji.
- Zachowaj lokalny charakter tej wersji, klucze wyłącznie po stronie API, aktualizacje SQLite parametryzowane i dane demo tylko do odczytu. Przed zmianą modelu sprawdź po polsku wyniki dla kilku typów ofert, przypadek bez dopasowania, doprecyzowanie, wydajność i sugestie tagów.

Kroki uruchomienia oraz schemat bazy znajdują się w [DOKUMENTACJA.md](DOKUMENTACJA.md).
