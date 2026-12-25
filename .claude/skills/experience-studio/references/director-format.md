# The files the app accepts

Source of truth, if this page and the code differ: `src/domain/director.ts` (script), `src/domain/workout.ts`, `src/domain/experience.ts`, `src/domain/desert-world.ts` (looks), `src/domain/experience-check.ts` (rules). Working example: `examples/two-gates/`; a whole ride: `src/content/director/pustynia-30.json`. Unknown fields in a script are errors.

## workout.json: how hard

- `id` `class-<slug>-<minutes>`, `name` ends with the minutes, `format` `"songs"`, `category` `"freestyle"`, `musicCues` and `fallbackPlaylist` empty.
- `blocks[]`: `kind` `"steady"`, unique `id`, `durationSec` (whole), `intensity.effort` 1-10, `rpm`, `position` `seated` or `standing`. `label`: `@warmup` `@cooldown` `@recovery` `@climb` `@sprint` `@steady` `@interval`. `cue`: only known tokens (`@standUp`, `@sitDown`, `@breathe`...); free words go into the script.
- `songs[]`: one slot per chapter, covering all blocks in order: `id`, `firstBlockId`, `lastBlockId`, `bpm` `[low, high]`, `hint` (must name the BPM). The same hints in `localized.pl.songHints` and `localized.en.songHints`.
- `scaling`: first and last block. Description ends with "Why: ...", the Polish one with "Po co: ...".

## experience.json: the ride in the catalogue

`id`, `title`, `description`, `localized` `pl` and `en`, `workoutRef` `{kind: "builtin", id}`, `musicPins` `[]`, `worldTheme` `{theme: "desert", chapters: [{atPin: <slot>, look}]}` with the same looks as the script, `preview: "pustynia"` (hidden from riders), `lengthMin` 30, 45, 52 or 60, `level` `easy` `medium` `hard`, `bike` `manual-stepped` `trainer` `power`, `tags`, `schemaVersion` 1, `updatedAt`.

## director.json: how it is told

`format` `"hc-director/1"`, `experience` (its id), `scenes[]`: one per slot, first one slot 0.

| Field | Meaning |
|---|---|
| `id`, `slot`, `look` | name, song slot, look |
| `bpm`, `beatsPerBar` (4), `downbeatSec` (0) | the grid; `downbeatSec` = seconds to the first bar line of the song |
| `speed[]` `{at, to}` | 3-48 units a second from that moment, eased over 3 s; the first is at `"1"` |
| `camera[]` `{at, bars, ...}` | takes `bars` (0.5-64) to reach the shot and stays; what you leave out returns to 0 |
| `announce[]` `{block, as, leadBars}` | shows the effort of `block` 4-16 bars ahead |
| `cues[]` `{at, text: {pl, en}}` | coach text, at most 6 words and 48 characters |

**Moments** (`at`): `"9"` or `"9.3"` (bar, or bar.beat, counted from 1 in this scene), `{"block": "id", "bars": -4}` (from the start of a block; prefer it, it follows the ride when a block gets longer), `{"sec": 12}`. A moment must lie inside its scene. To speak before the next chapter, put the text in **this** scene and point at the next chapter's first block with negative bars.

**Camera**: `height` -2 to 14, `side` -3 to 3, `lookUp` -4 to 4, `fov` -10 to 14 (added degrees), `roll` -8 to 8. A move may not start before the last one ends. `bars: 0` is a cut, only at the start of a scene.

**Announcements**: `"gate"` is drawn only in `canyon` (a stone arch reached as the effort starts), `"road"` only in `dunes` (chevrons, more for harder). Leave 4 bars after the start of the scene, and 2 s after the effort of the previous one.

**Looks**

| Look | What is there |
|---|---|
| `dunes` | built out: high dunes, pyramids, sand road with chevrons |
| `canyon` | built out: rock walls, slab road with a vein that glows with effort, arches |
| `dawn`, `caravan`, `oasis`, `sunset`, `night` | sky, light and a plain track; keep these short or let the camera work |
| `storm` | brown sky and thick fog, no lightning |

A soft veil of 2.4 s hides each change of look.
