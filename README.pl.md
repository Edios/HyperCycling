# HyperCycling

_Your bike. Your trainer. Your beat._

**Prowadzony trening na rowerze stacjonarnym w przeglądarce.** Ekran pokazuje, jak mocno jechać, kiedy będzie zmiana i co wtedy zrobić, a jeśli chcesz, gra też muzyka. Za darmo, bez konta i bez instalacji.

**[Otwórz aplikację](https://hypercycling.app/)** | [Instrukcja (EN)](docs/user-guide.md) | [O aplikacji i pytania](https://hypercycling.app/o-aplikacji/) | [English](README.md)

![Zakładka Start na komputerze: dzisiejsza jazda z planu i trzy sposoby jazdy](docs/images/start-pl.jpg)

## Pierwsza jazda

1. Otwórz [hypercycling.app](https://hypercycling.app/) na telefonie, tablecie, komputerze albo telewizorze i wybierz, na czym jeździsz.
2. Wybierz jazdę: **Plan**, który prowadzi Cię tydzień po tygodniu, jeden z ponad stu **Treningów** albo **Experience** (muzyka, rozdziały i świat 3D).
3. Naciśnij **Jedź** i pedałuj. Wysiłek ma skalę od 1 do 10, więc nie potrzebujesz czujników ani własnych liczb.

![Jazda Neon Grid: wysiłek, kadencja, czas do końca i następna sekcja na tle świata 3D](docs/images/ride-pl.jpg)

## Z czym działa

| Masz                                   | Dostajesz                                                 |
| -------------------------------------- | --------------------------------------------------------- |
| Rower stacjonarny z pokrętłem oporu    | Wysiłek 1-10 i dużą komendę: dodaj opór, odpuść, utrzymaj |
| Rower stacjonarny z miernikiem mocy    | To samo i waty docelowe z Twojego FTP                     |
| Trenażer smart (Bluetooth FTMS)        | Aplikacja sama ustawia opór (ERG)                         |
| Pas tętna na Bluetooth, nieobowiązkowy | Tętno na żywo i Twoją strefę                              |

![Jazda na smart trenażerze: moc, kadencja i tętno na tle celów](docs/images/ride-trainer-pl.jpg)

Bluetooth działa w Chrome lub Edge na komputerze, w Chrome na Androidzie, a na iPhonie i iPadzie w przeglądarce Bluefy. Laptop albo telewizor pokaże grupę do 10 osób.

Dane zostają na Twoim urządzeniu: bez konta i bez analityki. Zobacz [Privacy](docs/privacy.md) (po angielsku).

## Uruchomienie lokalne

Potrzebny jest Node 24 lub nowszy.

```
npm ci
npm start        # buduje aplikację i otwiera http://127.0.0.1:5175
npm run dev      # praca nad kodem, z hot reload
```

YouTube nie gra pod adresem `127.0.0.1`. Dla muzyki z YouTube otwórz http://localhost:5175; Spotify wymaga `127.0.0.1`. Zobacz [Spotify setup](docs/spotify-setup.md#running-locally-127001-or-localhost).

## Dokumentacja (po angielsku)

- [User guide](docs/user-guide.md), [Importing workouts](docs/importing-workouts.md), [Spotify setup](docs/spotify-setup.md)
- [Contributing](CONTRIBUTING.md), [Architecture](docs/architecture.md), [Experience music](docs/experience-music.md), [Changelog](CHANGELOG.md)

## Licencja

[GNU AGPL-3.0-only](LICENSE). Jeśli udostępniasz innym przez sieć zmienioną wersję, musisz zaoferować im jej kod źródłowy na tej samej licencji. Licencja nie obejmuje nazwy i logo „HyperCycling”. Licencje składników zewnętrznych opisuje [Licensing](docs/licensing.md).

HyperCycling nie rozpowszechnia muzyki: odtwarzają ją YouTube i Spotify na swoich zasadach. Odtwarzanie jej grupie może wymagać Twojej własnej licencji.
