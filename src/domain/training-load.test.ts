import { describe, expect, it } from 'vitest';
import { flattenWorkout } from './segments';
import { trainingLoad } from './training-load';
import type { Block, Workout } from './workout';

const workout = (blocks: Block[], id = 'w'): Workout => ({
  id,
  name: 'W',
  description: '',
  category: 'freestyle',
  tags: [],
  source: { kind: 'user' },
  blocks,
  musicCues: [],
  fallbackPlaylist: [],
  schemaVersion: 1,
  updatedAt: '2027-01-02T10:00:00.000Z',
});
const steady = (id: string, durationSec: number, ftpPct: number): Block => ({
  kind: 'steady',
  id,
  durationSec,
  intensity: { ftpPct },
});
const loadOf = (w: Workout) => trainingLoad(flattenWorkout(w));

describe('trainingLoad', () => {
  it('gives 100 for one hour at FTP', () => {
    expect(loadOf(workout([steady('a', 3600, 100)]))).toEqual({ value: 100, complete: true });
  });

  it('grows with time and with the square of the effort', () => {
    expect(loadOf(workout([steady('a', 7200, 100)]))?.value).toBe(200);
    expect(loadOf(workout([steady('a', 3600, 92)]))?.value).toBe(85);
    expect(loadOf(workout([steady('a', 3600, 50)]))?.value).toBe(25);
  });

  it('rounds an exact half up', () => {
    expect(loadOf(workout([steady('a', 1800, 70)]))?.value).toBe(25); // 24.5
  });

  it('integrates a ramp, the same up and down', () => {
    const ramp = (from: number, to: number): Workout =>
      workout([
        { kind: 'ramp', id: 'r', durationSec: 3600, from: { ftpPct: from }, to: { ftpPct: to } },
      ]);
    // (0.25 + 0.5 + 1) / 3 = 0.583; the middle of the ramp, 75 %, would give 56.
    expect(loadOf(ramp(50, 100))?.value).toBe(58);
    expect(loadOf(ramp(100, 50))?.value).toBe(58);
  });

  it('counts every repetition, and intervals for more than an even ride of the same average', () => {
    const intervals = workout([
      {
        kind: 'repeat',
        id: 'set',
        times: 10,
        blocks: [
          { kind: 'steady', id: 'on', durationSec: 180, intensity: { ftpPct: 110 } },
          { kind: 'steady', id: 'off', durationSec: 180, intensity: { ftpPct: 50 } },
        ],
      },
    ]);
    expect(loadOf(intervals)?.value).toBe(73);
    expect(loadOf(workout([steady('a', 3600, 80)]))?.value).toBe(64);
  });

  it('uses the effort table when a block has only an effort', () => {
    const w = workout([{ kind: 'steady', id: 'a', durationSec: 3600, intensity: { effort: 8 } }]);
    expect(loadOf(w)?.value).toBe(100);
  });

  it('leaves the free part of an FTP test out and says so', () => {
    const blocks = [
      steady('warm', 1800, 60),
      steady('ft2x-main', 1200, 100),
      steady('cool', 1800, 60),
    ];
    expect(loadOf(workout(blocks, 'ftp-test-20'))).toEqual({ value: 36, complete: false });
  });

  it('is undefined without any countable time', () => {
    expect(loadOf(workout([]))).toBeUndefined();
    expect(loadOf(workout([steady('ft2x-main', 1200, 100)], 'ftp-test-20'))).toBeUndefined();
  });

  it('is the same on a bike that steps through a ramp', () => {
    const w = workout([
      { kind: 'ramp', id: 'r', durationSec: 1800, from: { ftpPct: 40 }, to: { ftpPct: 110 } },
    ]);
    expect(trainingLoad(flattenWorkout(w, undefined, 'knobPower'))).toEqual(loadOf(w));
  });
});
