import { chevronsFor } from '../../../domain/desert-world';
import { ANNOUNCE_TAIL_SEC, MAX_ROLL_DEG, type PlanAnnounce } from '../../../domain/director';

/** Pure helpers for a director script in the Scenes world (no three.js), unit tested. */

const RAD = Math.PI / 180;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Groups of road marks from the start of an announced effort on, and the space between them. */
export const MARK_GROUPS = 4;
export const MARK_GROUP_EVERY = 30;
/** Space between the marks of one group. */
export const MARK_STEP = 5;
/** chevronsFor gives at most 5 marks to a group. */
export const MAX_ROAD_MARKS = MARK_GROUPS * 5;

/** Bank into a bend plus the script's roll (degrees), radians, inside the comfort limit. */
export function directedRoll(bank: number, rollDeg: number): number {
  const max = MAX_ROLL_DEG * RAD;
  return Math.min(max, Math.max(-max, bank - rollDeg * RAD));
}

/** How much smaller things look at a vertical field of view of `fov` than at `base` (degrees). */
export function fovShrink(base: number, fov: number): number {
  return Math.tan((base * RAD) / 2) / Math.tan((fov * RAD) / 2);
}

/** An announcement comes in over a second and is gone at the end of its tail. */
export function announceFade(a: PlanAnnounce, sec: number): number {
  return clamp01(sec - a.fromSec) * clamp01(a.atSec + ANNOUNCE_TAIL_SEC - sec);
}

/**
 * How far a mark's far side is lifted, radians: flat under the rider and raised far away, where a
 * flat mark would be thinner than a pixel.
 */
export function markTilt(depth: number): number {
  return 0.45 * clamp01((depth - 12) / 50);
}

/**
 * Depths of the marks on the road of an announced effort: groups from `start` (its depth) on, more
 * marks in a group for a harder effort. Writes the ones ahead of the rider, returns how many.
 */
export function roadMarkDepths(start: number, effort: number, out: Float32Array): number {
  const perGroup = chevronsFor(effort);
  let n = 0;
  for (let g = 0; g < MARK_GROUPS; g++) {
    for (let c = 0; c < perGroup && n < out.length; c++) {
      const d = start + g * MARK_GROUP_EVERY + c * MARK_STEP;
      if (d > 0) out[n++] = d;
    }
  }
  return n;
}
