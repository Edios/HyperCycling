<div align="center">

# HyperCycling

**Trening na rowerze stacjonarnym w przeglądarce: z planem, komendami na ekranie i Twoją muzyką. Ty pedałujesz, resztę prowadzi aplikacja.**

[![CI](https://github.com/Edios/HyperCycling/actions/workflows/ci.yml/badge.svg)](https://github.com/Edios/HyperCycling/actions/workflows/ci.yml)
[![Pages](https://github.com/Edios/HyperCycling/actions/workflows/pages.yml/badge.svg)](https://github.com/Edios/HyperCycling/actions/workflows/pages.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)

### [Otwórz aplikację](https://hypercycling.app/) &nbsp;|&nbsp; [English](README.md) &nbsp;|&nbsp; [Instrukcja (EN)](docs/user-guide.md) &nbsp;|&nbsp; [O aplikacji i FAQ](https://hypercycling.app/o-aplikacji/)

<img src="docs/images/readme/pl/home.jpg" alt="Zakładka Start w HyperCycling: dzisiejsza jazda z planu, trzy sposoby jazdy i boczne menu zakładek" width="720">

</div>

HyperCycling to aplikacja webowa, która zamienia rower stacjonarny lub trenażer w prowadzony trening: pokazuje, co jechać, kiedy będzie zmiana i co wtedy zrobić, a w tle gra wybrana przez Ciebie muzyka. Bez konta, bez abonamentu, bez instalacji. Trenażer smart albo pas tętna na Bluetooth się przydadzą, ale nie są potrzebne.

Angielski README jest wersją główną; ta wersja jest jego skróconym tłumaczeniem. Dokumentacja w katalogu `docs/` jest po angielsku, podobnie kod, commity i pull requesty.

## Trzy sposoby jazdy

- **Plan.** Odpowiadasz na kilka pytań (długość, trudność, liczba sesji w tygodniu) i dostajesz plan, który rośnie razem z Tobą: krok po kroku do celu. Zakładka Plan pokazuje tydzień jak kalendarz, a Start dzisiejszą jazdę.
- **Treningi.** Wybierasz jeden z ponad stu gotowych treningów, filtrujesz lub szukasz i jedziesz od razu.
- **Experience.** Jazda w stylu zajęć: muzyka, rozdziały, wezwania ruchów i świat, który rozjaśnia się razem z wysiłkiem. W zestawie trzy jazdy Neon Grid (30 i 45 minut oraz lżejsza 45).

|                                                                                                           |                                                                                                  |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| ![Zakładka Plan](docs/images/readme/pl/plan.jpg)<br>Plan: tydzień, dzisiejsza jazda i jej szczegóły       | ![Biblioteka treningów](docs/images/readme/pl/freestyle.jpg)<br>Treningi: biblioteka z podglądem |
| ![Ekran jazdy](docs/images/readme/pl/training.jpg)<br>Jazda: trenażer w ERG, jedna osoba                  | ![Jazda Experience](docs/images/readme/pl/experience.jpg)<br>Experience: Neon Grid 45            |
| ![Jazda na telefonie](docs/images/readme/pl/training-phone.jpg)<br>Na telefonie: jedna osoba, duże liczby | ![Ekran Muzyka](docs/images/readme/pl/music.jpg)<br>Muzyka: Twój gust i Twoje piosenki           |

## Dla kogo

- **Domowi rowerzyści** z rowerem stacjonarnym albo trenażerem i telefonem, tabletem lub laptopem przed kierownicą, którzy chcą zacząć w minutę.
- **Instruktorzy** prowadzący żywą grupę, którzy potrzebują ekranu z blokami, komendami i muzyką zgodnymi z planem.
- **Małe salki i siłownie**, w których kilka osób dzieli jeden duży ekran (do 10 osób, każda z własnym celem).

## Funkcje

- **Pięć zakładek.** Start, Treningi, Experience, Plan i Ja (profil, ustawienia i pomoc). Na telefonie to pasek na dole, na komputerze menu z boku, w którym są też Muzyka i Edytor.
- **Wysiłek 1-10, nie waty.** Jedziesz według prostej skali; FTP wpisujesz tylko wtedy, gdy chcesz mieć waty docelowe. Waty pojawiają się tylko dla rowerów, które je mierzą.
- **Najpierw rower.** Przy pierwszym wejściu wybierasz pokrętło, rower z miernikiem mocy albo trenażer smart, a aplikacja pokazuje tylko to, co do niego pasuje. Na rowerze z pokrętłem duża komenda mówi, co zrobić z oporem: dodaj, odpuść albo utrzymaj.
- **Urządzenia Bluetooth (nieobowiązkowe).** Trenażery smart (FTMS) w trybie ERG, w którym aplikacja sama ustawia waty, i pasy tętna; w Chrome lub Edge na komputerze i w Chrome na Androidzie (na iPhonie w Bluefy). Minutowy test trenażera sprawdza połączenie.
- **Ekran jazdy.** Układy Klasyczny, Kokpit, Kolumna i Pasek na górze (jeden duży kafel dla całej sali na telewizorze); odliczanie, które można pominąć lub anulować, pierścień wysiłku, pierścień kadencji pulsujący z Twoim pedałowaniem, tętno, następna sekcja i wykres bloków. Telefon i trenażer smart to jazda solo; laptop albo telewizor pokażą grupę.
- **Komendy Coacha.** Komunikaty na ekranie przed każdą zmianą: dodaj opór, wstań, usiądź.
- **Muzyka.** Ekran Muzyka zapamiętuje Twój gust i Twoje piosenki (link do YouTube i tempo). **Dobierz muzykę** wybiera utwory do jazdy po tempie z katalogu 264 piosenek (same linki, bez dołączonego audio) i odtwarza je z YouTube. Mając Spotify Premium i własną aplikację deweloperską Spotify, możesz odtwarzać z niego utwory dopasowane lub przypięte przez Ciebie. Stuknięty w czasie jazdy tytuł utworu otwiera go na YouTube. Awaria muzyki nigdy nie zatrzymuje treningu. Patrz [Spotify setup](docs/spotify-setup.md).
- **Po jeździe.** Podsumowanie z mocą, kadencją i tętnem, plik FIT do Twoich aplikacji i serwisów treningowych i jazda w historii.
- **Edytor.** Układasz trening z bloków albo importujesz pliki `.zwo`, `.erg` i `.mrc` (patrz [Importing workouts](docs/importing-workouts.md)).
- **Strefy tętna.** Po wpisaniu tętna maksymalnego przy każdym wysiłku widzisz przedział uderzeń na minutę, a z pasem także swoją bieżącą strefę.
- **Instalacja i jazda offline.** Zainstalujesz ją z przeglądarki jak aplikację; raz wczytana działa bez internetu.
- **Tryb testowy.** Ustawienia → O aplikacji → Tryb testowy przełącza jedno urządzenie na osobny profil demo z symulowanym trenażerem i pasem tętna, zegarem jazdy 10 razy szybszym i listą scenariuszy (sala solo, grupa na telewizorze, trenażer, Experience, YouTube, muzyka): każdy sposób jazdy sprawdzony w godzinę, Twoje dane nietknięte.
- **Tryb Lite.** Prosty ekran z tym samym treningiem i muzyką, dla słabego urządzenia.
- **Dane lokalnie, bez backendu.** Wszystko zostaje w przeglądarce (IndexedDB) albo, w wersji lokalnej, w pliku na Twoim komputerze. Bez konta, bez analityki; w Ustawieniach, w sekcji Dane, wyeksportujesz albo wyczyścisz wszystko. Patrz [Privacy](docs/privacy.md).
- **PL i EN.** Interfejs jest po polsku i po angielsku.

## Uruchomienie

- **W przeglądarce:** https://hypercycling.app/ (komputer, telewizor, tablet albo telefon).
- **Lokalnie**, Node 24 lub nowszy:

```powershell
npm ci
npm start
```

`npm start` buduje aplikację, gdy trzeba, i otwiera http://127.0.0.1:5175. Dla Spotify używaj `127.0.0.1`, dla YouTube `localhost` (YouTube nie osadza filmów na adresie IP); na hostowanej stronie działają oba. Szczegóły w [Spotify setup](docs/spotify-setup.md).

## Dla deweloperów

```powershell
npm ci
npm run dev          # API Fastify na 5175 + Vite na http://127.0.0.1:5173 z hot reload
npm run check        # typecheck + eslint + vitest z pokryciem
npx playwright install chromium   # tylko za pierwszym razem
npm run test:e2e     # Playwright; buduje oba warianty i uruchamia własne serwery
```

Inne skrypty: `npm run build:pages` (statyczna wersja z hypercycling.app), `npm run docs:screenshots` (odtwarza `docs/images/`), `npm run format:check`. Pełna lista w `package.json`.

## Struktura repozytorium

```
src/domain/    czysty TypeScript: schematy, skala wysiłku, silnik sesji, parsery
src/client/    interfejs React: ekrany, HUD, edytor, i18n, sceny three.js, muzyka, setup
src/content/   wbudowane treningi, plany i Experience (własna treść, JSON)
src/storage/   jeden kontrakt repozytoriów, trzy implementacje: http, IndexedDB, SQLite
src/server/    API Fastify i hosting statyczny (tylko wersja lokalna)
src/shared/    polityka Content Security Policy dla obu wersji
scripts/       lokalny launcher, zrzuty ekranu, zasoby marki, test muzyki
tests/e2e/     testy Playwright
docs/          instrukcja, prywatność, architektura, notatki konfiguracji, zrzuty
.github/       CI, wdrożenie na Pages, cotygodniowy test muzyki Experience
```

Więcej w [Architecture](docs/architecture.md).

## Jak współtworzyć

Zgłoszenia i pull requesty są mile widziane.

- Gałąź z aktualnego `main`; jeden pull request na funkcję lub poprawkę. Nigdy bezpośrednio do `main`.
- Commity, pull requesty, nazwy gałęzi, kod i dokumentacja po angielsku; komunikaty commitów w formacie conventional (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
- Przed pushem uruchom `npm run check` i `npm run test:e2e`. Zadanie `check` w CI musi być zielone przed scaleniem.
- Teksty interfejsu przechodzą przez słowniki `src/client/i18n/en.ts` i `pl.ts`, które muszą mieć te same klucze.

Pełna lista zasad w [CONTRIBUTING.md](CONTRIBUTING.md).

## Muzyka i licencja

- Kod jest na licencji [GNU AGPL-3.0](LICENSE) (`AGPL-3.0-only`). Możesz go używać, studiować, modyfikować i udostępniać. Jeśli uruchamiasz zmodyfikowaną wersję dla innych przez sieć (na przykład jako usługę w internecie), musisz zaoferować tym użytkownikom kod źródłowy swojej wersji na tej samej licencji. Licencje składników zewnętrznych opisuje [docs/licensing.md](docs/licensing.md) (po angielsku). Nazwa i logo "HyperCycling" nie są objęte licencją; prosimy nie używać ich w produkcie pochodnym.
- HyperCycling nie rozpowszechnia muzyki. Utwory odtwarzają YouTube i Spotify na swoich zasadach, w osadzonym odtwarzaczu lub przez Twoje konto Spotify. Przy użyciu dla grupy (salka, zajęcia) sprawdź licencje, które Cię dotyczą.
- Muzyka z YouTube gra przez osadzony odtwarzacz YouTube, domyślnie widoczny na komputerze i schowany poza ekranem na telefonie i tablecie (można to zmienić). Sprawdź, czy pasuje to do zasad YouTube dla Twojego sposobu użycia. Gdy filmu nie da się osadzić, aplikacja przechodzi na tło Basic, a trening trwa dalej.
- Wyszukiwanie tempa wysyła wpisanego wykonawcę i tytuł do Deezer lub GetSongBPM, tylko gdy z niego korzystasz. Patrz [Privacy](docs/privacy.md).

## Status

HyperCycling jest rozwijany, a aplikacja webowa działa. W planach: kolejne Experience ze światami, które ruszają się z muzyką, więcej dla trenażerów smart i tryb Coach dla instruktorów.
