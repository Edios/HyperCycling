import { describe, expect, it } from 'vitest';
import type { CueSheet } from './choreography';
import { checkCueSheets, sheetSlug, type CueCheckInput } from './cue-check';
import type { MusicHint } from './experience';

// 120 BPM: a beat every 0.5 s, a bar every 2 s, the first bar line at 0.5 s.
const SHEET: CueSheet = {
  schemaVersion: 2,
  artist: 'Test Artist',
  title: 'Test Song',
  bpm: 120,
  beatsPerBar: 4,
  downbeatSec: 0.5,
  recordings: [{ id: 'AAAAAAAAAAA', durationSec: 200 }],
  sections: [
    { t: 0, kind: 'intro' },
    { t: 32.5, kind: 'chorus', id: 'chorus-1' },
  ],
  events: [{ t: 40.5, kind: 'hit' }],
};

const HINT: MusicHint = {
  slot: 0,
  artist: 'Test Artist',
  title: 'Test Song',
  bpm: 120,
  youtube: [{ id: 'AAAAAAAAAAA', durationSec: 201 }],
  anchor: { blockId: 'b1', section: 'chorus-1' },
};

function input(over: Partial<CueCheckInput> = {}, sheet: unknown = SHEET): CueCheckInput {
  return {
    files: [{ name: 'test-artist-test-song.json', raw: sheet }],
    hints: { exp: [HINT] },
    paths: ['src/content/cue-sheets/test-artist-test-song.json', 'public/logo.svg'],
    ...over,
  };
}

describe('cue:check', () => {
  it('passes a sheet on its grid that matches its song and its anchor', () => {
    expect(checkCueSheets(input())).toEqual({ errors: [], warnings: [], sheets: 1 });
    expect(sheetSlug({ artist: 'Röyksopp', title: "Don't Stop (Live)" })).toBe(
      'royksopp-don-t-stop-live',
    );
  });

  it('refuses audio or video anywhere in the repository, and other files among the sheets', () => {
    const r = checkCueSheets(
      input({
        paths: ['scripts/song.mp3', 'docs/clip.webm', 'src/x.ts'],
        files: [{ name: 'notes.txt', raw: undefined }],
        hints: {},
      }),
    );
    expect(r.errors).toEqual([
      'cue-sheets/notes.txt: only .json cue sheets belong here',
      'scripts/song.mp3: audio or video files never go in the repository',
      'docs/clip.webm: audio or video files never go in the repository',
    ]);
  });

  it('allows only the recordings of the coach voice, in their own folders', () => {
    const paths = [
      'public/voice/en-f/add-1.mp3',
      'public/voice/pl-m/pre-attack-2.mp3',
      'public/voice/song.mp3',
      'public/voice/en-f/song.wav',
      'public/voice/en-f/more/song.mp3',
      'public/voices/en-f/add-1.mp3',
      'docs/public/voice/en-f/add-1.mp3',
    ];
    const { errors } = checkCueSheets(input({ paths, files: [], hints: {} }));
    expect(errors.map((e) => e.split(':')[0])).toEqual(paths.slice(2));
  });

  it('allows the five ride sounds by name, nothing else there', () => {
    const paths = ['public/sfx/tick.mp3', 'public/sfx/finish.mp3', 'public/sfx/song.mp3'];
    const { errors } = checkCueSheets(input({ paths, files: [], hints: {} }));
    expect(errors.map((e) => e.split(':')[0])).toEqual(paths.slice(2));
  });

  it('reports a sheet that fails the schema, or sits under the wrong name', () => {
    const r = checkCueSheets(input({}, { ...SHEET, bpm: 'fast' }));
    expect(r.sheets).toBe(0);
    expect(r.errors[0]).toMatch(/^test-artist-test-song\.json: bpm: /);
    const named = checkCueSheets({ ...input(), files: [{ name: 'song.json', raw: SHEET }] });
    expect(named.errors).toContain('song.json: name the file test-artist-test-song.json');
  });

  it('a part off the beat grid is an error, off the bar line a warning; a late first bar line is an error', () => {
    const sheet = {
      ...SHEET,
      sections: [
        { t: 0, kind: 'intro' },
        { t: 12.8, kind: 'verse' },
        { t: 33, kind: 'chorus', id: 'chorus-1' },
      ],
      events: [{ t: 40.75, kind: 'hit' }],
    };
    const r = checkCueSheets(input({}, sheet));
    expect(r.errors).toEqual([
      'test-artist-test-song.json: verse at 12.8 s is 0.20 s off the beat grid',
    ]);
    expect(r.warnings).toEqual([
      'test-artist-test-song.json: chorus (chorus-1) at 33 s is on a beat but not on a bar line',
      'test-artist-test-song.json: event hit at 40.75 s is 0.25 s off the beat',
    ]);
    const late = checkCueSheets(input({}, { ...SHEET, downbeatSec: 17 }));
    expect(late.errors[0]).toMatch(/first bar line at 17 s is later than 8 bars/);
  });

  it('the songs that play the sheet agree on tempo, uploads and lengths; a remix of the same name is left alone', () => {
    const remix: MusicHint = {
      ...HINT,
      slot: 1,
      title: 'Test Song (Remix)',
      bpm: 128,
      youtube: [{ id: 'RRRRRRRRRRR', durationSec: 300 }],
    };
    delete remix.anchor;
    expect(checkCueSheets(input({ hints: { exp: [HINT, remix] } })).errors).toEqual([]);
    const off: MusicHint = {
      ...HINT,
      bpm: 124,
      youtube: [{ id: 'AAAAAAAAAAA', durationSec: 190 }],
    };
    expect(checkCueSheets(input({ hints: { exp: [off] } })).errors).toEqual([
      'test-artist-test-song.json: upload AAAAAAAAAAA is 200 s on the sheet but 190 s in the hints',
      'test-artist-test-song.json: tempo 120 but the hints say 124',
    ]);
    const other: MusicHint = { ...HINT, youtube: [{ id: 'BBBBBBBBBBB' }] };
    expect(checkCueSheets(input({ hints: { exp: [other] } })).errors).toEqual([
      "test-artist-test-song.json: upload AAAAAAAAAAA is not among the song's YouTube uploads",
    ]);
  });

  it('an anchor needs a sheet with that part; an unused sheet is a warning; twins are an error', () => {
    const wrong: MusicHint = { ...HINT, anchor: { blockId: 'b1', section: 'drop-9' } };
    expect(checkCueSheets(input({ hints: { exp: [wrong] } })).errors).toEqual([
      'exp slot 0 (Test Song): the sheet has no part "drop-9"',
    ]);
    const lonely: MusicHint = { ...HINT, artist: 'Nobody', anchor: { blockId: 'b', section: 'x' } };
    const r = checkCueSheets(input({ hints: { exp: [lonely] } }));
    expect(r.warnings).toEqual(['test-artist-test-song.json: no Experience plays this song']);
    expect(r.errors).toEqual([
      'exp slot 0 (Test Song): anchored to "x" but the song has no cue sheet',
    ]);
    const twins = checkCueSheets({
      ...input(),
      files: [
        { name: 'test-artist-test-song.json', raw: SHEET },
        { name: 'test-artist-test-song.json', raw: SHEET },
      ],
    });
    expect(twins.errors).toContain(
      'test-artist-test-song.json: the same song as test-artist-test-song.json',
    );
  });
});
