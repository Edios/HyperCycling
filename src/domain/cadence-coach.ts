/**
 * Cadence coach ("Trener kadencji"): workouts judged by cadence. The ride is scored by "rhythm":
 * the share of the scored seconds in which the rider's cadence was within a few rpm of the block's
 * target, plus the longest unbroken run of such seconds. One pure tracker serves the live readout
 * and the summary, so the number seen during the ride is the number shown afterwards.
 *
 * Fairness rules (kept simple so they can be explained in one line):
 * - only blocks with a target cadence are scored;
 * - no reading is not a miss but it is not a hit either: the second is not scored and ends the streak
 *   (no signal is not zero, as everywhere in the ride record);
 * - after the target changes the rider gets `RHYTHM_SETTLE_SEC` to find the new tempo: a hit counts,
 *   a miss is simply not scored and does not break the streak.
 */

import type { RideRecord } from './ride';
import type { Segment } from './segments';
import type { Workout } from './workout';

/** The tag that marks a workout as a cadence-coach workout (judged by cadence). */
export const CADENCE_COACH_TAG = 'cadence-coach';

/** A second is in the band when the cadence is within this many rpm of the target. */
export const RHYTHM_BAND_RPM = 3;

/** Seconds after a change of target in which a miss is not held against the rider. */
export const RHYTHM_SETTLE_SEC = 5;

export function isCadenceCoach(workout: Pick<Workout, 'tags'>): boolean {
  // Guarded: a workout stored or built without tags must not break the training screen.
  return workout.tags?.includes(CADENCE_COACH_TAG) === true;
}

export interface RhythmState {
  /** Seconds that counted (a target, a reading, and not a forgiven miss). */
  scoredSec: number;
  inBandSec: number;
  /** Share of scored seconds in the band, 0..100; null before anything was scored. */
  pct: number | null;
  /** The current run of seconds in the band. */
  streakSec: number;
  bestStreakSec: number;
  /** The last second: in the band, out of it, or not judged (no target, no reading, settling). */
  last: 'in' | 'out' | 'none';
}

export interface RhythmTracker {
  /** One second of riding: the cadence reading (null = none) and the block's target cadence. */
  push(rpm: number | null, target: number | undefined): RhythmState;
  state(): RhythmState;
  reset(): void;
}

const EMPTY: RhythmState = {
  scoredSec: 0,
  inBandSec: 0,
  pct: null,
  streakSec: 0,
  bestStreakSec: 0,
  last: 'none',
};

export function createRhythmTracker(): RhythmTracker {
  let s: RhythmState = EMPTY;
  let target: number | undefined;
  let settleLeft = 0;
  const done = (next: Omit<RhythmState, 'pct'>): RhythmState => {
    s = {
      ...next,
      pct: next.scoredSec > 0 ? Math.round((next.inBandSec / next.scoredSec) * 100) : null,
    };
    return s;
  };
  return {
    push(rpm, newTarget) {
      if (newTarget !== target) {
        settleLeft = newTarget === undefined ? 0 : RHYTHM_SETTLE_SEC;
        target = newTarget;
      }
      const settling = settleLeft > 0;
      if (settling) settleLeft -= 1;
      if (newTarget === undefined) return done({ ...s, streakSec: 0, last: 'none' });
      if (rpm === null || !Number.isFinite(rpm)) return done({ ...s, streakSec: 0, last: 'none' });
      if (Math.abs(rpm - newTarget) <= RHYTHM_BAND_RPM) {
        const streakSec = s.streakSec + 1;
        return done({
          scoredSec: s.scoredSec + 1,
          inBandSec: s.inBandSec + 1,
          streakSec,
          bestStreakSec: Math.max(s.bestStreakSec, streakSec),
          last: 'in',
        });
      }
      // A miss while settling on a new target is forgiven: not scored, the streak is kept.
      if (settling) return done({ ...s, last: 'none' });
      return done({ ...s, scoredSec: s.scoredSec + 1, streakSec: 0, last: 'out' });
    },
    state: () => s,
    reset() {
      s = EMPTY;
      target = undefined;
      settleLeft = 0;
    },
  };
}

/** One second of the rhythm chart: the cadence ridden and the block's target (null = none). */
export interface RhythmPoint {
  cadence: number | null;
  target: number | null;
}

export interface RhythmResult extends RhythmState {
  /** True when the ride has no cadence reading at all (no trainer, no sensor): nothing to judge. */
  noSensor: boolean;
  /** Every second of the ride, for the chart. */
  points: RhythmPoint[];
}

/** The rhythm of a recorded ride, from its samples and the workout's segments (target per block). */
export function rhythmOfRide(ride: RideRecord, segments: readonly Segment[]): RhythmResult {
  const { cadence, segmentIndex } = ride.samples;
  const tracker = createRhythmTracker();
  const points: RhythmPoint[] = [];
  let any = false;
  for (let i = 0; i < cadence.length; i++) {
    const rpm = cadence[i] ?? null;
    if (rpm !== null) any = true;
    const target = segments[segmentIndex[i] ?? -1]?.rpm;
    tracker.push(rpm, target);
    points.push({ cadence: rpm, target: target ?? null });
  }
  return { ...tracker.state(), noSensor: !any, points };
}
