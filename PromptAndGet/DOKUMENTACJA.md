# Dokumentacja PromptAndGet

Aktywna architektura 2.0, procedura migracji do PostgreSQL i aktualne benchmarki są opisane w [MECHANIZMY_APLIKACJI.md](MECHANIZMY_APLIKACJI.md). Poniższe sekcje szczegółowo opisują wcześniejszy schemat SQLite i usługi używane także przez wersję 2.0.

Aplikacja pomaga pożyczać rzeczy, oddawać je, wymieniać lub umawiać się na sąsiedzką pomoc. Działa na jednym komputerze. Demo zawiera 24 fikcyjne profile, w tym 12 ofert z sześciu branż remontowych w Krakowie.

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

5. Wejdź w **Szukaj z AI** i wybierz przykład z wiertarką. Na karcie wyniku powinna pojawić się **Ola Krawiec**. Do zatrzymania usług użyj `Ctrl+C` w ich zakładkach. Jeżeli port jest zajęty, sprawdź, czy dana usługa już działa, zamiast uruchamiać drugą instancję.

## Pierwsze uruchomienie na innym komputerze

Potrzebujesz Node.js zgodnego z wersją Vite w projekcie (na tym Macu sprawdzono Node 24), npm, Pythona 3.12 dla Langflow i Ollamy. Backend korzysta z biblioteki standardowej Pythona i SQLite z obsługą JSON. Import CV w PDF wymaga pakietu `pypdf`, a zdjęcia i skany wymagają `Pillow`. Obsługa skanów PDF wymaga dodatkowo polecenia `pdftoppm` z pakietu Poppler w `PATH` lokalnego API.

1. W folderze aplikacji wykonaj `npm ci`. Po uruchomieniu Ollamy pobierz modele.

   ```sh
   ollama pull qwen3.5:9b
   ollama pull qwen3-embedding:0.6b
   ollama pull qwen3:8b # opcjonalny model zapasowy
   ```

2. Jeżeli nie masz Langflow, wykonaj poniższe polecenia. Utwórz plik `.env` z wartościami `LANGFLOW_AUTO_LOGIN=false`, `LANGFLOW_SUPERUSER=twoj_login` i `LANGFLOW_SUPERUSER_PASSWORD=twoje_lokalne_haslo`. Użyj własnego hasła. Następnie uruchom Langflow jak wyżej.

   ```sh
   python3.12 -m venv .venv
   .venv/bin/python -m pip install 'langflow==1.13.5' pypdf Pillow
   ```

