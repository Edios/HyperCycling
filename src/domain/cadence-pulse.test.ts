import { describe, expect, it } from 'vitest';
import { cadenceTurns, songFitsCadence } from './cadence-pulse';

describe('cadence pulse', () => {
  it('runs at the target cadence from the block start without a song', () => {
    expect(cadenceTurns(90, 0)).toBe(0);
    // 90 rpm = 1.5 turns a second: after 2 s, three whole turns.
    expect(cadenceTurns(90, 2)).toBeCloseTo(3);
    expect(cadenceTurns(60, 0.5)).toBeCloseTo(0.5);
  });

  it('has no pulse without a target cadence', () => {
    expect(cadenceTurns(undefined, 3)).toBeNull();
    expect(cadenceTurns(0, 3)).toBeNull();
    expect(cadenceTurns(Number.NaN, 3)).toBeNull();
  });

  it('takes a song that fits 1:1 or 2x within 3 %, not others', () => {
    expect(songFitsCadence(90, 90)).toBe(true);
    expect(songFitsCadence(92.5, 90)).toBe(true); // +2.8 %
    expect(songFitsCadence(174, 87)).toBe(true); // 2x
    expect(songFitsCadence(172, 85)).toBe(true); // 2x, +1.2 %
    expect(songFitsCadence(176, 85)).toBe(false); // 2x, +3.5 %
  });

  it('rejects a song more than 3 % off or at another ratio', () => {
    expect(songFitsCadence(95, 90)).toBe(false); // +5.6 %
    expect(songFitsCadence(128, 90)).toBe(false);
    expect(songFitsCadence(45, 90)).toBe(false); // half time is not a crank turn per beat
  });

  it('with a fitting song: the tempo stays the cadence, the phase starts on the nearest beat', () => {
    // 92 BPM song (beat 0.652 s), bar line at 1.0 s; ride at 90 rpm (turn 0.667 s).
    const song = { bpm: 92, downbeatSec: 1, songSec: 0 };
    // The block started at song second 20.3: (20.3 - 1) / 0.6522 = 29.59 beats, so the nearest
    // beat is beat 30, at 20.565 s.
    const startSong = 20.3;
    const anchor = 1 + 30 * (60 / 92);
    for (const elapsed of [0.5, 3, 10]) {
      const turns = cadenceTurns(90, elapsed, { ...song, songSec: startSong + elapsed })!;
      expect(turns).toBeCloseTo((startSong + elapsed - anchor) * 1.5, 6);
    }
    // Exact cadence: two moments one second apart are 1.5 turns apart.
    const a = cadenceTurns(90, 4, { ...song, songSec: startSong + 4 })!;
    const b = cadenceTurns(90, 5, { ...song, songSec: startSong + 5 })!;
    expect(b - a).toBeCloseTo(1.5, 9);
  });

  it('a song that does not fit leaves the pulse on the block start', () => {
    const turns = cadenceTurns(90, 2, { bpm: 128, downbeatSec: 0.3, songSec: 50 });
    expect(turns).toBeCloseTo(3);
  });
});
