# Architecture

One React client, two interchangeable storage back ends chosen at build time.

```
src/domain/    pure TypeScript: schemas (zod), effort scale, segments, session engine, parsers
src/client/    React UI: screens, HUD layouts, editor, i18n, and
               world/ (three.js scenes), experience/ + class/ (Experience picker, class card),
               music/ (director, Spotify, YouTube, Deezer, GetSongBPM), settings/, setup/, summary/
src/shared/    CSP, service worker, changelog and licence notices, used by the builds
src/storage/   Repositories contract + implementations: http, indexeddb, sqlite
src/server/    Fastify API + static hosting (local build only)
src/content/   built-in plans, workouts and Experiences (JSON, original content)
scripts/       start.ts (local launcher), screenshots, content checks
tests/e2e/     Playwright specs
```

## Two builds

|         | Local                                                                                                                        | Web (hypercycling.app)                                          |
| ------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Build   | `npm run build` (`VITE_STORAGE=http`)                                                                                        | `npm run build:pages` (`VITE_STORAGE=indexeddb`, `VITE_BASE=/`) |
| Storage | Fastify on `127.0.0.1:5175` + SQLite file `data/hypercycling.db`                                                             | IndexedDB in the browser                                        |
| Backups | `data/backups/` before an import (newest 10)                                                                                 | none (Settings, Data, Export data)                              |
| Router  | hash router, both builds (Pages has no SPA fallback); the live site is served from the root `/` of https://hypercycling.app/ | same                                                            |

`src/client/data/repositories.ts` picks the implementation from `VITE_STORAGE` with dynamic imports, so each bundle contains only its own. Everything above that layer talks to the `Repositories` interface from `src/domain/repositories.ts` and does not know where data lives. The server binds to `127.0.0.1` only.

## Domain

- **Workout** (`workout.ts`): blocks are `steady`, `ramp` or `repeat` (2-50 times, containing steady/ramp blocks). Intensity is an effort level 1-10, an exact `ftpPct`, or both; `ftpPct` wins when both are set.
- **Effort table** (`effort.ts`): level to %FTP, label and colour; configurable in Settings. `%FTP -> level` picks the nearest, ties go up. Watts = `round(ftp x ftpPct / 100)`.
- **Segments** (`segments.ts`): a workout flattened into a timeline of segments; repeats are expanded.
- **Session engine** (`session-engine.ts`): a state machine driven by an injected monotonic clock. State is computed from elapsed time, not from ticks, so a hidden tab or a sleeping PC jumps straight to the correct block with one block-change event and no burst of beeps. There are no `setInterval` countdowns.
- **Plans** (`plan.ts`, `scale.ts`): a plan is weeks of Progres/Freestyle slots; `scale.ts` stretches a workout to a session length and applies the difficulty offset.
- **Parsers** (`parsers/`): `.zwo`, `.erg`, `.mrc` to a validated `Workout` plus warnings. See [Importing workouts](importing-workouts.md).
- **Export bundle** (`export-bundle.ts`): the JSON file of Settings, Data. Validated completely before anything is replaced. Ride recordings travel with packed samples (`ride-pack.ts`, some 40 kB an hour).

Persisted shapes are zod schemas (workouts and the export bundle carry a `schemaVersion`); the same schemas validate server requests and imports.

## Client

