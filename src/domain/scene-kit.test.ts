import { describe, expect, it } from 'vitest';
import { musicClockAt } from './music-clock';
import {
  momentEnvelope,
  NO_FX,
  sceneFxAt,
  themeMomentSchema,
  TRANSITION_SEC,
  type FxChapter,
  type FxInput,
} from './scene-kit';
import type { TrackChoreo } from './workout';

const BLOCKS: Record<string, number> = { a: 0, b: 100, c: 200, d: 300 };

const CHAPTERS: FxChapter[] = [
  { startSec: 0 },
  {
    startSec: 100,
    transition: 'dark',
    moments: [
      { effect: 'ignite', part: 'drop', block: 'c' },
      { effect: 'lift', part: 'drop', nth: 2 },
    ],
  },
  { startSec: 300, transition: 'rise', moments: [{ effect: 'calm', block: 'd', sec: 10 }] },
];

const input = (workoutSec: number, music?: FxInput['music']): FxInput => ({
  chapters: CHAPTERS,
  workoutSec,
  blockStart: (id) => BLOCKS[id],
  ...(music ? { music } : {}),
});

// The song of chapter 2 starts at ride second 100; its drops at song 20 s and 60 s.
const SONG: TrackChoreo = {
  bpm: 120,
  downbeatSec: 0,
  beatsPerBar: 4,
  marks: [
    { t: 0, kind: 'intro' },
    { t: 20, kind: 'drop' },
    { t: 40, kind: 'break' },
    { t: 60, kind: 'drop' },
  ],
};
const clockAt = (ride: number) => musicClockAt(SONG, ride - 100);

describe('Scene Kit moments and transitions', () => {
  it('a moment rises, holds and falls without a flash', () => {
    expect(momentEnvelope(-0.1, 6)).toBe(0);
    expect(momentEnvelope(0, 6)).toBe(0);
    expect(momentEnvelope(0.4, 6)).toBeGreaterThan(0.3);
    expect(momentEnvelope(0.4, 6)).toBeLessThan(0.7);
    expect(momentEnvelope(3, 6)).toBe(1);
    expect(momentEnvelope(6.1, 6)).toBe(0);
    // never from 0 to 1 within one 60 fps frame
    for (let t = 0; t < 6; t += 1 / 60) {
      expect(Math.abs(momentEnvelope(t + 1 / 60, 6) - momentEnvelope(t, 6))).toBeLessThan(0.05);
    }
  });

  it('with the music clock a moment fires on its part of the song, the nth one', () => {
    expect(sceneFxAt(input(118, clockAt(118))).ignite).toBe(0); // the intro still plays
    expect(sceneFxAt(input(123, clockAt(123))).ignite).toBe(1); // the first drop, 3 s in
    expect(sceneFxAt(input(123, clockAt(123))).lift).toBe(0); // lift waits for the second drop
    expect(sceneFxAt(input(164, clockAt(164))).lift).toBe(1);
    // the block does not fire it again while the song is heard
    expect(sceneFxAt(input(203, clockAt(203))).ignite).toBe(0);
  });

  it('without the music clock a moment fires on its block; a part-only moment stays quiet', () => {
    expect(sceneFxAt(input(203)).ignite).toBe(1);
    expect(sceneFxAt(input(164)).lift).toBe(0);
    expect(sceneFxAt(input(150)).ignite).toBe(0);
  });

  it('a transition straddles the chapter start: dark dips, rise lifts the camera with a glow', () => {
    const half = TRANSITION_SEC.dark / 2;
    expect(sceneFxAt(input(100 - half - 0.1)).dark).toBe(0);
    expect(sceneFxAt(input(99)).dark).toBeGreaterThan(0);
    expect(sceneFxAt(input(100)).dark).toBe(1);
    expect(sceneFxAt(input(101)).dark).toBeGreaterThan(0);
    const rise = sceneFxAt(input(300));
    expect(rise.lift).toBe(1);
    expect(rise.glow).toBeCloseTo(0.6);
    // a moment and a transition of the same chapter add up (strongest wins per channel)
    expect(sceneFxAt(input(305)).calm).toBe(1);
  });

  it('portal and break cover the cut around the chapter start, each in its own channel', () => {
    const chapters: FxChapter[] = [
      { startSec: 0 },
      { startSec: 100, transition: 'portal' },
      { startSec: 200, transition: 'break' },
    ];
    const at = (t: number) => sceneFxAt({ ...input(t), chapters });
    expect(at(96.9)).toEqual(NO_FX);
    expect(at(100)).toMatchObject({ portal: 1, dust: 0, dark: 0 });
    expect(at(102)).toMatchObject({ portal: expect.closeTo(0.26, 1), dust: 0 });
    expect(at(200)).toMatchObject({ dust: 1, portal: 0 });
    // rises and falls smoothly (never a flash)
    for (let t = 96; t < 104; t += 1 / 60) {
      expect(Math.abs(at(t + 1 / 60).portal - at(t).portal)).toBeLessThan(0.05);
    }
  });

  it('nothing happens without moments or transitions; the first chapter never transitions', () => {
    expect(sceneFxAt({ ...input(50), chapters: [{ startSec: 0, transition: 'dark' }] })).toEqual(
      NO_FX,
    );
    expect(sceneFxAt({ ...input(500), chapters: [] })).toEqual(NO_FX);
  });

  it('writes into a given object, so a ride allocates nothing per frame', () => {
    const out = { ...NO_FX };
    const a = sceneFxAt(input(123, clockAt(123)), out);
    expect(a).toBe(out);
    expect(out.ignite).toBe(1);
    // the next frame resets what no longer runs
    sceneFxAt(input(50), out);
    expect(out).toEqual(NO_FX);
  });

  it('a moment can fire at a second of its chapter', () => {
    const chapters: FxChapter[] = [
      { startSec: 0 },
      { startSec: 100, moments: [{ effect: 'glow', at: 30 }] },
    ];
    expect(sceneFxAt({ ...input(129), chapters }).glow).toBe(0);
    expect(sceneFxAt({ ...input(132), chapters }).glow).toBe(1);
    // a block that is not in this ride falls back to the time
    const late: FxChapter[] = [
      { startSec: 0 },
      { startSec: 100, moments: [{ effect: 'glow', block: 'zz', at: 30 }] },
    ];
    expect(sceneFxAt({ ...input(132), chapters: late }).glow).toBe(1);
  });

  it('a moment needs a part, a block or a time', () => {
    expect(themeMomentSchema.safeParse({ effect: 'glow' }).success).toBe(false);
    expect(themeMomentSchema.safeParse({ effect: 'glow', at: 12 }).success).toBe(true);
    expect(themeMomentSchema.safeParse({ effect: 'glow', block: 'x' }).success).toBe(true);
    expect(themeMomentSchema.safeParse({ effect: 'flash', block: 'x' }).success).toBe(false);
  });
});
