<div align="center">

# HyperCycling

**Indoor cycling in your browser: a plan, on-screen cues and your own music. You pedal, the app does the guiding.**

[![CI](https://github.com/Edios/HyperCycling/actions/workflows/ci.yml/badge.svg)](https://github.com/Edios/HyperCycling/actions/workflows/ci.yml)
[![Pages](https://github.com/Edios/HyperCycling/actions/workflows/pages.yml/badge.svg)](https://github.com/Edios/HyperCycling/actions/workflows/pages.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)

### [Open the app](https://hypercycling.app/) &nbsp;|&nbsp; [Polski](README.pl.md) &nbsp;|&nbsp; [User guide](docs/user-guide.md) &nbsp;|&nbsp; [About and FAQ](https://hypercycling.app/about/)

<img src="docs/images/readme/home.jpg" alt="HyperCycling Start tab: today's plan ride, the three ways to ride and the tab sidebar" width="720">

</div>

HyperCycling is a web app that turns an indoor bike or a smart trainer into a guided workout: it shows what to ride, when the next change comes and what to do at it, with music of your choice in the background. No account, no subscription, no install. A Bluetooth smart trainer or heart rate strap is welcome but not required.

## Three ways to ride

- **Plan.** Answer a few questions (length, difficulty, sessions per week) and get a plan that grows with you, step by step to your goal. The Plan tab shows the week as a calendar; Start shows today's ride.
- **Workouts.** Pick one of over a hundred ready workouts, filter or search them, and ride right away.
- **Experience.** A class-style ride with music, chapters, move calls and a world that lights up with the effort. Three Neon Grid rides are included (30 and 45 minutes, plus a lighter 45).

|                                                                                                 |                                                                                              |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| ![Plan tab](docs/images/readme/plan.jpg)<br>Plan: the week, today's ride and its details        | ![Workout library](docs/images/readme/freestyle.jpg)<br>Workouts: the library with a preview |
| ![Ride screen](docs/images/readme/training.jpg)<br>Ride: smart trainer in ERG, one rider        | ![Experience ride](docs/images/readme/experience.jpg)<br>Experience: Neon Grid 45            |
| ![Ride on a phone](docs/images/readme/training-phone.jpg)<br>On a phone: one rider, big numbers | ![Music screen](docs/images/readme/music.jpg)<br>Music: your taste and your own songs        |

## Who it is for

- **Home riders** with an indoor bike or a smart trainer and a phone, tablet or laptop in front of it, who want to start in a minute.
- **Instructors** who lead a live group and want a screen with blocks, cues and music that follows the plan.
- **Small studios and gyms** that share one big screen between a few riders (up to 10 riders, each with a target).

## Features

- **Five tabs.** Start, Workouts, Experience, Plan and Me (your profile, settings and help). On a phone they are a bottom bar, on a computer a sidebar that also lists Music and Editor.
- **Effort 1-10, not watts.** Ride by a simple scale; add your FTP only if you want target watts. Watts appear only for bikes that measure them.
- **Your bike first.** On your first visit you choose a manual knob, an indoor bike with a power meter or a smart trainer, and the app shows only what fits it. On a knob bike a big command says what to do with the knob: add resistance, ease off or hold.
- **Bluetooth devices (optional).** Smart trainers (FTMS) in ERG mode, where the app sets the watts for you, and heart rate straps, in Chrome or Edge on a computer and Chrome on Android (Bluefy on an iPhone). A one-minute trainer test checks the connection.
- **Ride screen.** Layouts Classic, Cockpit, Column and Top bar (one big tile for a room on a TV); a countdown you can skip or cancel, effort ring, cadence ring that pulses with your pedalling, heart rate, the next section and a chart of the blocks. A phone and a smart trainer ride solo; a laptop or TV can show a group.
- **Coach cues.** On-screen commands before each change: add resistance, stand up, sit down.
- **Music.** The Music screen keeps your taste and your own songs (a YouTube link and its tempo). **Match music** picks songs for a ride by tempo from a catalogue of 264 songs (links only, no audio bundled) and plays them from YouTube. With Spotify Premium and your own Spotify developer app, songs you match or pin yourself can play from Spotify. Tap the song title during a ride to open it on YouTube. Music failures never pause the workout. See [Spotify setup](docs/spotify-setup.md).
- **After the ride.** A summary with your power, cadence and heart rate, a FIT file for your training apps and sites, and the ride in your history.
- **Editor.** Build a workout from blocks, or import `.zwo`, `.erg` and `.mrc` files (see [Importing workouts](docs/importing-workouts.md)).
- **Heart-rate zones.** With your max heart rate the app shows a bpm band next to each effort, and your live zone with a strap.
- **Installable and offline.** Install it as an app from the browser; once loaded, rides work without a connection.
- **Test mode.** Settings → About → Test mode switches one device to a separate demo profile with a simulated trainer and heart rate strap, a ride clock ten times faster and a checklist of scenarios (room solo, group on a TV, smart trainer, Experience, YouTube, music): every way of riding checked in an hour, your own data untouched.
- **Lite mode.** A plain screen with the same workout and music, for a weak device.
- **Local data, no backend.** Everything stays in your browser (IndexedDB) or, in the local build, in a file on your computer. No account, no analytics; Settings, Data exports or clears it all. See [Privacy](docs/privacy.md).
- **PL and EN.** The interface is available in Polish and English.

## Run it

- **In the browser:** https://hypercycling.app/ (a computer, a TV, a tablet or a phone).
- **Locally**, Node 24 or newer:

```powershell
npm ci
npm start
```

`npm start` builds the app when needed and opens http://127.0.0.1:5175. Use `127.0.0.1` for Spotify and `localhost` for YouTube (YouTube does not embed on an IP address); on the hosted site both work. Details are in [Spotify setup](docs/spotify-setup.md).

## Development

```powershell
npm ci
npm run dev          # Fastify API on 5175 + Vite on http://127.0.0.1:5173 with hot reload
npm run check        # typecheck + eslint + vitest with coverage
npx playwright install chromium   # first time only
npm run test:e2e     # Playwright; builds both variants and starts its own servers
```

Other scripts: `npm run build:pages` (the static build served at hypercycling.app), `npm run docs:screenshots` (regenerates `docs/images/`), `npm run format:check`. The full list is in `package.json`.

## Repository layout

```
src/domain/    pure TypeScript: schemas, effort scale, session engine, parsers
src/client/    React UI: screens, HUD, editor, i18n, three.js scenes, music, setup
src/content/   built-in workouts, plans and Experiences (original content, JSON)
src/storage/   one repositories contract, three back ends: http, IndexedDB, SQLite
src/server/    Fastify API and static hosting (local build only)
src/shared/    Content Security Policy used by both builds
scripts/       local launcher, screenshots, brand assets, music check
tests/e2e/     Playwright specs
docs/          user guide, privacy, architecture, setup notes, screenshots
.github/       CI, Pages deploy, weekly Experience music check
```

More in [Architecture](docs/architecture.md).

## Contributing

Issues and pull requests are welcome.

- Branch from up-to-date `main`; one pull request per feature or fix. Never commit to `main` directly.
- Commits, pull requests, branch names, code and docs are in English; commit messages are conventional (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
- Run `npm run check` and `npm run test:e2e` before you push. The `check` job in CI must be green before merge.
- UI text goes through the dictionaries `src/client/i18n/en.ts` and `pl.ts`, which need the same keys.

The full list of rules is in [CONTRIBUTING.md](CONTRIBUTING.md).

## Music and licensing notes

- The code is licensed under the [GNU AGPL-3.0](LICENSE) (`AGPL-3.0-only`). You may use, study, modify and share it. If you run a modified version for others over a network (for example as a web service), you must offer those users the source code of your version under the same licence. Third-party licences are listed in [docs/licensing.md](docs/licensing.md). The name and logo "HyperCycling" are not covered by the licence; please do not use them for a derived product.
- HyperCycling does not distribute music. Tracks are played by YouTube or Spotify under their own terms, in an embedded player or through your own Spotify account. For use with a group (a studio, a class) check the licensing that applies to you.
- YouTube music plays through an embedded YouTube player, shown by default on a computer and hidden off-screen by default on a phone or tablet (you can change it). Please check that this fits YouTube's terms for how you use it. If a video cannot be embedded, the app falls back to the Basic background and the workout goes on.
- Tempo lookups send the artist and title you typed to Deezer or GetSongBPM, only when you use them. See [Privacy](docs/privacy.md).

## Status

HyperCycling is in active development and the web app is live. Next: more Experiences with worlds that move with the music, more for smart trainers, and a Coach mode for instructors.

## Docs

[User guide](docs/user-guide.md) | [Importing workouts](docs/importing-workouts.md) | [Spotify setup](docs/spotify-setup.md) | [Privacy](docs/privacy.md) | [Architecture](docs/architecture.md) | [Contributing](CONTRIBUTING.md)
