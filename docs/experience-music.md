# Experience music

How the songs of an Experience are chosen and what happens when one does not play. For authors and developers; riders find the short version in the [User guide](user-guide.md#music).

## Files

Songs are in `src/content/music-hints/`: `neon-grid.json` and `pustynia.json` (Desert). The key is the Experience id, the value a list of slots. Changing a song means editing that file only.

```json
{
  "neon-grid-45": [
    {
      "slot": 0,
      "artist": "Kavinsky",
      "title": "Nightcall",
      "bpm": 91,
      "durationSec": 259,
      "youtube": [
        { "id": "MV_3Dpw-BRY", "label": "official audio" },
        { "id": "ahienBeHUWw", "label": "lyric video", "offsetSec": 2 }
      ],
      "alternatives": [{ "artist": "Tycho", "title": "Awake", "bpm": 88 }]
    }
  ]
}
```

| Field             | Meaning                                                                                       |
| ----------------- | --------------------------------------------------------------------------------------------- |
| `slot`            | Song slot in the ride, from 0; each at most once                                              |
| `artist`, `title` | As on Spotify. A version named in the title, such as a remix, must be in the search result    |
| `bpm`             | Tempo; 2 BPM = 1 rpm                                                                          |
| `durationSec`     | Expected length                                                                               |
| `version`         | Preferred version: `album`, `extended` or `radio`                                             |
| `startOffsetSec`  | Where to start in the song, to skip an intro                                                  |
| `queue`           | Songs that follow in the same slot, with the same fields                                      |
| `alternatives`    | Up to 5 reserve songs, in order, for a song that is missing or a slot longer than its songs   |
| `youtube`         | Uploads of the same song, main one first; `offsetSec` is where the song starts in that upload |
| `noBeat`          | No rhythm: the tempo is not checked                                                           |
| `explicit`        | The explicit version is fine; otherwise a clean one is preferred                              |
| `loopable`        | Instrumental: its ending may repeat to close a short gap                                      |

Give each song several uploads: a test requires three for Neon Grid; the Desert songs have two or three. Never put Spotify ids or links here: Spotify songs are matched on the rider's own account and kept in the browser (`hypercycling.experience.music`).

Check your work with `npm test` (`src/content/neon-grid*.test.ts`) and `npm run check:music`, which asks YouTube whether each video still exists. The second also runs every week in CI and blocks nothing.

## During a ride

The workout clock leads and music follows: a song never moves a block. A slot plays its queue in order and cuts the last song at the end of the slot.

**Source.** Set in **Settings → Sound and music** or **Check the music**: YouTube (default), Spotify with YouTube as backup, or Auto (Spotify when it is connected). Uploads that failed the last check on the device, up to 7 days ago, go to the end of the line.

**A recording fails.** `director.ts` tries the next recording of the same song at the same place in the song after a player error, no start within 7 s or a stall of over 8 s. When none is left it warns once, tries them all again after 3 s, then moves to the next song or the fallback track. Each attempt is in the diagnostics (**Settings → About**).

**A slot is longer than its songs.** `fillGaps` applies the rules of `src/domain/music-gaps.ts` in order:

1. a longer recording of the same song that overshoots by 45 s at most,
2. a reserve song in the slot's tempo (within 10 %, also half or double) not used elsewhere, for gaps of 20 s or more,
3. the ending of a `loopable` song again, for gaps of 45 s or less,
4. the Experience's fallback track.

## Check the music

The panel in the ride settings asks YouTube about every recording and loads each in a hidden, muted player. A part is green (the main recording plays), yellow (only a backup) or red (nothing plays). Red parts block **Start**; when the ride was opened with **Ride**, **Start anyway** goes on without them. Run it on the device and in the place of the ride: regional blocks show up only there.
