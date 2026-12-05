# Dokumentacja PromptAndGet

Aplikacja pomaga pożyczać rzeczy, oddawać je, wymieniać lub umawiać się na sąsiedzką pomoc. Działa na jednym komputerze. Demo zawiera 12 fikcyjnych profili z Gdańska, Krakowa i Warszawy, w tym kilka ofert online.

## Jak uruchomić ponownie na tym Macu

Otwórz Terminal. W każdej zakładce z poleceniami projektu przejdź do folderu aplikacji.

```sh
cd "/Users/dominikzuziak/Prompt Master/prompt_master/PromptAndGet"
```

1. **Ollama.** Otwórz aplikację Ollama. Jeżeli używasz tylko CLI, uruchom `ollama serve` w oddzielnej zakładce. Polecenie `ollama list` powinno pokazać `qwen3.5:9b` i `qwen3-embedding:0.6b`.
2. **Langflow.** W następnej zakładce uruchom poniższe polecenie, jeśli Langflow jeszcze nie działa. Zaloguj się istniejącym kontem. [Otwórz flow PromptAndGet](http://localhost:7860/flow/c425499a-7217-4e31-beb4-e97736f30a6d).

   ```sh
   .venv/bin/langflow run --env-file .env --host 127.0.0.1 --port 7860
   ```

3. **API i SQLite.** W następnej zakładce uruchom polecenie. Serwer odczyta klucz Langflow z `.env.local` i otworzy istniejącą bazę `data/promptandget.sqlite3`. Przy pierwszym uruchomieniu założy bazę i zapełni ją danymi demo.

   ```sh
   sh local/start.sh
   ```

4. **React.** W kolejnej zakładce uruchom Vite. [Otwórz aplikację](http://localhost:5173/).

   ```sh
   npm run dev
   ```

5. W sekcji **Czego potrzebujesz?** wybierz przykład z wiertarką. Na karcie wyniku powinna pojawić się **Ola Krawiec**. Do zatrzymania usług użyj `Ctrl+C` w ich zakładkach. Jeżeli port jest zajęty, sprawdź, czy dana usługa już działa, zamiast uruchamiać drugą instancję.

## Pierwsze uruchomienie na innym komputerze

Potrzebujesz Node.js zgodnego z wersją Vite w projekcie (na tym Macu sprawdzono Node 24), npm, Pythona 3.12 dla Langflow i Ollamy. Backend korzysta wyłącznie z biblioteki standardowej Pythona i SQLite z obsługą JSON.

1. W folderze aplikacji wykonaj `npm ci`. Po uruchomieniu Ollamy pobierz modele.

   ```sh
   ollama pull qwen3.5:9b
   ollama pull qwen3-embedding:0.6b
   ollama pull qwen3:8b # opcjonalny model zapasowy
   ```

2. Jeżeli nie masz Langflow, wykonaj poniższe polecenia. Utwórz plik `.env` z wartościami `LANGFLOW_AUTO_LOGIN=false`, `LANGFLOW_SUPERUSER=twoj_login` i `LANGFLOW_SUPERUSER_PASSWORD=twoje_lokalne_haslo`. Użyj własnego hasła. Następnie uruchom Langflow jak wyżej.

   ```sh
   python3.12 -m venv .venv
   .venv/bin/python -m pip install 'langflow==1.13.5'
   ```

3. Zaimportuj [PromptAndGet.json](langflow/PromptAndGet.json) na ekranie **Projects** w Langflow. W ustawieniach Langflow utwórz klucz API. Skopiuj `.env.example` do `.env.local`, uzupełnij `LANGFLOW_API_KEY` i ustaw `LANGFLOW_FLOW_ID` na identyfikator z końca URL zaimportowanego flow. Trzymaj klucz wyłącznie w lokalnej konfiguracji serwera. [Import flow w dokumentacji Langflow](https://docs.langflow.org/concepts-flows-import)
4. Uruchom API i React poleceniami z poprzedniej sekcji. Dla podglądu zbudowanej aplikacji użyj `npm run build` i `npm run preview`, a potem otwórz [localhost:4173](http://localhost:4173/). Podgląd także potrzebuje lokalnego API.
5. Przy przenoszeniu własnych ofert zatrzymaj API i zrób kopię bazy poleceniem `sqlite3 data/promptandget.sqlite3 ".backup promptandget-backup.sqlite3"`. Na drugim komputerze umieść kopię pod ścieżką `data/promptandget.sqlite3` przed pierwszym startem API.

## Przepływ danych

```mermaid
flowchart LR
    UI[React: czat i formularz] --> API[Python API]
    API <--> DB[(SQLite: profiles)]
    API --> LF[Langflow]
    LF --> C[Katalog: kandydaci]
    C --> API
    API --> E[Ollama: Qwen3 Embedding]
    C --> R[Ollama: Qwen3.5]
    R --> LF
```

Flow ma cztery węzły. **Chat Input → SQLite · katalog ofert → Ollama · dopasowanie i tagi → Chat Output**.

1. React wysyła pytanie, opcjonalne filtry i do trzech poprzednich wiadomości użytkownika. API wywołuje flow z kluczem przechowywanym po stronie serwera.
2. Węzeł katalogu pobiera przez lokalne API aktywne rekordy z SQLite i stosuje wybrane filtry. Qwen3 Embedding oblicza podobieństwo semantyczne tekstu. Zgodność słów lekko podnosi wynik. Do modelu trafia maksymalnie osiem kandydatur.
3. Qwen3.5 wybiera do trzech pasujących ofert albo zwraca pustą listę. Kod sprawdza identyfikatory oraz pochodzenie cytatu. Rezerwowy `qwen3:8b` uruchamia się, gdy Ollama zgłosi brak głównego modelu. Jeśli zawiedzie sam model embeddingowy, ranking wstępny użyje słów kluczowych, a końcową decyzję nadal podejmuje model językowy.
4. React łączy identyfikatory z katalogiem i pokazuje osoby, opcje kontaktu i warunki. Kontakt z osobą odbywa się przez jej publiczny e-mail. Wiadomości w czacie utrzymuje bieżąca karta przeglądarki. Flow ma wyłączone zapisywanie wiadomości w węzłach wejścia i wyjścia.
5. **Zaproponuj z AI** używa tego samego flow w trybie `enrich`. Na podstawie treści oferty model proponuje krótkie tagi i konkretne wskazówki. Możesz je przyjąć, poprawić lub wpisać własne. Tagi i wskazówki trafiają do SQLite przy zapisie i są uwzględniane w następnym wyszukiwaniu.

[Uruchamianie flow przez API Langflow](https://docs.langflow.org/api-flows-run) · [Qwen3.5 9B w katalogu Ollamy](https://ollama.com/library/qwen3.5:9b)

## Struktura SQLite

Plik danych to `data/promptandget.sqlite3`, a pełna definicja znajduje się w [local/schema.sql](local/schema.sql). Jeden rekord w tabeli `profiles` zawiera ofertę i nazwę osoby, która ją składa. Indeks `profiles_catalog` obejmuje aktywność, kategorię i miejscowość.

| Kolumny | Znaczenie |
|---|---|
| `id`, `name`, `title` | Identyfikator oferty, nazwa osoby, tytuł oferty |
| `kind`, `mode` | Rzecz, umiejętność lub czas oraz oddanie, pożyczenie, pomoc lub wymiana |
| `city`, `availability`, `remote` | Miejscowość, opis dostępności i możliwość spotkania online |
| `description`, `contact` | Opis oferty i opcjonalny publiczny e-mail. Osobne pole e-mail jest pomijane w danych dla modelu |
| `tags_json`, `signals_json` | Listy do sześciu tagów i sześciu wskazówek. Przykład to `["HDMI","monitor"]` i `["24 cale","przewód w zestawie"]` |
| `active`, `demo`, `updated_at` | Widoczność, oznaczenie danych demonstracyjnych i data modyfikacji w UTC |

W Terminalu możesz obejrzeć schemat i aktywne rekordy.

```sh
sqlite3 data/promptandget.sqlite3 '.schema profiles'
sqlite3 -header -column data/promptandget.sqlite3 \
  'SELECT name, title, city, mode, tags_json FROM profiles WHERE active=1;'
```

Jeśli nowy sygnał pasuje tylko do kilku ofert, wpisz go we wskazówkach, np. „możliwy transport” albo „dla początkujących”. Pole, które ma służyć jako wymagalny filtr dla większości profili, warto dodać jako typowaną kolumnę z migracją, walidacją i obsługą w formularzu.

## Weryfikacja i diagnoza

```sh
npm run build
npm run lint
python3 local/check.py
curl -fsS http://localhost:5173/api/health
```

Sprawdzone scenariusze obejmują pożyczenie wiertarki w Gdańsku, konwersacje A2 online, brak pasującej oferty oraz doprecyzowanie miejscowości. W Chrome sprawdzono zapis profilu z sugestiami AI, odczyt po odświeżeniu, znalezienie nowej oferty przez czat oraz wykluczenie jej po ukryciu. Widok zmieścił się przy szerokości 390 px i na ekranie desktopowym. W próbie na MacBooku Air odpowiedzi z Qwen3.5 9B zajęły około 3–10 sekund. Czas zależy od rozgrzania modeli i długości kontekstu.

- **Katalog się nie ładuje.** Sprawdź, czy działa `sh local/start.sh` na porcie 8787 i czy przeglądarka otwiera właściwy port Vite.
- **Katalog działa, czat zgłasza błąd AI.** Sprawdź `ollama list`, `curl -fsS http://localhost:7860/health` i wartość `configured` w `/api/health`. Jeśli klucz stracił ważność, utwórz nowy w Langflow, wpisz do `.env.local` i zrestartuj API.
- **Sprawdzenie flow bez Reacta.** W Langflow wybierz **Playground** i wpisz zwykłe pytanie po polsku. Wynik w tym widoku to JSON. Węzeł katalogu wymaga uruchomionego API z SQLite.
- **Edycja flow.** Możesz edytować graf w Langflow i ponownie go wyeksportować. Jeżeli zmieniasz kod w `langflow/retrieval.py` lub `langflow/ranker.py`, uruchom `.venv/bin/python langflow/publish.py` z poprawnym lokalnym kontem w `.env`. Skrypt odbudowuje eksport i aktualizuje flow o stałym ID w lokalnej instancji. Przy pierwszej publikacji możesz przekazać identyfikator innego flow jako argument, aby użyć tego samego projektu Langflow.

## Zakres lokalnego demo i rozwój

Wspólna lokalna baza zakłada jednego operatora komputera. Profile demo są fikcyjne. Oferty dodane na tym komputerze można z niego edytować. Przy wdrożeniu dla wielu osób potrzebne są konta, uprawnienia właściciela oferty, moderacja i uzgodniony sposób udostępniania kontaktu. Gotowym kierunkiem pilotażu są osiedla, biblioteki rzeczy i społeczności akademickie. Możliwy model sprzedaży to abonament dla organizacji za własny katalog i obsługę społeczności, z bezpłatnym dostępem dla mieszkańców.

## Zdjęcie strony głównej

Zdjęcie [podaj-dalej.jpg](public/podaj-dalej.jpg) wygenerowano wbudowanym ImageGen i zapisano jako lokalny JPEG.

> Editorial documentary photograph, landscape 3:2, for a Polish neighborhood sharing and repair project. Close candid crop of two adult neighbors' hands exchanging a small blue steel toolbox with hand tools over a honey-colored worn wooden bench, rolled up rust-orange work shirt on left and cream work shirt on right, soft daylight in a neighborhood workshop, authentic subtle film grain, gently muted cobalt and amber color palette, crisp details on tools and hands, no faces required, no text, no watermark, no frame. Composition keeps the hands and toolbox in the middle.
