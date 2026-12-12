import { describe, expect, it } from 'vitest';
import {
  createRhythmTracker,
  isCadenceCoach,
  RHYTHM_BAND_RPM,
  RHYTHM_SETTLE_SEC,
  rhythmOfRide,
} from './cadence-coach';
import type { RideRecord } from './ride';
import type { Segment } from './segments';

const feed = (rpms: (number | null)[], target: number | undefined) => {
  const t = createRhythmTracker();
  for (const r of rpms) t.push(r, target);
  return t.state();
};

describe('rhythm tracker', () => {
  it('starts empty: nothing scored, no percentage', () => {
    const s = createRhythmTracker().state();
    expect(s.pct).toBeNull();
    expect(s.scoredSec).toBe(0);
  });

  it('counts seconds within the band as hits and builds a streak', () => {
    const s = feed(Array(10).fill(90 + RHYTHM_BAND_RPM), 90);
    expect(s.inBandSec).toBe(10);
    expect(s.pct).toBe(100);
    expect(s.streakSec).toBe(10);
    expect(s.bestStreakSec).toBe(10);
  });

  it('a miss after the settling time scores against the rider and ends the streak', () => {
    const rpms = [...Array(RHYTHM_SETTLE_SEC).fill(90), ...Array(10).fill(90), 100, 90, 90];
    const s = feed(rpms, 90);
    expect(s.bestStreakSec).toBe(RHYTHM_SETTLE_SEC + 10);
    expect(s.streakSec).toBe(2);
    expect(s.scoredSec).toBe(rpms.length);
    expect(s.inBandSec).toBe(rpms.length - 1);
    expect(s.pct).toBe(Math.round(((rpms.length - 1) / rpms.length) * 100));
  });

  it('the band edge is a hit, one rpm beyond it is a miss', () => {
    const t = createRhythmTracker();
    for (let i = 0; i < RHYTHM_SETTLE_SEC; i++) t.push(90, 90);
    expect(t.push(90 - RHYTHM_BAND_RPM, 90).last).toBe('in');
    expect(t.push(90 + RHYTHM_BAND_RPM + 1, 90).last).toBe('out');
  });

  it('forgives misses while settling on a new target and keeps the streak', () => {
    const t = createRhythmTracker();
    for (let i = 0; i < 20; i++) t.push(90, 90);
    // The target jumps to 100 and the rider is still at 90 for the settling time.
    for (let i = 0; i < RHYTHM_SETTLE_SEC; i++) {
      const s = t.push(90, 100);
      expect(s.last).toBe('none');
      expect(s.streakSec).toBe(20);
    }
    expect(t.state().scoredSec).toBe(20);
    // Still wrong afterwards: now it counts.
    expect(t.push(90, 100).last).toBe('out');
    expect(t.state().streakSec).toBe(0);
    expect(t.state().bestStreakSec).toBe(20);
  });

  it('hits while settling count in full', () => {
    const t = createRhythmTracker();
    t.push(90, 90);
    const s = t.push(100, 100);
    expect(s.last).toBe('in');
    expect(s.scoredSec).toBe(2);
  });

  it('no reading is not scored and ends the streak', () => {
    const t = createRhythmTracker();
    for (let i = 0; i < 8; i++) t.push(90, 90);
    const s = t.push(null, 90);
    expect(s.last).toBe('none');
    expect(s.streakSec).toBe(0);
    expect(s.scoredSec).toBe(8);
    expect(s.bestStreakSec).toBe(8);
  });

  it('a block without a target cadence is not scored', () => {
    const s = feed([90, 90, 90], undefined);
    expect(s.scoredSec).toBe(0);
    expect(s.pct).toBeNull();
  });

  it('reset clears everything', () => {
    const t = createRhythmTracker();
    for (let i = 0; i < 6; i++) t.push(90, 90);
    t.reset();
    expect(t.state().scoredSec).toBe(0);
    expect(t.push(90, 90).streakSec).toBe(1);
  });
});

describe('isCadenceCoach', () => {
  it('goes by the tag', () => {
    expect(isCadenceCoach({ tags: ['cadence', 'cadence-coach'] })).toBe(true);
    expect(isCadenceCoach({ tags: ['cadence'] })).toBe(false);
  });
});

const segment = (index: number, rpm?: number): Segment =>
  ({ index, startSec: index * 10, durationSec: 10, rpm }) as Segment;

function ride(cadence: (number | null)[], segmentIndex: number[]): RideRecord {
  const n = cadence.length;
  return {
    samples: {
      timeMs: cadence.map((_, i) => i * 1000),
      power: Array(n).fill(null),
      cadence,
      heartRate: Array(n).fill(null),
      targetW: Array(n).fill(null),
      segmentIndex,
    },
  } as unknown as RideRecord;
}

describe('rhythmOfRide', () => {
  it('scores each second against the target of its segment', () => {
    const cadence = [...Array(10).fill(90), ...Array(10).fill(100)];
    const idx = [...Array(10).fill(0), ...Array(10).fill(1)];
    const r = rhythmOfRide(ride(cadence, idx), [segment(0, 90), segment(1, 100)]);
    expect(r.noSensor).toBe(false);
    expect(r.pct).toBe(100);
    expect(r.bestStreakSec).toBe(20);
    expect(r.points).toHaveLength(20);
    expect(r.points[12]).toEqual({ cadence: 100, target: 100 });
  });

  it('reports no sensor when the ride has no cadence reading', () => {
    const r = rhythmOfRide(ride(Array(15).fill(null), Array(15).fill(0)), [segment(0, 90)]);
    expect(r.noSensor).toBe(true);
    expect(r.pct).toBeNull();
  });

  it('treats a segment index outside the workout as no target', () => {
    const r = rhythmOfRide(ride([90, 90], [5, 5]), [segment(0, 90)]);
    expect(r.scoredSec).toBe(0);
    expect(r.points[0]?.target).toBeNull();
  });
});
