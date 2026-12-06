# PromptAndGet

**Nie marnuj. Podaj dalej.** Lokalna aplikacja, która łączy osoby szukające pomocy z osobami oferującymi rzeczy, umiejętności lub czas. Katalog i dopasowanie AI są dostępne dla gości. Konto umożliwia publikowanie ofert, zapisywanie profili, rozmowy i umawianie terminów. Aplikacja zawiera też rynek rzeczy używanych w trybie demo, NoterAI do sprawdzania list zakupów oraz dwupoziomowe skróty klawiaturowe, lupę, wysoki kontrast i sterowanie głową przez MediaPipe. Zlecenia i propozycje zastępstwa mają widok **Profil → Zatrudnieni**.

- [PromptAndGet 2.0, architektura, PostgreSQL, pomiary i uruchomienie](MECHANIZMY_APLIKACJI.md)
- [Instrukcja usług lokalnych i schemat wcześniejszej wersji SQLite](DOKUMENTACJA.md)
- [Kontekst dla modeli LLM rozwijających projekt](LLM_CONTEXT.md)
- [Plik flow do importu w Langflow](langflow/PromptAndGet.json)

[Wejście mobilne z robotem](http://localhost:5173/mobile) prowadzi do logowania, rejestracji lub przeglądania ofert jako gość. Wyszukiwarka korzysta z tego samego katalogu i API co desktop. Robot pokazuje propozycje po jednej. Możesz przewijać je gestem albo strzałkami. Katalog, Używane, koszyk, NoterAI, rozmowy, rezerwacje i profil są dostępne pod adresami /mobile/…. CV trafia do edytora jako szkic do zatwierdzenia.

Na tym komputerze działający flow jest dostępny pod adresem [PromptAndGet · lokalne dopasowanie](http://localhost:7860/flow/c425499a-7217-4e31-beb4-e97736f30a6d), a aplikacja pod adresem [localhost:5173](http://localhost:5173/).
