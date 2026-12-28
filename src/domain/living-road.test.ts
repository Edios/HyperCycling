import { describe, expect, it } from 'vitest';
import {
  ALL_LAYERS,
  lightBarDepths,
  MAX_TINT,
  MAX_WIDTH_AMP,
  MAX_BARS_HZ,
  roadHalfAt,
  roadStateAt,
  roadVariantSchema,
  type RoadVariant,
  type RoadInput,
} from './living-road';
import { musicClockAt } from './music-clock';
import type { TrackChoreo } from './workout';

// 120 BPM: a beat every 0.5 s, a bar every 2 s; a drop from 10 s, a chorus from 20 s.
const SONG: TrackChoreo = {
  bpm: 120,
  downbeatSec: 0,
  beatsPerBar: 4,
  marks: [
    { t: 0, kind: 'intro' },
    { t: 10, kind: 'drop' },
    { t: 20, kind: 'chorus' },
  ],
};
const at = (songSec: number, over: Partial<RoadInput> = {}) =>
  roadStateAt({
    layers: ALL_LAYERS,
    music: musicClockAt(SONG, songSec),
    workoutSec: 0,
    rpm: 90,
    effort: 0.6,
    ...over,
  });

describe('living road', () => {
  it('a drop is wider, more tinted and has bars on every beat; an intro is calm with none', () => {
    const intro = at(4);
    const drop = at(12);
    const chorus = at(22);
    expect(drop.energy).toBeGreaterThan(intro.energy);
    expect(drop.widthAmp).toBeGreaterThan(intro.widthAmp);
    expect(drop.widthAmp).toBeLessThanOrEqual(MAX_WIDTH_AMP);
    expect(drop.tint).toBeGreaterThan(intro.tint);
    expect(drop.tint).toBeLessThanOrEqual(MAX_TINT);
    expect([intro.barsEvery, chorus.barsEvery, drop.barsEvery]).toEqual([0, 2, 2]);
  });

  it('light bars never come faster than 1.5 a second, whatever the song tempo', () => {
    for (const bpm of [70, 91, 105, 126, 140, 174, 200]) {
      const grid: TrackChoreo = { ...SONG, bpm };
      for (const part of ['chorus', 'drop'] as const) {
        const s = roadStateAt({
          layers: { ...ALL_LAYERS, part },
          music: musicClockAt(grid, 5),
          workoutSec: 0,
          rpm: 90,
          effort: 1,
        });
        expect(s.barsEvery, `${bpm} ${part}`).toBeGreaterThan(0);
        expect(bpm / 60 / s.barsEvery, `${bpm} ${part}`).toBeLessThanOrEqual(MAX_BARS_HZ + 1e-9);
      }
    }
    // a slow song still gets a bar on every beat of a drop
    const slow = roadStateAt({
      layers: { ...ALL_LAYERS, part: 'drop' },
      music: musicClockAt({ ...SONG, bpm: 85 }, 5),
      workoutSec: 0,
      rpm: 90,
      effort: 1,
    });
    expect(slow.barsEvery).toBe(1);
  });

  it('writes into a given state, so a ride allocates nothing per frame', () => {
    const out = at(12);
    const again = roadStateAt(
      { layers: ALL_LAYERS, music: musicClockAt(SONG, 4), workoutSec: 0, rpm: 90, effort: 0.6 },
      out,
    );
    expect(again).toBe(out);
    expect(out.barsEvery).toBe(0); // the intro: no bars any more
  });

  it('the widest swell reaches the rider exactly on the bar line', () => {
    const speed = 20;
    const base = 5.4;
    const onBar = at(12);
    expect(roadHalfAt(0, onBar, base, speed)).toBeCloseTo(base * (1 + onBar.widthAmp));
    const half = at(13); // half a bar later: the narrowest part is at the rider
    expect(roadHalfAt(0, half, base, speed)).toBeCloseTo(base * (1 - half.widthAmp));
    // and the swell that was a bar ahead has come half the way (it moves with the road)
    expect(roadHalfAt(speed * 1, half, base, speed)).toBeCloseTo(base * (1 + half.widthAmp));
  });

  it('light bars reach the rider on their beats, every other beat from the bar line on a chorus', () => {
    const out = new Float32Array(16);
    const s = at(21.25); // chorus, half way through beat 2 of bar 10
    const n = lightBarDepths(s, 20, 60, out);
    const depths = [...out.slice(0, n)];
    // next beats at 21.5 (beat 3 of the bar: skipped), 22.0 (bar line: bar), 22.5 (skip), 23.0 (bar)
    expect(depths[0]).toBeCloseTo(20 * 0.75);
    expect(depths[1]).toBeCloseTo(20 * 1.75);
    expect(depths.every((d) => d <= 60)).toBe(true);
    expect(lightBarDepths(at(4), 20, 60, out)).toBe(0);
  });

  it('leaves the depth buffer untouched if the next beat cannot be placed', () => {
    const out = new Float32Array([42, 42]);
    const invalid = { ...at(12), nextBeatInBar: NaN, nextBeatSec: NaN };
    expect(lightBarDepths(invalid, 20, 60, out)).toBe(0);
    expect([...out]).toEqual([42, 42]);
  });

  it('without a song it follows the cadence and the effort; hard blocks get bars', () => {
    const easy = roadStateAt({ layers: ALL_LAYERS, workoutSec: 30, rpm: 90, effort: 0.3 });
    const hard = roadStateAt({ layers: ALL_LAYERS, workoutSec: 30, rpm: 100, effort: 0.9 });
    expect(easy.beatSec).toBeCloseTo(60 / 90);
    expect(easy.barsEvery).toBe(0);
    expect(hard.barsEvery).toBe(2);
    expect(hard.widthAmp).toBeGreaterThan(easy.widthAmp);
  });

  it('each layer switches off on its own; reduced motion keeps only the colour', () => {
    const none = at(12, { layers: { width: false, colour: false, bars: false } });
    expect([none.widthAmp, none.tint, none.barsEvery]).toEqual([0, 0, 0]);
    expect(roadHalfAt(10, none, 5.4, 20)).toBe(5.4);
    const still = at(12, { reducedMotion: true });
    expect([still.widthAmp, still.barsEvery]).toEqual([0, 0]);
    expect(still.tint).toBeGreaterThan(0);
    // the preview can play a part without a song
    const forced = roadStateAt({
      layers: { ...ALL_LAYERS, part: 'drop' },
      workoutSec: 0,
      rpm: 90,
      effort: 0.5,
    });
    expect(forced.barsEvery).toBe(1);
  });

  it('the looks: classic keeps the look colour, the others bring their own, never a zone hue', () => {
    const state = (variant: RoadVariant, songSec: number) => at(songSec, { variant });
    expect(state('classic', 12).accentMix).toBe(0);
    // palette: a colour per part, cool or violet, not yellow, orange or red
    for (const sec of [4, 12, 22]) {
      const s = state('palette', sec);
      expect(s.accentMix).toBe(1);
      expect(s.accentB, `${sec}`).toBeGreaterThan(s.accentR);
    }
    expect(state('palette', 12)).not.toMatchObject({ accentR: state('palette', 4).accentR });
    // aurora drifts bar by bar and stays between teal and violet
    const seen = new Set<string>();
    for (let t = 0; t < 40; t += 2) {
      const s = state('aurora', 5 + t / 2);
      seen.add(s.accentR.toFixed(2));
      expect(s.accentB).toBeGreaterThan(s.accentR * 0.6);
      expect(s.accentR).toBeLessThan(0.95);
    }
    expect(seen.size).toBeGreaterThan(3);
    // chevron uses the palette colours; without a song the effort picks easy = verse, hard = chorus
    expect(state('chevron', 12)).toMatchObject({
      accentR: state('palette', 12).accentR,
      variant: 'chevron',
    });
    const easy = roadStateAt({
      layers: ALL_LAYERS,
      variant: 'palette',
      workoutSec: 0,
      rpm: 90,
      effort: 0.2,
    });
    const hard = roadStateAt({
      layers: ALL_LAYERS,
      variant: 'palette',
      workoutSec: 0,
      rpm: 90,
      effort: 1,
    });
    expect(easy.accentG).toBeGreaterThan(easy.accentR);
    expect(hard.accentG).not.toBe(easy.accentG);
  });

  it('an unknown look from a newer file is no look', () => {
    expect(roadVariantSchema.parse('aurora')).toBe('aurora');
    expect(roadVariantSchema.parse('lava')).toBeUndefined();
  });
});
