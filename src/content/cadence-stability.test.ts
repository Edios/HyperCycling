import { describe, expect, it } from 'vitest';
import { builtinWorkouts } from '../client/data/builtin';
import { scaleWorkout } from '../domain/scale';
import { flattenWorkout, positionOf, type Segment } from '../domain/segments';

/**
 * Owner rule (2026-12-25): the legs settle into a cadence before it moves again.
 * - Same position and (nearly) the same effort: at most one cadence change per 60 s.
 * - A short jump (held under 60 s) of 10 rpm or more must come with an effort change.
 * - A new position, or an effort change of 2 or more, may change the cadence at once; so may an
 *   effort change of 1 when the jump is 10 rpm or more (a sprint and the return from it).
 * Longer jumps at one effort (cadence drills, rides that ease down in steps) fit the first rule, so
 * no workout needs an exception; the cool-down steps of Neon Grid (80, 70, 65 rpm) last 60-90 s.
 */
const MIN_HOLD_SEC = 60;
const JUMP_RPM = 10;

type Leg = Pick<
  Segment,
  'startSec' | 'durationSec' | 'effortStart' | 'effortEnd' | 'rpm' | 'position' | 'blockId'
>;

function cadenceProblems(segs: readonly Leg[]): string[] {
  const out: string[] = [];
  let lastChangeSec = -Infinity;
  let prev: Leg | undefined;
  segs.forEach((seg, i) => {
    if (seg.rpm === undefined) return;
    const before = prev;
    prev = seg;
    if (before?.rpm === undefined || seg.rpm === before.rpm) return;
    const sinceLast = seg.startSec - lastChangeSec;
    lastChangeSec = seg.startSec;

    const jump = Math.abs(seg.rpm - before.rpm);
    const effortStep = Math.abs(seg.effortStart - before.effortEnd);
    if (positionOf(seg) !== positionOf(before) || effortStep >= 2) return;
    if (effortStep === 1 && jump >= JUMP_RPM) return;

    const where = `${seg.blockId} at ${seg.startSec} s: ${before.rpm} to ${seg.rpm} rpm`;
    if (sinceLast < MIN_HOLD_SEC) out.push(`${where}, only ${sinceLast} s after the last change`);
    if (effortStep === 0 && jump >= JUMP_RPM) {
      const next = segs.slice(i + 1).find((s) => s.rpm !== undefined && s.rpm !== seg.rpm);
      const last = segs[segs.length - 1] ?? seg;
      const heldSec = (next?.startSec ?? last.startSec + last.durationSec) - seg.startSec;
      if (heldSec < MIN_HOLD_SEC) out.push(`${where} for ${heldSec} s at the same effort`);
    }
  });
  return out;
}

/** Builds legs from [seconds, effort, rpm, standing?]. */
function legs(...rows: [number, Leg['effortStart'], number, boolean?][]): Leg[] {
  let startSec = 0;
  return rows.map(([durationSec, effort, rpm, standing], i) => {
    const leg: Leg = {
      startSec,
      durationSec,
      effortStart: effort,
      effortEnd: effort,
      rpm,
      position: standing ? 'standing' : 'seated',
      blockId: `b${i}`,
    };
    startSec += durationSec;
    return leg;
  });
}

describe('cadence stability rule', () => {
  it('flags quick changes and short jumps at one effort', () => {
    expect(cadenceProblems(legs([60, 6, 82], [30, 6, 87], [90, 6, 82]))).toHaveLength(1);
    expect(cadenceProblems(legs([60, 6, 82], [30, 7, 87], [90, 6, 82]))).toHaveLength(1);
    // Up and back down: a short jump, then a second change too soon.
    expect(cadenceProblems(legs([60, 6, 88], [15, 6, 105], [60, 6, 88]))).toHaveLength(2);
    expect(cadenceProblems(legs([60, 4, 90], [30, 4, 100]))).toHaveLength(1);
  });

  it('allows held cadences, sprints with more effort, and new positions or efforts', () => {
    expect(cadenceProblems(legs([60, 4, 80], [60, 4, 95], [60, 4, 80]))).toEqual([]);
    expect(cadenceProblems(legs([30, 6, 88], [15, 7, 105], [30, 6, 88]))).toEqual([]);
    expect(cadenceProblems(legs([30, 7, 66], [30, 7, 64, true], [30, 7, 66]))).toEqual([]);
    expect(cadenceProblems(legs([30, 4, 90], [30, 6, 87], [30, 4, 90]))).toEqual([]);
  });

  it.each(builtinWorkouts.map((w) => [w.id, w] as const))('%s keeps the rule', (_id, w) => {
    expect(cadenceProblems(flattenWorkout(w))).toEqual([]);
    for (const targetMinutes of [30, 45, 60] as const) {
      const scaled = scaleWorkout(w, { targetMinutes, difficultyPct: 0 });
      expect(cadenceProblems(flattenWorkout(scaled)), `${targetMinutes} min`).toEqual([]);
    }
  });
});
