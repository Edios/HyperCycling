/**
 * A pretend rider for the simulated devices of test mode: cadence close to the block's target and
 * a heart rate that drifts towards what the effort asks for. Pure functions of the current block,
 * so the simulators stay deterministic enough to read on screen.
 */

/** What the simulators need to know about the moment of the ride. */
export interface RideMoment {
  /** The block's target cadence, when it has one. */
  rpm?: number | undefined;
  /** Effort 1-10 of the block (its start for a ramp); undefined before and after a ride. */
  effort?: number | undefined;
  /** True while the ride clock runs (not paused, not finished). */
  riding: boolean;
}

export const RESTING_BPM = 72;
const FREE_RPM = 85;

/** Cadence for the moment: the target with a small wobble, nothing while the rider stands still. */
export function cadenceAt(moment: RideMoment, tMs: number): number {
  if (!moment.riding) return 0;
  const target = moment.rpm ?? FREE_RPM;
  return Math.max(0, Math.round(target + 2.5 * Math.sin(tMs / 1700)));
}

/** The heart rate the effort settles at: 95 bpm at effort 1 up to 185 at effort 10. */
export function steadyBpm(effort: number | undefined): number {
  if (effort === undefined) return RESTING_BPM + 18;
  const e = Math.min(10, Math.max(1, effort));
  return Math.round(95 + (e - 1) * 10);
}

/**
 * One step of the heart rate towards the steady value (a lag of about 20 s), from `bpm` after `dtMs`.
 * At rest it falls back towards the resting rate.
 */
export function nextBpm(bpm: number, moment: RideMoment, dtMs: number): number {
  const target = moment.riding ? steadyBpm(moment.effort) : RESTING_BPM;
  const k = 1 - Math.exp(-Math.max(0, dtMs) / 20_000);
  return bpm + (target - bpm) * k;
}
