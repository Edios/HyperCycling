import { describe, expect, it } from 'vitest';
import {
  ALL_LAYERS,
  lightBarDepths,
  MAX_TINT,
  MAX_WIDTH_AMP,
  roadHalfAt,
  roadStateAt,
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
    expect([intro.barsEvery, chorus.barsEvery, drop.barsEvery]).toEqual([0, 2, 1]);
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
});