3. Zaimportuj [PromptAndGet.json](langflow/PromptAndGet.json) na ekranie **Projects** w Langflow. W ustawieniach Langflow utwórz klucz API. Skopiuj `.env.example` do `.env.local`, uzupełnij `LANGFLOW_API_KEY` i ustaw `LANGFLOW_FLOW_ID` na identyfikator z końca URL zaimportowanego flow. Trzymaj klucz wyłącznie w lokalnej konfiguracji serwera. [Import flow w dokumentacji Langflow](https://docs.langflow.org/concepts-flows-import)
4. Uruchom API i React poleceniami z poprzedniej sekcji. Dla podglądu zbudowanej aplikacji użyj `npm run build` i `npm run preview`, a potem otwórz [localhost:4173](http://localhost:4173/). Podgląd także potrzebuje lokalnego API.
5. Przy przenoszeniu własnych ofert zatrzymaj API i zrób kopię bazy poleceniem `sqlite3 data/promptandget.sqlite3 ".backup promptandget-backup.sqlite3"`. Na drugim komputerze umieść kopię pod ścieżką `data/promptandget.sqlite3` przed pierwszym startem API.

## Przepływ danych

```mermaid
flowchart LR
    UI[React: czat i formularz] --> API[Python API]
    API <--> DB[(SQLite)]
    API --> LF[Langflow]
    LF --> C[Katalog: kandydaci]
    C --> API
    API --> E[Ollama: Qwen3 Embedding]
    C --> R[Ollama: Qwen3.5]
    R --> LF
```

Flow ma cztery węzły. **Chat Input → SQLite · katalog ofert → Ollama · dopasowanie i tagi → Chat Output**.

1. React wysyła pytanie, opcjonalne filtry kategorii, branży, miejscowości i pracy online. Każde wyszukiwanie w interfejsie jest niezależne. API wywołuje flow z kluczem przechowywanym po stronie serwera.
2. Węzeł katalogu pobiera przez lokalne API aktywne rekordy z SQLite i stosuje wybrane filtry. Qwen3 Embedding oblicza podobieństwo semantyczne tekstu. Zgodność słów lekko podnosi wynik. Do modelu trafia maksymalnie osiem kandydatur.
3. Qwen3.5 wybiera do trzech pasujących ofert w zwykłym wyszukiwaniu albo zwraca pustą listę. Przy szerokim projekcie remontowym może pokazać do 16 ofert, z uzupełnieniem na podstawie branż, miejscowości i dostępnych wpisów w katalogu. Kod sprawdza identyfikatory oraz pochodzenie cytatu. Rezerwowy `qwen3:8b` uruchamia się, gdy Ollama zgłosi brak głównego modelu. Jeśli zawiedzie sam model embeddingowy, ranking wstępny użyje słów kluczowych, a końcową decyzję nadal podejmuje model językowy.
4. React łączy identyfikatory z katalogiem i pokazuje osoby, opcje kontaktu i warunki. Oferty przypisane do konta obsługują trwałe rozmowy i propozycje terminów w aplikacji. Starsze oferty mogą nadal korzystać z publicznego e-maila. Wiadomości w czacie utrzymuje bieżąca karta przeglądarki. Flow ma wyłączone zapisywanie wiadomości w węzłach wejścia i wyjścia.
5. **Zaproponuj z AI** używa tego samego flow w trybie `enrich`. Na podstawie treści oferty model proponuje krótkie tagi i konkretne wskazówki. Możesz je przyjąć, poprawić lub wpisać własne. Tagi i wskazówki trafiają do SQLite przy zapisie i są uwzględniane w następnym wyszukiwaniu.

[Uruchamianie flow przez API Langflow](https://docs.langflow.org/api-flows-run) · [Qwen3.5 9B w katalogu Ollamy](https://ollama.com/library/qwen3.5:9b)

## Struktura SQLite

Plik danych to `data/promptandget.sqlite3`. Definicje zawierają [schema.sql](local/schema.sql), [migration_002.sql](local/migration_002.sql), [migration_003.sql](local/migration_003.sql), [migration_004.sql](local/migration_004.sql), [migration_005.sql](local/migration_005.sql), [migration_006.sql](local/migration_006.sql) i [migration_007.sql](local/migration_007.sql). Lokalny serwer przy uruchomieniu doprowadza bazę do wersji 7 z zachowaniem istniejących profili, kont, zamówień i dostępności przedmiotów. Migracja odświeża tytuły, ceny i szczegóły sześciu demonstracyjnych przedmiotów oraz dodaje aliasy adresów z eksportu. Najnowsze migracje zapisują cennik, adres i wybraną usługę wizyty oraz dane terminów demonstracyjnych z eksportu. Jeden rekord w tabeli `profiles` zawiera ofertę i nazwę osoby, która ją składa. Indeks `profiles_catalog` obejmuje aktywność, kategorię i miejscowość.

| Kolumny | Znaczenie |
|---|---|
| `id`, `name`, `title` | Identyfikator oferty, nazwa osoby, tytuł oferty |
| `kind`, `mode`, `specialty` | Rzecz, umiejętność lub czas, sposób dzielenia oraz opcjonalna branża usługowa |
| `city`, `availability`, `remote` | Miejscowość, opis dostępności i możliwość spotkania online |
| `description`, `contact` | Opis oferty i opcjonalny publiczny e-mail. Osobne pole e-mail jest pomijane w danych dla modelu |
| `tags_json`, `signals_json` | Listy do sześciu tagów i sześciu wskazówek. Przykład to `["HDMI","monitor"]` i `["24 cale","przewód w zestawie"]` |
| `services_json`, `experience_years`, `demo_meta_json` | Cennik w groszach, opcjonalne lata doświadczenia i oznaczone dane demonstracyjne |
| `active`, `demo`, `updated_at` | Widoczność, oznaczenie danych demonstracyjnych i data modyfikacji w UTC |
| `owner_id` | Konto właściciela nowej oferty. Starsze profile zachowują dotychczasowe zasady edycji lokalnej |

| Dodatkowe tabele | Zapis |
|---|---|
| `accounts`, `sessions` | Konta lokalne, solone skróty haseł i skróty tokenów sesji |
| `bookmarks`, `messages` | Zapisane oferty i prywatne rozmowy uczestników |
| `bookings`, `reviews` | Propozycje i statusy terminów oraz po jednej opinii po zakończonym spotkaniu |
| `archived_support_tickets`, `archived_support_messages` | Dane historyczne zachowane w bazie bez dostępu w aplikacji |
| `market_items`, `market_orders` | Sześć przedmiotów z eksportu, stan dostępności i zapis cen w chwili zamówienia demo |
| `demo_hires` | Zlecenia demonstracyjne, status, termin symulacji rezygnacji, zastępstwo i ocena |
| `noter_searches` | Ostatnie 12 raportów NoterAI dla zalogowanego konta, z rozbiciem listy i identyfikatorami dopasowanych przedmiotów |

W Terminalu możesz obejrzeć schemat i aktywne rekordy.

```sh
sqlite3 data/promptandget.sqlite3 '.tables'
sqlite3 data/promptandget.sqlite3 '.schema profiles'
sqlite3 -header -column data/promptandget.sqlite3 \
  'SELECT name, title, city, mode, tags_json FROM profiles WHERE active=1;'
```

Jeśli nowy sygnał pasuje tylko do kilku ofert, wpisz go we wskazówkach, np. „możliwy transport” albo „dla początkujących”. Pole, które ma służyć jako wymagalny filtr dla większości profili, warto dodać jako typowaną kolumnę z migracją, walidacją i obsługą w formularzu.

## Najnowsze mechaniki

- **Konta i oferty.** Zarejestruj lokalne konto e-mailem i hasłem. W **Moich ofertach** zobaczysz własne oferty i zapisane profile. Własną ofertę można ukryć bez usuwania z bazy.
- **Wiadomości i terminy.** Otwórz ofertę przypisaną do konta, a potem wybierz **Napisz** albo **Zaproponuj termin**. Oferujący akceptuje propozycję i oznacza spotkanie jako zakończone. Klient może wtedy dodać opinię. Ustawienia powiadomień sterują znacznikiem nowych wiadomości i zmian terminów w nawigacji.
- **Import CV.** Podczas tworzenia lub edycji oferty wybierz **Uzupełnij z CV** i plik PDF, DOCX, TXT, MD, PNG, JPG lub WebP do 10 MB. Skan PDF jest analizowany na podstawie pierwszych trzech stron. Lokalna Ollama przygotuje propozycję tytułu, opisu, miejscowości i tagów. Plik i treść CV nie są zapisywane. Do katalogu trafiają tylko pola zatwierdzone i zapisane w formularzu.
- **Rynek.** Zakładka **Używane** zawiera filtry, sortowanie, szczegóły, koszyk i historię zamówień demo.
- **Skróty i kamera.** W **Ustawieniach** możesz zmienić krój i rozmiar pisma, motyw oraz widoczność numerów. Naciśnij numer sekcji, a potem numer wybranej kontrolki. W polu tekstowym cyfry nadal służą do pisania, a Esc zwalnia pole. Klawisz 0 lub Esc poza polem zamyka widok sekcji. Wybierz **Kalibruj gesty**, zezwól na kamerę i ustaw pozycję neutralną oraz cztery kierunki. Lewo i prawo zmieniają zaznaczenie, dół otwiera lub wybiera, góra cofa. Klawisz C ustawia pozycję neutralną. Kamera jest wyłączona po odświeżeniu i musi być włączona przez użytkownika. Klatki pozostają w przeglądarce. Oświetlenie i tło wpływają na rozpoznawanie ruchu.

## Zatrudnieni, lupa i MediaPipe

- **Profil → Zatrudnieni.** Zawiera rzeczywiste propozycje terminów i zlecenia demo. Na ofercie demonstracyjnej wybierz **Zatrudnij · demo**, a następnie **Symuluj rezygnację za 3 sekundy**. Symulacja zapisuje się po stronie SQLite. Po rezygnacji aplikacja oznaczy powiadomienie i zaproponuje dostępne zastępstwo z tej samej branży i miejscowości, jeśli istnieje. Zastępstwo można zaakceptować, oznaczyć jako wykonane i ocenić. Rzeczywista rezerwacja nadal wymaga potwierdzenia oferującego.
- **Lupa.** Kliknij ikonę lupy w pasku lub użyj Alt + plus/minus. Lupa podąża za kursorem albo aktywną kontrolką. Pozwala wybrać skalę 1,5×–3× i duże okno. Esc ją zamyka, gdy skrót nie służy do opuszczenia pola lub widoku sekcji. W **Ustawieniach** znajdziesz tryb kontrastowy.
- **MediaPipe.** W **Ustawieniach** wybierz **Kalibruj gesty**. Przeglądarka pobiera model i WebAssembly z lokalnego serwera dopiero po włączeniu kamery. Punkty twarzy i nagranie pozostają w pamięci przeglądarki. Kalibracja starego śledzenia wymaga powtórzenia. [Dokumentacja Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker?tab=Web)

## NoterAI i rynek

Otwórz **NoterAI** i wpisz do 12 pozycji. Możesz oddzielić je przecinkami, średnikami lub nowymi wierszami. Pozycje są pokazywane w kolejności z listy wraz z dostępnością, zakresem cen i filtrami. Wyniki otwierają dokładnie wskazane przedmioty w zakładce **Używane**. Koszyk jest wspólny dla obu ekranów. Wpisz np. „torbę, krzesło, tablicę, wkrętarkę”, aby sprawdzić, czy brakujące pozycje zachowują swoją kolejność.

NoterAI wywołuje Qwen3.5 bezpośrednio w lokalnej Ollamie. API pobiera kandydatów z SQLite, kontroluje kolejność na podstawie fragmentów zapytania i sprawdza identyfikatory oraz aktualną dostępność. Ceny pochodzą z bazy. Konto zachowuje maksymalnie 12 ostatnich list, które można otworzyć ponownie w sekcji **Ostatnie listy**. Po ponownym otwarciu widok uwzględnia bieżące ceny i dostępność. Wyszukiwanie osób nadal przebiega przez Langflow. [Obsługa odpowiedzi JSON i obrazów w Ollamie](https://docs.ollama.com/capabilities/structured-outputs)

## Weryfikacja i diagnoza

```sh
npm run build
npm run lint
python3 local/check.py
python3 local/check_community.py
python3 local/check_noter.py
python3 local/check_hires.py
curl -fsS http://localhost:5173/api/health
```

Sprawdzone scenariusze obejmują pożyczenie wiertarki w Gdańsku, konwersacje A2 online, brak pasującej oferty oraz doprecyzowanie miejscowości. W Chrome sprawdzono zapis profilu z sugestiami AI, odczyt po odświeżeniu, znalezienie nowej oferty przez czat oraz wykluczenie jej po ukryciu. Widok zmieścił się przy szerokości 390 px i na ekranie desktopowym. W próbie na MacBooku Air odpowiedzi z Qwen3.5 9B zajęły około 3–10 sekund. Czas zależy od rozgrzania modeli i długości kontekstu. W wersji 2 sprawdzono również pełny cykl wiadomości, terminu, opinii i zamówienia na kopii bazy. Sterowanie przetestowano na syntetycznym strumieniu kamery w Chrome.

- **Katalog się nie ładuje.** Sprawdź, czy działa `sh local/start.sh` na porcie 8787 i czy przeglądarka otwiera właściwy port Vite.
- **Katalog działa, czat zgłasza błąd AI.** Sprawdź `ollama list`, `curl -fsS http://localhost:7860/health` i wartość `configured` w `/api/health`. Jeśli klucz stracił ważność, utwórz nowy w Langflow, wpisz do `.env.local` i zrestartuj API.
- **Sprawdzenie flow bez Reacta.** W Langflow wybierz **Playground** i wpisz zwykłe pytanie po polsku. Wynik w tym widoku to JSON. Węzeł katalogu wymaga uruchomionego API z SQLite.
- **Edycja flow.** Możesz edytować graf w Langflow i ponownie go wyeksportować. Jeżeli zmieniasz kod w `langflow/retrieval.py` lub `langflow/ranker.py`, uruchom `.venv/bin/python langflow/publish.py` z poprawnym lokalnym kontem w `.env`. Skrypt odbudowuje eksport i aktualizuje flow o stałym ID w lokalnej instancji. Przy pierwszej publikacji możesz przekazać identyfikator innego flow jako argument, aby użyć tego samego projektu Langflow.

## Zakres lokalnego demo i rozwój

Aplikacja jest lokalna. Profile i przedmioty demo są fikcyjne. Logowanie działa przez lokalne konto z hasłem, bez weryfikacji adresu. Koszyk zapisuje zamówienia demonstracyjne bez płatności i wysyłki. Usunięcie konta wymaga bieżącego hasła. Sesje i prywatne dane konta są usuwane, a wpisy potrzebne do historii drugiej strony są anonimizowane. Przy wdrożeniu publicznym potrzebne byłyby m.in. weryfikacja adresów i integracja płatności. Gotowym kierunkiem pilotażu są osiedla, biblioteki rzeczy i społeczności akademickie. Możliwy model sprzedaży to abonament dla organizacji za własny katalog i obsługę społeczności, z bezpłatnym dostępem dla mieszkańców.

## Zdjęcie strony głównej

Zdjęcie [podaj-dalej.jpg](public/podaj-dalej.jpg) wygenerowano wbudowanym ImageGen i zapisano jako lokalny JPEG.

> Editorial documentary photograph, landscape 3:2, for a Polish neighborhood sharing and repair project. Close candid crop of two adult neighbors' hands exchanging a small blue steel toolbox with hand tools over a honey-colored worn wooden bench, rolled up rust-orange work shirt on left and cream work shirt on right, soft daylight in a neighborhood workshop, authentic subtle film grain, gently muted cobalt and amber color palette, crisp details on tools and hands, no faces required, no text, no watermark, no frame. Composition keeps the hands and toolbox in the middle.