- Screens are routes in `App.tsx` (the five tabs, music, setup, training, summary, players, plans, editor, settings). `/dev`, `/dev/world`, `/dev/hud` and `/dev/cue` are previews, reached by address only on every build; the demo ride list under `/dev` shows only in dev builds or a build opened with `?dev`. A screen that throws, or whose code does not load, shows `crash/CrashScreen` instead of the router's error page.
- Flags (`world/flags.ts`): `musicClock` and `sceneKit` are off by default, `tabliczka` (the new ride HUD) is on; each is switched per device with `?<flag>=1` or `0`, and the choice is remembered. `pustynia` is left from the Desert preview and changes nothing. `HUD_LAYOUT_EDITOR` (`training/hud/editor/flag.ts`) is a build-time switch, off.
- Training: `useSessionLoop` runs the engine on animation frames; `session-store` holds the runtime; `autosave` writes an active session every 5 s so it can be resumed. Layouts are in `training/layouts` (Basic) and `world/` (three.js worlds, shown as World). The corner (stored id `immersive`), Column, Cockpit, Minimal (`tunnelTime`) and Focus overlays work on every background; the Focus visibility rule is the pure `training/focus-visibility.ts`. YouTube is an iframe background.
- Music (`music/`): a `director` schedules provider calls from the workout's music cues; providers are Spotify (PKCE, Web API) and YouTube (iframe). Provider errors become one toast and never touch the engine.
- Experience (`domain/experience.ts`, `content/experiences/`, `client/experience/`): a class-style ride is a workout plus chapters, songs with a tempo and an idea (the user pins the actual track), a resistance-step knob and scene looks. Scenes (`world/worlds/scenes*.ts`) change only at song boundaries, never into a sprint. The songs are described in [Experience music](experience-music.md).
- Director script (every Desert and Neon Grid ride; `domain/director.ts`, `content/director/<experience id>.json`): a ride told as data, one scene per song: speed, camera moves, efforts shown ahead and coach texts of up to six words, placed by bar and beat or relative to a workout block (`rep` picks one time of a block inside a repeat). `compileDirector` lays it out on the segments really ridden; `world/director-player.ts` plays it on the frame timestamps, steered gently to the ride's time and the song's beat, never read straight from a player. The workout stays the only source of effort. The Desert and Scenes (Neon Grid) worlds follow it: in Scenes the script's shots replace the chapter's camera rig and `lift` moments, and the round gate stands where an announced effort starts. Compare at `/#/dev/world?exp=pustynia-30` with and without `&director=0`.
- Experience quality (`world/cinema.ts`): the world qualities are `cinema` > `high` > `low`; only `CINEMA_WORLDS` (Desert and Scenes) draw `cinema`, through the shared `worlds/cinema-picture.ts` with the looks in `desert-cinema.ts` and `scenes-cinema.ts`. In Scenes the shaders write linear light for it (`CINEMA` define) and the road mirrors the scene. The setting `experienceQuality` is `auto` (default), `cinema` or `light`; Light is the rider's own World quality, unchanged. On Auto the setup screen of such an Experience measures the device off screen for about 2.5 s, always with the Desert (Neon Grid costs about the same: keep it so) (`cinema-benchmark.ts`) and keeps the answer in this browser, per graphics card; no answer yet means Light, and Start stops the measurement. In a ride on Auto a slow Cinematic first loses resolution, then goes back to Light and stays there next time; one that cannot be drawn goes back at once. Compare at `/#/dev/world?exp=pustynia-30&t=1025&compare=1`. World quality (`worldQuality`) is `auto` by default: High until the ride is slow, then Low for that ride (`diagnostics/auto-quality.ts`; a device that draws only a few frames a second is lowered after 3 s). A stored `high` counts only with `worldQualityPicked` (`domain/legacy.ts`).
- The Desert world (`worlds/desert.ts`, looks in `domain/desert-world.ts`): the first frame draws only sky, sand, road and horizon; grass, stones and landmarks get their shapes and shaders in the next frames and grow in (with reduced motion they stand at full size from the first frame). A section is built one piece per frame in the 25 s before it (`getReady`), the storm too. Grass (`desert-grass.ts`) and blowing sand (`desert-storm.ts`) place themselves on the graphics card, so the land's shape exists twice, in TypeScript and GLSL, side by side in `desert-land.ts`: change both. The same goes for the sand levelled around an oasis pond (`settledOf`). In the Cinematic picture the camp fire's glow is drawn after the haze (`setFire`), or the haze would fog it like the sky behind. The far land (`desert-horizon.ts`) is one mesh with its light and air in the vertex colours; landmarks dissolve in the haze, or they would stand pale in front of it. Birds, blowing dust and dust devils (`desert-life.ts`) are one draw call per flock and one for all the dust, with fewer of each in the lower qualities (`LIFE_COUNTS`); with reduced motion the birds hang still and the dust is not drawn. The storm's strength follows the effort (`stormFor`); lightning is at most two flashes in a second and off with reduced motion.
- Ride HUD (`client/training/hud/v4`, the default since 27.12.2026): effort and cadence share one tile, the Duet, on every bike. A paired strap shows the heart rate in it on every bike. Without a cadence sensor the cadence is one number with one caption, under its ring; with one, the name stands above and the target under it. It draws every layout, for a PC, a tablet and a phone; on an upright screen Cockpit and Column become the upright board (`v4LayoutFor`). HUD v3 (`hud/v3`) is the old ride screen: it draws the ride with the flag off (`?tabliczka=0`, or the switch on `/dev`), and own layouts. A rider with no saved ride starts in the World, so in Cockpit over the tunnel. A group's default is Cockpit on Basic too; a Classic it picks is stored as `classic`, because `solo` / `players` mean "nothing chosen" there. A coach's cue lives on the ride's clock (`cue.ts`: 8 s, at most a third of its block, its "in 10 s" counts down). A short attack lights the Duet tile (`sprint.ts`), without blinking. The undecided design choice is a value in `options.ts`. Look at it without a ride at `/#/dev/hud?bike=knob|power|trainer` (also `layout`, `riders`, `state`, `scene=1`); `tests/e2e/training-hud-v4.spec.ts` keeps every text inside its circle and tile.
- Cues (`domain/coach.ts`): on-screen coach texts come from engine segment transitions, not from render frames. Tokens `coach.*` live in both dictionaries.
- Heart rate (`domain/hr-zones.ts`): zones from a max heart rate you enter; nothing is sent anywhere.
- Song finder (`music/bpmLookup.ts`, `music/deezer`, `music/getsongbpm`, `domain/bpm-match.ts`): optional BPM lookup by artist and title; manual BPM always works. Deezer has no CORS, so it is read via JSONP from that one host.
- i18n: `i18n/en.ts` and `i18n/pl.ts`, same keys (a test checks it). No hard-coded UI text in components.

