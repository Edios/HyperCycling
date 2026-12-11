import { describe, expect, it } from 'vitest';
import { cueSheetSchema, type CueSheet } from './choreography';
import {
  addEvent,
  addSection,
  downbeatAt,
  fitTaps,
  newSheet,
  nextId,
  removeEvent,
  removeSection,
  sheetJson,
  snap,
  updateSection,
} from './cue-studio';

const SONG = {
  artist: 'Test Artist',
  title: 'Test Song',
  bpm: 126,
  durationSec: 300,
  youtube: [{ id: 'AAAAAAAAAAA', durationSec: 301 }, { id: 'BBBBBBBBBBB' }],
};

describe('Cue Studio edits', () => {
  it('fits tempo and phase to taps, absorbing jitter and a missed tap', () => {
    const period = 60 / 125.99;
    const jitter = [0.012, -0.008, 0.004, -0.015, 0.009, 0, -0.004, 0.011, -0.006, 0.003];
    const taps = jitter.map((j, i) => 3.2 + (i < 5 ? i : i + 1) * period + j);
    const fit = fitTaps(taps)!;
    expect(fit.bpm).toBeGreaterThan(125.7);
    expect(fit.bpm).toBeLessThan(126.3);
    expect(Math.abs(fit.beatSec - 3.2)).toBeLessThan(0.02);
    expect(fitTaps(taps.slice(0, 7))).toBeUndefined();
    expect(fitTaps([1, 1, 1, 1, 1, 1, 1, 1])).toBeUndefined();
  });

  it('a new sheet takes the uploads with a known length and validates', () => {
    const s = newSheet(SONG);
    expect(s.recordings).toEqual([
      { id: 'AAAAAAAAAAA', durationSec: 301 },
      { id: 'BBBBBBBBBBB', durationSec: 300 },
    ]);
    expect(s.source).toEqual({ method: 'tap', tool: 'Cue Studio' });
    expect(cueSheetSchema.safeParse(s).success).toBe(true);
  });

  it('a bar line stays in the first bar; times snap to the beat or the bar line', () => {
    const s: CueSheet = { ...newSheet(SONG), bpm: 120, downbeatSec: 0.5 };
    expect(downbeatAt(s, 10.5)).toBe(0.5);
    expect(downbeatAt(s, -1.5)).toBe(0.5);
    expect(snap(s, 10.7, 'beat')).toBe(10.5);
    expect(snap(s, 11.4, 'bar')).toBe(10.5);
    expect(snap(s, 0.1, 'bar')).toBe(0.5);
  });

  it('parts and moments: added in time order with free ids, edited, removed', () => {
    let s = newSheet(SONG);
    s = addSection(s, 60, 'chorus');
    s = addSection(s, 30, 'verse');
    s = addSection(s, 90, 'chorus');
    expect(s.sections.map((x) => `${x.t}:${x.id ?? ''}`)).toEqual([
      '0:',
      '30:verse-1',
      '60:chorus-1',
      '90:chorus-2',
    ]);
    s = addSection(s, 60, 'drop'); // replaces the part at the same time
    expect(s.sections.find((x) => x.t === 60)?.kind).toBe('drop');
    s = updateSection(s, 1, { t: 100, energy: 4 });
    expect(s.sections.at(-1)).toMatchObject({ t: 100, kind: 'verse', energy: 4 });
    s = removeSection(s, 0);
    expect(s.sections[0]?.t).toBe(60);
    s = addEvent(s, 45, 'vocal-in');
    s = addEvent(s, 20, 'hit');
    expect(s.events?.map((e) => e.id)).toEqual(['hit-1', 'vocal-1']);
    expect(nextId(s, 'vocal')).toBe('vocal-2');
    s = removeEvent(s, 0);
    s = removeEvent(s, 0);
    expect(s.events).toBeUndefined();
    expect(cueSheetSchema.safeParse(s).success).toBe(true);
  });

  it('exports in the repository key order with a final newline', () => {
    const json = sheetJson({ ...newSheet(SONG), phraseBars: 8 });
    expect(json.endsWith('\n')).toBe(true);
    expect(Object.keys(JSON.parse(json) as object)).toEqual([
      'schemaVersion',
      'artist',
      'title',
      'bpm',
      'beatsPerBar',
      'downbeatSec',
      'phraseBars',
      'recordings',
      'sections',
      'source',
    ]);
  });
});
