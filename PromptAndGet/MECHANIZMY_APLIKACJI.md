# Mechanizmy PromptAndGet 2.0

PromptAndGet realizuje hasło **„Nie marnuj — podaj dalej”**. Jedna wyszukiwarka prowadzi do ofert rzeczy używanych, wypożyczeń, bezpłatnych przedmiotów, pomocy, zleceń i usług. Konta, wiadomości, rezerwacje, oceny, Używane, NoterAI i mechanizmy dostępności korzystają z dotychczasowego interfejsu.

## Architektura

~~~mermaid
flowchart LR
    R[React i Vite] --> A[Python HTTP API]
    A --> P[(PostgreSQL 17)]
    P --> D[Wspólna projekcja search_documents]
    D --> V[(pgvector)]
    D --> G[(PostGIS)]
    A -->|Wektor zapytania| O[Ollama i Qwen3 Embedding]
    D -->|Zadania z terminem ponowienia| W[Worker indeksujący]
    W --> O
    W --> V
    A -->|Złożone pytanie lub sugestie| L[Langflow]
    L --> Q[Ollama i Qwen3.5]
    S[(SQLite v7)] -->|Zweryfikowana kopia przed przełączeniem| P
~~~

Python zachowuje dotychczasowe endpointy i model sesji. PostgreSQL z trwałym wolumenem jest aktywnym źródłem prawdy na tym Macu. Historyczna baza SQLite pozostaje dostępna jako wariant awaryjny. Adapter zachowuje format dat UTC, dotychczasowe identyfikatory i kolejność opartą na jawnych identyfikatorach wierszy. Rola aplikacji nie ma uprawnień superużytkownika. Pula ma do ośmiu połączeń.

Audyt przed zmianą potwierdził, że każde dotychczasowe wyszukiwanie uruchamiało graf Langflow, a jego etap pobierania kandydatów wektoryzował katalog w jednym buforze RAM. Zmiana kolejności lub metadanych mogła unieważnić cały bufor. Ten sam katalog odczytywano też przy filtrowaniu w React. Na ścieżce NoterAI model otrzymywał wycinek inwentarza. W 2.0 synchronizację wyszukiwania przeniesiono do bazy i kolejki, a proste wyszukiwanie pomija Qwen3.5.

## Baza i migracja

