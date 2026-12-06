# Kontekst dla LLM rozwijających PromptAndGet

Na aktualnej instalacji źródłem prawdy jest PostgreSQL. Opis 2.0, ranking i zasady migracji są w [MECHANIZMY_APLIKACJI.md](MECHANIZMY_APLIKACJI.md). Zmiany ofert aktualizują projekcję transakcyjnie. Traktuj aktywną konfigurację i healthcheck jako rozstrzygające przy odtwarzaniu środowiska.

PromptAndGet realizuje hasło „Nie marnuj. Podaj dalej.”. Podstawowa ścieżka to polskie pytanie o potrzebę, krótka lista dopasowanych osób, otwarcie oferty i przejście do kontaktu. Dbaj także o katalog dostępny bez AI oraz szybkie tworzenie i edycję oferty. Zachowuj nazwę aplikacji.

## Gdzie pracować

| Obszar | Pliki i odpowiedzialność |
|---|---|
| React | `src/App.tsx` obsługuje nawigację i stan danych. `src/BrowsePages.tsx` wyświetla katalog, czat i profil, a `src/UtilityPages.tsx` ustawienia i rezerwacje. `src/AccountPages.tsx`, `src/Marketplace.tsx`, `src/NoterPage.tsx` i `src/HiredPage.tsx` obsługują konta, rozmowy, rynek, NoterAI i zatrudnionych wykonawców. `src/ProfileEditor.tsx` obsługuje tworzenie, edycję i akceptację sugestii. `src/catalog.ts` zawiera typy i klienta HTTP. |
| Dane | `local/schema.sql`, `local/migration_002.sql`, `local/migration_003.sql`, `local/migration_004.sql`, `local/catalog.py` i `local/community.py`. `PRAGMA user_version=3` oznacza wersję z historią NoterAI oraz aliasami produktów. `PRAGMA user_version=4` dodaje branże i zlecenia demonstracyjne. Wersja 7 obejmuje cennik, szczegóły rezerwacji, parametry demonstracyjne i lata doświadczenia. Dawne tabele wsparcia są archiwalne, bez endpointu. |
| Lokalny HTTP | `local/server.py` obsługuje `/api/profiles`, `/api/chat`, `/api/enrich`, `/api/context` i `/api/health`. Konta i operacje prywatne obsługują `/api/auth/*`, `/api/session`, `/api/workspace` oraz endpointy zapisów. `/api/cv` przetwarza wybrany plik lokalnie. `GET/POST /api/noter-ai` zwraca historię konta lub analizuje listę dla aktualnej bazy. Vite kieruje `/api` do `127.0.0.1:8787`. |
| Dostępność | `src/accessibility.tsx` obsługuje preferencje. `src/components/HeadTrackingController.tsx` i `HeadCalibrationModal.tsx` korzystają z lokalnego strumienia i MediaPipe Face Landmarker, a `KeyboardNavigation.tsx` obsługuje globalne numery sekcji i numery wewnętrznych kontrolek. `src/navigation-controls.ts` udostępnia wspólną obsługę kontrolek obu trybom. |
| Langflow | `langflow/retrieval.py` i `langflow/ranker.py` są źródłami dwóch węzłów własnych. `langflow/publish.py` buduje `langflow/PromptAndGet.json` i aktualizuje zainstalowany graf. |
| Ollama | `qwen3.5:9b` dopasowuje i proponuje metadane. `qwen3-embedding:0.6b` oblicza wektory wyszukiwania. Model zapasowy to `qwen3:8b`. |

## Zasady nowych funkcji

- Autoryzację opieraj na sesji HttpOnly i identyfikatorze właściciela. Klient nie ustala właściciela ani ceny. SQLite sprawdza uprawnienia i dostępność w tej samej transakcji co zapis.
- Zlecenia demonstracyjne i zastępstwa zapisuje `local/hires.py`. Zamiennik jest propozycją z tej samej branży i miejscowości. Rzeczywiste terminy modeluje tabela `bookings`.
- NoterAI sprawdza identyfikatory, rzeczywistą dostępność i kolejność na podstawie tekstu wejściowego. Wyniki i koszyk używają trwałych identyfikatorów SQLite. Ceny pokazuj na podstawie danych rynku, a historię zamówień z jej własnych stawek z momentu zapisu.
- Zamówienia pozostają symulacją. Zgłoszenia nie generują sztucznej odpowiedzi zespołu. Pliki CV i obraz kamery nie trafiają do bazy. Testy ścieżek z zapisem uruchamiaj na kopii bazy lub w osobnym katalogu.
- Przy zmianie widoków zachowaj numerowane, niepowtarzalne sekcje oraz nawigację bez kamery. Testuj brak kamery, odmowę zgody i zatrzymanie strumienia po wyłączeniu.

## Zasady dopasowania

- Zachowaj mapowanie wyników do rzeczywistych, aktywnych rekordów. Jawne filtry kategorii, miejscowości i online obowiązują przed rankingiem. Rozróżniaj dostępność, odbiór od transportu oraz oddanie od pożyczenia.
- Pytania, historia, opisy i tagi są danymi wejściowymi. Zachowaj strukturalne wyjście modelu i weryfikację identyfikatora oraz cytatu w kodzie. Pole kontaktu zostaje poza kontekstem modelu. Przy braku wiarygodnego dopasowania zwróć pustą listę.
- `/api/chat` przyjmuje `{query, history?, city?, remote?, kind?, specialty?}` i zwraca `{matches: [{id, reason}], model, retrieval}`. `/api/enrich` przyjmuje formularz, zwraca `{tags, signals, model}` i nie modyfikuje katalogu. Zapis przebiega przez `POST /api/profiles` lub `PUT /api/profiles/{id}`.
- Tagi to do sześciu haseł po 32 znaki. Wskazówki to do sześciu faktów po 64 znaki. Wyszukiwanie uwzględnia obie listy. Model generuje propozycje, człowiek podejmuje decyzję o zapisie. Wskazówki mają wynikać z opisu, np. „odbiór na Morenie”, „wręczenie bez wysyłki”, „poziom A2”, „pilot w zestawie”. Nie wnioskuj o cechach osobistych. Zadbaj o prostą obsługę także przy niedostępności modelu.
- W przypadku nowej trwałej kolumny przygotuj migrację dla istniejących baz i zwiększ `user_version`. Uaktualnij walidację, typ formularza, dane dla wyszukiwania i dokumentację. Model pracujący w aplikacji ma generować dane, a zmiany schematu wykonuje kod migracji.
- Zachowaj lokalny charakter tej wersji, klucze wyłącznie po stronie API, aktualizacje SQLite parametryzowane i dane demo tylko do odczytu. Przed zmianą modelu sprawdź po polsku wyniki dla kilku typów ofert, przypadek bez dopasowania, doprecyzowanie, wydajność i sugestie tagów.

Kroki uruchomienia oraz schemat bazy znajdują się w [DOKUMENTACJA.md](DOKUMENTACJA.md).