## Security

- **CSP.** `src/shared/csp.ts` is the single source: the web build embeds it as a `<meta>` tag, the local server sends it as a header. Every third-party host is listed there with its reason, and `csp.test.ts` guards the list. A new host needs a line there. Styles are external files only.
- **Deezer** (opt-in, off by default) answers only as a script, so it runs in a sandboxed frame with its own policy (`public/deezer-bridge.html`) that sees no storage or tokens. The page checks every answer again.
- **Secrets.** Spotify tokens and the GetSongBPM key are stored in the settings (IndexedDB, or the SQLite file of the local build). `stripSecrets` keeps them out of exports. They are never logged, and neither are heart rate and FTP.
- **Accepted limits.** Disconnecting Spotify deletes the tokens here, but they stay valid until the app is removed at spotify.com/account/apps. Copies in `data/backups/` contain the tokens. A `<meta>` policy cannot stop another site from framing the web build. The YouTube player cannot run in a sandbox.

## Testing and deployment

- Vitest has two projects, `client` (jsdom) and `node`. Coverage of `src/domain` stays at 90 % or more. Unit tests sit next to the code.
- Playwright has two: `local` runs against the Fastify server (one server and one throwaway database per worker, `tests/e2e/fixtures.ts`), `pages` against the static build.
- `ci.yml` runs types, lint, unit tests and the whole e2e suite. `pages.yml` deploys the web build to https://hypercycling.app/ on every push to `main`. `music-check.yml` checks the Experience videos every week.