~~~mermaid
erDiagram
    ACCOUNTS ||--o{ SESSIONS : uwierzytelnia
    ACCOUNTS ||--o{ PROFILES : publikuje
    ACCOUNTS ||--o| SEARCH_PREFERENCES : zapisuje
    ACCOUNTS ||--o{ BOOKMARKS : zapisuje
    ACCOUNTS ||--o{ MARKET_ORDERS : sklada
    ACCOUNTS ||--o{ NOTER_SEARCHES : zapisuje
    PROFILES ||--o{ MESSAGES : dotyczy
    PROFILES ||--o{ BOOKINGS : dotyczy
    PROFILES ||--o{ DEMO_HIRES : dotyczy
    BOOKINGS ||--o| REVIEWS : otrzymuje
    LOCALITIES o|--o{ SEARCH_DOCUMENTS : lokalizuje
    PROFILES ||--o| SEARCH_DOCUMENTS : indeksuje
    MARKET_ITEMS ||--o| SEARCH_DOCUMENTS : indeksuje
    SEARCH_DOCUMENTS }o--o{ SEARCH_EMBEDDINGS : laczy_hash_i_wersja
~~~

| Obszar | Schemat i zapis |
|---|---|
| Konta | Identyfikatory tekstowe, skróty haseł i sole typu BYTEA, skróty tokenów sesji, bez kopiowania jawnych haseł |
| Oferty i potrzeby | PROFILE przechowuje publikujące konto, typ, kierunek offer/request, sposób współpracy, miejscowość tekstową, aktywność, dostępność, liczbę sztuk, cenę i jej jednostkę |
| Używane | MARKET_ITEMS zachowuje dotychczasową cenę i dostępność, a MARKET_ORDERS zawiera zapis wartości w chwili zamówienia demonstracyjnego |
| Terminy i kontakty | MESSAGES, BOOKINGS, REVIEWS, DEMO_HIRES i BOOKMARKS utrzymują dotychczasowe powiązania i statusy |
| Indeks | SEARCH_DOCUMENTS ma przestrzeń identyfikatorów profile/market, FTS, tekst dla trigramów, flagi, cenę, lokalizację, skrót SHA-256 i czas ponowienia. DELETE, INSERT i UPDATE źródła synchronizują projekcję w transakcji |
| Wektory | SEARCH_EMBEDDINGS ma klucz złożony ze skrótu treści i wersji modelu. Kolumna vector(256) zachowuje jednolity wymiar |
| Kontekst | SEARCH_PREFERENCES to prywatny dokument JSONB związany z kontem, a NOTER_SEARCHES może zachować łączny budżet |
| Geografia | LOCALITIES przechowuje jeden punkt geography(Point,4326) na miejscowość i indeks GiST |

Ceny PLN zapisujemy w groszach. Cena za sztukę jest mnożona przez wymaganą ilość przy limicie łącznym. Stawka godzinowa lub dzienna wymaga zgodnej jednostki. Zero wynika z konkretnej ceny albo trybu oddawania. Nieznana cena nie spełnia obowiązkowego budżetu. Przy usługach z wieloma pozycjami cennika filtr ostrożnie sprawdza górną granicę znanych cen. Zmiana ceny lub dostępności aktualizuje filtry bez zmiany embeddingu, o ile nie zmieniła się jego treść.

### Wynik rzeczywistej migracji

| Tabela | SQLite przed | PostgreSQL po |
|---|---:|---:|
| accounts | 2 | 2 |
| sessions | 2 | 2 |
| profiles | 25 | 25 |
| market_items | 6 | 6 |
| noter_searches | 3 | 3 |
| archived_support_messages | 0 | 0 |
| archived_support_tickets | 0 | 0 |
| bookings | 0 | 0 |
| bookmarks | 0 | 0 |
| demo_hires | 0 | 0 |
| market_orders | 0 | 0 |
| messages | 0 | 0 |
| reviews | 0 | 0 |
| **Razem** | **38** | **38** |

Kopię wykonano przez SQLite Backup API ze spójnego obrazu, także przy WAL. Przed importem sprawdzono integralność, klucze obce i wersję schematu. Skrypt porównał liczbę i SHA-256 całej zawartości każdej z 13 tabel po zapisaniu jej w PostgreSQL. Porównanie objęło bajty hashy i soli, daty, historyczne rekordy i identyfikatory. Testowy import powtórzono na tym samym stanie bez duplikatów. Osobne konto utworzone przed kontrolną migracją zachowało token sesji i przyjęło dotychczasowe hasło po migracji. Haseł realnych użytkowników nie używano w testach.

Główna kopia przed przełączeniem znajduje się w data/promptandget-before-cutover.sqlite3, inwentaryzacja w data/promptandget-before-cutover.json, a raport z PostgreSQL w data/report-promptandget.json. Pierwsza kopia audytowa to data/promptandget-before-2.0.sqlite3. Pliki z lokalnymi danymi i konfiguracją są ignorowane przez Git. Migrator jest jednorazowym importem. Ponowienie porównuje istniejącą bazę z kopią i przerywa przy rozbieżności, ponieważ bieżące zapisy powinny pozostać w PostgreSQL.

## Wyszukiwarka i ranking

1. Python normalizuje Unicode i polskie znaki, rozpoznaje typ transakcji, branżę, miasta, podstawowe daty polskie, cenę, liczbę sztuk, online i identyfikatory techniczne. Dopasowanie modeli i jednostek ma własną walidację, więc oferta 20 V nie spełnia wymogu 18 V.
2. Jawne pola formularza mają pierwszeństwo, następnie wymagania pytania, a potem wartości profilu. Miasto, promień, cena, jednostka, dostępność, typ transakcji, kierunek ogłoszenia i własność ograniczają kandydatów. Termin umowny nie potwierdza konkretnej daty. Dla godziny potrzebna jest czytelna deklaracja przedziału. Potwierdzone rezerwacje blokują w odpowiednim czasie.
3. PostgreSQL tworzy kandydatów z FTS z wagą tytułu, pg_trgm z podobieństwem słowa i odległości kosinusowej. FTS używa konfiguracji simple, normalizacji unaccent, prefiksów i małego słownika synonimów. Nie używa pełnego polskiego lematyzatora. PostgreSQL ts_rank_cd jest rankingiem FTS i ma inną definicję niż BM25. Kontrola na 31 dokumentach i czterech znanych trafieniach dała Recall@10 1,0 dla obu wariantów. SQLite BM25 w pamięci uzyskał około 0,03 ms p95, a PostgreSQL FTS około 0,33 ms z osobnym połączeniem SQL. Wyniki dotyczą małego zbioru i różnią się kosztem komunikacji.
4. Weighted RRF daje sumę waga / (30 + pozycja). Wagi dla zwykłego pytania to 2 dla FTS, 1 dla trigramów i 2 dla semantyki. Dla dokładnego modelu stosowana jest waga 4 dla FTS i 1 dla trigramów oraz obowiązkowa zgodność specyfikacji. Wektory nie są wtedy generowane. Miękka preferencja Używanych lub wymiany działa dopiero po filtrach. Pole score to wynik algorytmu, bez interpretacji jako prawdopodobieństwo.
5. Odpowiedź zawiera zweryfikowane identyfikatory, cenę źródłową, rodzaj transakcji, przybliżony dystans i uzasadnienie algorytmiczne. Projekcja odzwierciedla transakcje źródłowe. Zmiana stanu zakupu lub rezerwacji ponownie sprawdza dane w bazie. Zapis terminu porównuje wyświetlony cennik z jego aktualną wersją.

Przykład **„Szukam w Gdańsku wiertarki do pożyczenia na weekend”** rozpoznaje Gdańsk, wypożyczenie i weekend. Wśród pasujących ofert zwraca Olę Krawiec. Pytanie **„Wiertarko-wkrętarka DeWalt 20 V 5 Ah”** stosuje kontrolę napięcia i pojemności. Samo **„RTX 4070 Ti”** bez odpowiedniej oferty zwraca pustą listę. Przy pytaniu o wymianę zwrot „w zamian” oddziela to, czego użytkownik szuka, od jego własnej umiejętności.

## Modele, indeks i Langflow

Qwen3 Embedding 0.6B zapisuje 256 znormalizowanych wymiarów, a wektory ofert przeżywają restart. Wersja indeksu zawiera identyfikator modelu, prefiks digestu, wersję tekstu i wymiar. Python odmawia użycia innego modelu pod tą samą etykietą. Zapytania korzystają z ograniczonego, procesowego cache. Worker bierze maksymalnie 24 dokumenty na raz, składa wektory partiami i rezerwuje zadania w PostgreSQL za pomocą SKIP LOCKED. W razie błędu obowiązuje kolejne okno ponowienia z coraz dłuższym opóźnieniem. Dokument jest wyszukiwalny tekstowo zaraz po zapisie. Wektory nieużywanych wersji treści są usuwane przy zmianie lub odbudowie, a odczyt nigdy nie miesza wersji.

Qwen3.5 9B działa lokalnie przez Ollamę. Backend decyduje, czy złożone pytanie wymaga Langflow. Stosuje głównie wynik do podpowiedzi semantycznej lub prośby o doprecyzowanie. Ceny, odległości i kolejność wylicza kod. Langflow waliduje strukturę JSON, typy i długości. Uzasadnienie generatywne jest opcjonalne i może przytoczyć wyłącznie fragment przekazanej, zweryfikowanej informacji.

| Graf | Wejście i wynik | Wywołanie |
|---|---|---|
| Query Intelligence | Pytanie, data, strefa, rozpoznane ograniczenia → typ intencji, cel, semantyczne pytanie, zasoby i doprecyzowanie | POST /api/chat dla złożonych pytań |
| Listing Intelligence | Dane formularza → tagi i wskazówki do zatwierdzenia | POST /api/enrich |
| Profile Intelligence | Podany przez użytkownika opis po redakcji → propozycje umiejętności, potrzeb, zasobów i czasu | POST /api/profile-suggestions |
| Explainable Recommendations | Pytanie i zweryfikowany materiał → cytat sprawdzony przez API | POST /api/explain |
| Solution Builder | Opis problemu → do trzech potrzeb, dla których backend wyszukuje indywidualne oferty | POST /api/solution |
| PromptAndGet · lokalne dopasowanie | Zapytanie → katalog → lokalny ranking lub wskazówki | Tryb awaryjny SQLite i dotychczasowy Playground |

Pięć nowych grafów łączy Chat Input, odpowiednio skonfigurowany komponent intelligence i Chat Output. Komponenty i pliki JSON są w katalogu langflow. Opublikowane grafy wywołano lokalnie i sprawdzono klucze w zwróconych odpowiedziach. Odpowiedzi grafów nie zapisują rozmów w pamięci Langflow. CV zachowuje dotychczasową ścieżkę analizy tekstu lub obrazu w lokalnej Ollamie. Wynik CV i sugestie z opisu wymagają decyzji użytkownika przed zapisem.

## Geolokalizacja i prywatny kontekst

W repozytorium nie znaleziono pliku ze współrzędnymi miejscowości. Wbudowane punkty przybliżone pokrywają Kraków, Gdańsk, Warszawę i Żywiec, czyli miejscowości obecne po migracji. Dzielnice Krakowa mają ten sam punkt miejski. Można je odróżnić tekstem, ale odległość do dzielnicy nie jest wyliczana osobno. ST_DWithin sprawdza promień w metrach, a ST_Distance wyznacza przybliżenie między środkami miejscowości. Oferta bez znanych współrzędnych nie spełnia obowiązkowego promienia. Odległość nie jest długością trasy.

Ustawienia konta przechowują miejscowość, domyślny budżet i promień oraz preferencję rzeczy używanych lub wymiany. Transport, własne umiejętności, zasoby, potrzeby i dostępność można zapisać osobno. Własne umiejętności i prywatne potrzeby nie trafiają do publicznego indeksu. Automatyczna analiza uzupełnia edytowalne pola po przyjęciu sugestii. Złożony mechanizm rekomendacji wymiany, Radar i oddzielne wektory profilu pozostały poza tą wersją.

## Konta testowe i powiadomienia z zapisanych list

Konta testowe są przypisane do istniejących ogłoszeń katalogowych. Każde konto ma własny adres logowania i losowe hasło. W panelu **Profil → Moje oferty** właściciel może dodać ofertę lub zlecenie, edytować dane i usunąć ogłoszenie z katalogu. Usunięcie zachowuje powiązania historycznych rozmów i terminów. Właściciel może wejść do rozmowy z ekranu terminu przez **Napisz do klienta**.

Na już działającej bazie wykonaj poniższą komendę z folderu `PromptAndGet`, a następnie uruchom ponownie API poleceniem `sh local/start.sh`.

```bash
.venv/bin/python local/postgres/upgrade_community.py --accounts
```

Powtórne uruchomienie zachowuje istniejące hasła i przypisania. Dane logowania znajdują się w prywatnym pliku `data/konta-testowe-promptandget.md`. Opcja pominięcia `--accounts` instaluje tabele i kolejkę powiadomień. Do wykonania aktualizacji na izolowanej bazie testowej służy `--database promptandget_test`.

Zalogowany użytkownik zapisuje plan w NoterAI poprzez **Sprawdź w NoterAI** lub **Zinterpretuj dłuższy opis z AI**. PostgreSQL rejestruje istotne zmiany w katalogu w `noter_events`. Zadanie w tle dopasowuje zapisane pozycje do aktualnych ofert i zapisuje nowe wyniki oraz wpisy w `noter_notifications`. Dopasowanie w tle działa bez uruchamiania modelu generatywnego. Telefon i desktop pokazują wspólną listę powiadomień oraz ten sam stan odczytu. Powiadomienia są dostępne po powrocie do aplikacji.


## Marketplace, NoterAI i rezerwacje

Główna wyszukiwarka prowadzi bezpośrednio do istniejącej karty produktu albo oferty osoby. Używane nadal ma filtry, koszyk i zamówienia demo. NoterAI zachowuje kolejność pozycji i odróżnia przedmiot od dołączonego akcesorium. Domyślnie NoterAI rozpoznaje listy w Pythonie, bez uruchamiania modelu. Pozycje rozdziela według przecinków, nowych wierszy i prostych spójników, a ceny dziesiętne i opis zestawu zachowuje jako część pozycji. Dopasowanie wymaga zgodności głównego przedmiotu w tytule i sprawdza parametry techniczne oraz cenę w bieżącym katalogu. Opcja **Zinterpretuj opis z AI** przekazuje modelowi sam opis listy, a oferty zawsze wybiera kod na podstawie aktualnych danych. Wykorzystuje wspólny indeks, aby pokazać także oferty społeczności. Z opcjonalnym łącznym budżetem maksymalizuje liczbę różnych kupowanych przedmiotów i minimalizuje łączną cenę towaru. Unika użycia jednej sztuki w dwóch pozycjach. Koszt wysyłki oblicza osobno koszyk. Algorytm ogranicza liczbę stanów do 2048 na krok, co przy większych katalogach może obciąć niektóre kombinacje. Solution Builder rozpisuje etapy z osobnymi propozycjami i nie deklaruje, że suma wariantów spełnia łączny budżet.

Rezerwacje i opinie mają dotychczasowe role i statusy. Transakcyjna blokada zapisów i ponowna kontrola stanu chronią potwierdzone godziny przed podwójną rezerwacją oraz rynek przed podwójnym zamówieniem tej samej rzeczy. Sugestie dotyczące terminów nadal opisują zadeklarowaną dostępność, a potwierdzenie należy do drugiej strony.

## API

JSON i sesja HttpOnly działają przez ten sam origin Vite. Przykład bez konta.

~~~sh
curl -fsS http://localhost:5173/api/chat \
  -H 'Content-Type: application/json' \
  --data '{"query":"Szukam w Gdańsku wiertarki do pożyczenia","max_km":9}'
~~~

| Metoda i ścieżka | Autoryzacja | Dane i wynik |
|---|---|---|
| GET /api/health | Gość | Stan katalogu i aktywny backend wyszukiwania |
| GET /api/profiles, /api/market, /api/reviews/{id} | Gość | Oferty aktywne, zapasy lub opinie. Właściciel widzi swoje ukryte oferty |
| POST /api/chat | Gość | query i opcjonalne kind, city, specialty, remote, mode, direction, max_price w groszach i max_km. Wynik to requirements, matches, retrieval i model |
| POST /api/context | Gość | Kandydaci dla wcześniejszego grafu, ograniczeni do publicznej części katalogu |
| POST /api/enrich | Gość | Dane formularza, wynik tags i signals |
| GET, PUT /api/search-preferences | Konto | Prywatne dane edytowanego konta, a ceny w groszach |
| POST /api/profile-suggestions, /api/cv | Konto | Opis lub plik kodowany Base64, wynik do akceptacji |
| POST /api/explain | Gość | query, id, source i filtry. Cytat lub uzasadnienie algorytmiczne |
| POST /api/solution | Gość | query i filtry. Kroki i linki do realnych ofert |
| GET, POST /api/noter-ai | Konto do historii, gość do analizy | query, opcjonalny total_budget w groszach i assisted dla analizy opisu modelem. Pozycje, alternatywy, zestaw budżetowy |
| POST /api/auth/register, /api/auth/login, /api/auth/logout, /api/auth/delete | Zależnie od akcji | Konto i sesja. Usunięcie wymaga hasła |
| GET /api/session, /api/workspace | Gość lub konto | Gość otrzymuje pustą przestrzeń. Konto widzi własne operacje i rozmowy |
| POST /api/profiles, PUT /api/profiles/{id} | Konto, edycja właściciela | Formularz oferty. Zapis aktualizuje projekcję wyszukiwawczą |
| POST lub PUT /api/bookmarks, /api/messages, /api/bookings, /api/reviews, /api/hires | Konto i rola operacji | Zapis, wiadomość, termin, opinia, zlecenie demo |
| POST /api/orders | Konto | Identyfikatory towarów i sposób dostawy. Ceny i dostępność autoryzuje serwer |

Nieprawidłowy JSON, pola i ceny zwracają 400, wygasła sesja 401, obcy zasób 403 lub 404, konflikt stanu 409, limit logowań 429, a niedostępna zależność 503. Pusty wynik wyszukiwania jest udanym zapytaniem.

## Bezpieczeństwo

Przegląd objął trasowanie HTTP, autoryzację, sesje, SQLite i PostgreSQL, źródła React, limity wejścia, pliki CV i lokalne integracje. Filtry SQL przekazują wartości osobno. React renderuje opisy jako tekst. Ceny rezerwacji i zakupów pochodzą z bazy. Id konta serwer bierze z sesji i sprawdza właściciela. Edycja starszej oferty bez przypisanego konta została zamknięta do czasu potwierdzonego przypisania właściciela. Jeden taki rekord zachowano w katalogu.

Sesje przechowują hashe tokenów, a hasła są solone. Logowanie ma lokalny limit liczby prób. Klucze Langflow i PostgreSQL są poza repozytorium, a model nie otrzymuje dostępu do SQL. Opisy, CV oraz odpowiedzi LLM są danymi wejściowymi. Wyszukiwarka nie przekazuje zamkniętych ofert, adresów wizyt, wiadomości ani haseł. Indeks redaguje podstawowe wzorce danych kontaktowych z tekstu ofert. Produkcyjne wdrożenie wymaga HTTPS i ciasteczek Secure, kontroli dostępu do sieci oraz współdzielonego limitowania w środowisku wieloprocesowym.

## Uruchomienie, indeksowanie i przywracanie danych

Na tym Macu migrację już przeprowadzono. Przy codziennym uruchamianiu otwórz Docker Desktop, Ollamę i uruchom polecenia w osobnych terminalach z katalogu aplikacji.

~~~sh
docker compose --env-file postgres.local up -d --wait
sh local/start.sh
npm run dev
~~~

Langflow uruchom poleceniem z wcześniejszej instrukcji. Sprawdź endpoint /api/health i w przeglądarce wyszukaj wiertarkę w Gdańsku. [Uruchomienie Ollamy i Langflow](DOKUMENTACJA.md)

Na innym Macu zainstaluj zależności React i Pythona, uruchom Docker Desktop, utwórz prywatny plik postgres.local z kluczem PAG_POSTGRES_PASSWORD, zachowaj prywatny .env.local z konfiguracją Langflow i wykonaj poniższe kroki. Jeżeli nie masz pliku SQLite, wcześniejsza instrukcja opisuje jego inicjalizację z danymi demo.

~~~sh
npm ci
.venv/bin/python -m pip install -r local/requirements-postgres.txt
docker compose --env-file postgres.local up -d --build --wait
# Zatrzymaj API SQLite przed wykonaniem kopii przełączeniowej.
.venv/bin/python local/postgres/snapshot.py data/promptandget.sqlite3 data/promptandget-cutover.sqlite3
.venv/bin/python local/postgres/setup.py data/promptandget-cutover.sqlite3 --activate
.venv/bin/python langflow/publish.py --intelligence-only
sh local/start.sh
~~~

Uruchom Vite w osobnej zakładce. Do importu ręcznego użyj pięciu plików JSON i odpowiadających im nazw endpointów pag-query, pag-listing, pag-profile, pag-explain i pag-solution. Konfiguracja wskazuje na dostępną lokalną Ollamę. Przy zmianie szkicu indeksu uruchom local/postgres/index.py jako administrator bazy. Opcja --rebuild tworzy projekcję ponownie oraz zachowuje zgodne wektory. Pusta projekcja jest odtwarzana ze źródłowych ofert. Worker sam uzupełnia brakujące wektory po starcie API.

Do testu w zaufanej sieci uruchom Vite z opcją --host i dodaj dokładny adres Vite do PROMPTANDGET_ORIGINS. Python, PostgreSQL, Langflow i Ollama mogą pozostać przypięte do loopback. Na tym etapie ruch między przeglądarką i Vite jest zwykłym HTTP, więc z danymi kont korzystaj lokalnie lub przez zaufane HTTPS.

Po przełączeniu wykonuj kopię PostgreSQL za pomocą pg_dump do prywatnego pliku i sprawdzaj przywracanie w osobnej bazie. Aktualna kopia data/promptandget-after-cutover.dump została przywrócona do osobnej bazy kontrolnej. Przywrócony zapis zawierał 25 profili, 2 konta i 31 wektorów. W sytuacji awaryjnej zatrzymaj API, zachowaj dump aktualnego PostgreSQL i uruchom kopię SQLite poleceniem PROMPTANDGET_POSTGRES_URL= sh local/start.sh. SQLite jest punktem z chwili przełączenia. Późniejsze operacje są nadal w zachowanym PostgreSQL i jego kopii. Procedura nie zapisuje ich automatycznie do SQLite. Po naprawie uruchom z powrotem zwykłe sh local/start.sh. Nie usuwaj wolumenu poleceniem compose down -v przy procedurze przywracania.

## Wydajność i testy

Mac17,3, Apple M5, 32 GB RAM. Ollama raportowała oba modele w 100% na GPU, z rozmiarami 2,2 GB i 6,2 GB. Pomiar sprzed migracji obejmował trzy pytania przez Vite i dotychczasowy graf. Czasy odpowiedzi to 4,37 s, 8,73 s i 3,97 s. To trzy obserwacje, więc nie wyznaczają wiarygodnego p95.

Nowy backend w sześciu kontrolnych pytaniach na danych aplikacji uzyskał oczekiwany pierwszy wynik albo oczekiwaną pustą listę. W 48 ciepłych zapytaniach sekwencyjnych p50 wyniosło 4,30 ms, p95 6,98 ms, p99 7,48 ms i 231 żądań/s. Przy czterech klientach p95 wyniosło 10,01 ms, a p99 11,87 ms. Pierwsze przejścia po zmianie zestawu pytań zajęły około 5–134 ms. Wynik dotyczy 31 dokumentów, sześciu kontrolnych pytań, aktywnego cache i szybkiej ścieżki bez generatywnego grafu. Wynik MRR 1,0 w tej próbce nie jest oceną wszystkich polskich zapytań.

| Silnik, 100 000 wektorów | p95 | Recall@10 | Budowa |
|---|---:|---:|---:|
| NumPy Exact | 2,26 ms | 1,0000 | pamięć procesu |
| pgvector Exact | 29,93 ms | 1,0000 | 8,19 s z ładowaniem |
| pgvector HNSW | 2,96 ms | 0,3633 | 44,38 s |
| pgvector Halfvec HNSW | 2,73 ms | 0,3133 | 27,67 s |
| Chroma EphemeralClient | 1,20 ms | 0,4633 | 24,08 s |
| Chroma PersistentClient | 2,12 ms | 0,3767 | 39,88 s |

Porównanie używa jednakowych losowych, powtarzalnych wektorów float32 w obu silnikach i 30 zapytań z szumem. HNSW przy filtrze wyrzucającym 95% danych osiągnął Recall@10 0,1500 dla vector i 0,1567 dla halfvec w tej konfiguracji. Na 1 000 i 10 000 także uruchomiono wszystkie warianty. Dokładne pgvector miało odpowiednio 0,51 ms i 2,64 ms p95. Dla geografii przy 100 000 punktów cKDTree miał 0,010 ms p95 w samym procesie, a PostGIS 1,878 ms z zapytaniem SQL i IPC. Oba warianty testowe używały porównywalnego modelu sferycznego. Aplikacja używa przestrzennego indeksu GiST i elipsoidy zamiast dodatkowej kopii współrzędnych w procesie. Wyniki nie uzasadniają utrzymywania ChromaDB w ścieżce produkcyjnej. Próby NumPy z 500 000 i 1 000 000 wektorów miały p95 10,78 i 20,70 ms oraz macierze około 512 MB i 1,02 GB. Dla tych dwóch wielkości zmierzono tylko NumPy, bez porównania innych silników pod tym obciążeniem.

W rzeczywistym katalogu porównano 256, 512 i 1024 wymiary na czterech przykładach z oczekiwaną ofertą. Każdy wariant umieścił trafienie na pierwszym miejscu. Przy 31 dokumentach macierz float32 obejmowała 31 744, 63 488 i 126 976 bajtów. Wybór 256 opiera się na tej próbce i mniejszym rozmiarze danych. Nie jest uniwersalną oceną jakości embeddingów.

Benchmarki można powtórzyć przez local/postgres/benchmark.py i local/postgres/benchmark_api.py. Do porównania silników zainstaluj NumPy, SciPy i chromadb w oddzielnym środowisku. Ustaw PROMPTANDGET_POSTGRES_URL na izolowaną bazę testową z rozszerzeniami, polecenie z opcją --chroma wykonaj osobno dla 1000, 10000 i 100000 wierszy. Dane syntetyczne trafiają do tabel tymczasowych i katalogów tymczasowych Chroma. Dla większych prób opcja --numpy-only ogranicza test do macierzy NumPy. Surowe wyniki z tej sesji są w plikach data/benchmark-*.json.

Dla NoterAI zmierzono bezpośrednio endpoint przez Vite na bieżącym katalogu. Dwie zwykłe listy wcześniej trwały 12,27 s i 12,77 s. Po zmianie 24 powtórzenia tych list miały p50 8,24 ms i p95 45,91 ms. Osobna interpretacja opisowej potrzeby przez lokalny model zajęła 3,30 s i zwróciła lampę biurkową. W Chrome sprawdzono szybkie wyniki i łączny budżet przy szerokości 360 px.

Testy objęły porównanie kopii, konto i sesję sprzed migracji, uprawnienia roli aplikacji, konta w SQLite i PostgreSQL, cudzą edycję, budżet, cenę dla dwóch sztuk, ścisły model, promień, dezaktywację, zlecenia, wiadomości, rezerwacje i aktualność ceny. W Chrome sprawdzono tworzenie profilu z cennikiem, ustawienia, wyszukiwanie, nawigację, lupę i układy mobilne. Fizyczna kalibracja gestów głowy wymaga uczestnika. Automatyczne sprawdzenie kamery używa nagrania. Na izolowanej instancji bez Ollamy i Langflow proste wyszukiwanie zwróciło trafny wynik tekstowy, a w poprzedniej wersji NoterAI zwrócił błąd 503. Po zmianie NoterAI także działa tekstowo, a opcjonalna interpretacja w razie awarii pokazuje wynik lokalny. Przez adres interfejsu LAN tego Maca sprawdzono stronę i proxy do API. Test fizycznie z innego urządzenia nie był wykonywany. Wstępne testy ujawniły błędny typ PostgreSQL przy zapisie flag oraz błędną etykietę oferty referencyjnej w benchmarku. Poprawiono typ i oczekiwane dane, a po poprawkach testy powtórzono.

### Zakres skalowania

PostgreSQL utrzymuje trwały indeks i transakcyjną synchronizację. API profili nadal pobiera katalog na potrzeby obecnego interfejsu, a semantyka używa dokładnego sortowania po filtracji. Przy dużych zbiorach potrzebne są stronicowanie profili, szerszy zestaw oznaczonych zapytań, pomiary na rzeczywistych wektorach i strojenie HNSW pod selektywne filtry. Benchmarki z prób syntetycznych nie potwierdzają obsługi produkcyjnego miliona ofert. Nie wdrożono Radar AI, wieloosobowego grafu wymian, importu pełnego rejestru miejscowości ani gwarantowanego terminarza na podstawie opisów swobodnych.

## Źródła techniczne

- [PostgreSQL i tworzenie tabel](https://www.postgresql.org/docs/17/sql-createtable.html), [pgvector](https://github.com/pgvector/pgvector), [PostGIS ST_DWithin](https://postgis.net/docs/ST_DWithin.html)
- [SQLite FTS5 i BM25](https://www.sqlite.org/fts5.html), [Chroma Clients](https://docs.trychroma.com/docs/run-chroma/clients)
- [Ollama Embed](https://docs.ollama.com/api/embed), [Qwen3 Embedding 0.6B](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B), [Langflow](https://docs.langflow.org/)

## Zestaw plików wdrożenia

| Obszar | Nowe pliki | Zmienione pliki |
|---|---|---|
| PostgreSQL i migracja | compose.yaml, local/requirements-postgres.txt, local/postgres_store.py, local/postgres/Dockerfile, local/postgres/schema.sql, local/postgres/search.sql, local/postgres/migrate.py, local/postgres/setup.py, local/postgres/snapshot.py, local/postgres/index.py | local/start.sh, .env.example |
| Backend i wyszukiwanie | local/search.py | local/server.py, local/catalog.py, local/community.py, local/hires.py, local/noter.py |
| Langflow | langflow/intelligence.py, pięć eksportów grafów QueryIntelligence, ListingIntelligence, ProfileIntelligence, ExplainableRecommendations i SolutionBuilder | langflow/publish.py |
| React | src/SearchPreferences.tsx | src/App.tsx, src/App.css, src/AccountPages.tsx, src/BrowsePages.tsx, src/HireButton.tsx, src/NoterPage.tsx, src/ProfileEditor.tsx, src/UtilityPages.tsx, src/catalog.ts, src/market.ts, vite.config.ts |
| Testy i pomiary | local/check_search.py, local/postgres/benchmark.py, local/postgres/benchmark_api.py, local/postgres/benchmark_lexical.py | local/check.py, local/check_hires.py |
| Dokumentacja | MECHANIZMY_APLIKACJI.md | README.md aplikacji i repozytorium, DOKUMENTACJA.md, LLM_CONTEXT.md |

Pełne porównanie silników przy 500 000 i 1 000 000 dokumentów, alternatywy BallTree i IVFFlat, profilowe embeddingi, semantyczne uczenie preferencji oraz generatywna optymalizacja wymian nie zostały uruchomione. Kolejny etap to zestaw wieloklasowych ocen trafności, rzeczywiste wektory w benchmarku i próba indeksu przybliżonego z dostrojonymi parametrami oraz powtarzalnym filtrem selektywnym.
