/**
 * ERG decisions as pure functions: the target in watts for a moment of the workout, when a block is
 * a sprint (fixed resistance instead of ERG), the soft ramp for big jumps, when a new target is
 * worth writing, and the optional cadence guard. The driver in client/devices applies them.
 *
 * Owner decisions (plans/trainer-decisions.md): D2 automatic sprint mode, on by default;
 * D4 cadence guard optional, off by default; D3 (changed 26.12.2026) the FTP of the rider picked for the ride.
 */

import { DEFAULT_EFFORT_TABLE, ftpPctToEffort, type EffortTable } from './effort';
import type { Segment } from './segments';

export interface PowerRange {
  min: number;
  max: number;
  step: number;
}

/** Used when the trainer reports no range or a nonsensical one (oss-trainer-pitfalls #3). */
export const DEFAULT_POWER_RANGE: PowerRange = { min: 0, max: 1500, step: 1 };

/** The trainer's range if it makes sense, else the default. */
export function sanePowerRange(range: PowerRange | null | undefined): PowerRange {
  if (!range) return DEFAULT_POWER_RANGE;
  const { min, max, step } = range;
  const ok =
    Number.isFinite(min) &&
    Number.isFinite(max) &&
    Number.isFinite(step) &&
    min >= 0 &&
    min < max &&
    max >= 100 &&
    max <= 4000 &&
    step >= 1 &&
    step <= 50;
  return ok ? range : DEFAULT_POWER_RANGE;
}

/** ERG never asks for more than this share of FTP, whatever the block says. */
export const ERG_CAP_PCT = 200;
/** ±% intensity adjustment the rider can set during a ride. */
export const BIAS_STEP_PCT = 5;
export const BIAS_MIN_PCT = -50;
export const BIAS_MAX_PCT = 50;

export function clampBias(pct: number): number {
  return Math.min(BIAS_MAX_PCT, Math.max(BIAS_MIN_PCT, Math.round(pct)));
}

/** Nearest supported target in a range whose minimum is at or below its maximum. */
export function snapPowerWatts(watts: number, { min, max, step }: PowerRange): number {
  const lastStep = Math.floor((max - min) / step);
  const nearestStep = Math.round((watts - min) / step);
  return min + Math.min(lastStep, Math.max(0, nearestStep)) * step;
}

/** Target watts: FTP × %FTP × (1 + bias), or null when no supported target fits the cap. */
export function ergTargetWatts({
  ftp,
  ftpPct,
  biasPct = 0,
  range = DEFAULT_POWER_RANGE,
  capPct = ERG_CAP_PCT,
}: {
  ftp: number;
  ftpPct: number;
  biasPct?: number;
  range?: PowerRange;
  capPct?: number;
}): number | null {
  const raw = ((ftp * ftpPct) / 100) * (1 + clampBias(biasPct) / 100);
  const max = Math.min(range.max, (ftp * capPct) / 100);
  return max < range.min ? null : snapPowerWatts(raw, { ...range, max });
}

/**
 * Sprints ride on fixed resistance (D2, narrowed by D23): blocks that are both short (< 30 s)
 * AND hard (effort ≥ 8). Short rests (Tabata 10 s, 15/15 recoveries) stay in ERG.
 */
export const SPRINT_MAX_SEC = 30;
export const SPRINT_MIN_EFFORT = 8;
/** Resistance level for sprints, % (proposal R2, owner to confirm). */
export const SPRINT_RESISTANCE_PCT = 40;

/**
 * The measured part of an FTP test: resistance the rider sets, % of the trainer's range. It starts
 * low, so the first seconds are never a sudden load, and moves in small steps for an even pace.
 */
export const FREE_START_PCT = 30;
export const FREE_STEP_PCT = 2;

export function clampFreeResistance(pct: number): number {
  return Math.min(100, Math.max(0, Math.round(pct)));
}

/** The same setting as a road grade, for trainers without resistance levels: the start is flat. */
export function freeResistanceGrade(pct: number): number {
  return (clampFreeResistance(pct) - FREE_START_PCT) / 10;
}

export type ControlMode = 'erg' | 'resistance' | 'free';

export function isSprint(
  segment: Pick<Segment, 'durationSec' | 'effortStart' | 'effortEnd'>,
): boolean {
  return (
    segment.durationSec < SPRINT_MAX_SEC &&
    Math.max(segment.effortStart, segment.effortEnd) >= SPRINT_MIN_EFFORT
  );
}

export function controlModeFor(
  segment: Pick<Segment, 'durationSec' | 'effortStart' | 'effortEnd' | 'freeTest'>,
  sprintMode: boolean,
): ControlMode {
  if (segment.freeTest) return 'free';
  return sprintMode && isSprint(segment) ? 'resistance' : 'erg';
}

/** Jumps larger than this share of FTP are spread over RAMP_MS (knees, fewer jolts). */
export const RAMP_JUMP_FTP_SHARE = 0.3;
export const RAMP_MS = 3000;

export interface Ramp {
  fromW: number;
  toW: number;
  startMs: number;
  /** Default RAMP_MS. */
  durationMs?: number;
}

/** A ramp for a new target, or null when the jump is small enough to send at once. */
export function startRamp(
  fromW: number | null,
  toW: number,
  ftp: number,
  nowMs: number,
): Ramp | null {
  if (fromW === null || Math.abs(toW - fromW) <= RAMP_JUMP_FTP_SHARE * ftp) return null;
  return { fromW, toW, startMs: nowMs };
}

/** Entry ramp (taking control, after a pause, a reconnect or ERG back on): never a sudden load. */
export const ENTRY_RAMP_MS = 4000;
/** Without a measured power the entry ramp starts at this share of the target. */
export const ENTRY_START_SHARE = 0.5;

/**
 * Ramp for the first target after there was none: from the measured power (if any, and below the
 * target), else from half the target, over ENTRY_RAMP_MS. Null when the step is negligible.
 */
export function startEntryRamp(measuredW: number | null, toW: number, nowMs: number): Ramp | null {
  const fromW =
    measuredW !== null && measuredW > 0 ? Math.min(measuredW, toW) : toW * ENTRY_START_SHARE;
  if (toW - fromW < 10) return null;
  return { fromW: Math.round(fromW), toW, startMs: nowMs, durationMs: ENTRY_RAMP_MS };
}

export function rampValue(ramp: Ramp, nowMs: number): number {
  const k = Math.min(1, Math.max(0, (nowMs - ramp.startMs) / (ramp.durationMs ?? RAMP_MS)));
  return Math.round(ramp.fromW + (ramp.toW - ramp.fromW) * k);
}

/** At most one target write per second (the trainer answers each one). */
export const MIN_WRITE_INTERVAL_MS = 1000;

/**
 * Whether a new target should be written now: always the first one and at a block boundary,
 * otherwise only when it moved by ≥ 3 W or ≥ 1 % FTP and the last write is ≥ 1 s old.
 */
export function shouldWrite({
  lastW,
  lastAtMs,
  nextW,
  nowMs,
  ftp,
  boundary,
}: {
  lastW: number | null;
  lastAtMs: number | null;
  nextW: number;
  nowMs: number;
  ftp: number;
  boundary: boolean;
}): boolean {
  if (lastW === null || lastAtMs === null || boundary) return true;
  if (nowMs - lastAtMs < MIN_WRITE_INTERVAL_MS) return false;
  return Math.abs(nextW - lastW) >= Math.max(3, 0.01 * ftp);
}

// ---------------------------------------------------------------------------------------------
// Cadence guard (optional, off by default, D4)
// ---------------------------------------------------------------------------------------------

export const GUARD_LOW_RPM = 55;
export const GUARD_LOW_MS = 3000;
export const GUARD_RECOVER_RPM = 70;
export const GUARD_FACTOR = 0.5;
export const GUARD_RECOVER_MS = 5000;

export type GuardState =
  | { phase: 'ok' }
  | { phase: 'low'; sinceMs: number }
  | { phase: 'active' }
  | { phase: 'recovering'; sinceMs: number };

export const GUARD_IDLE: GuardState = { phase: 'ok' };

/** Next guard state from the latest cadence (null = no data: the state is kept). */
export function stepGuard(state: GuardState, rpm: number | null, nowMs: number): GuardState {
  if (rpm === null) return state;
  switch (state.phase) {
    case 'ok':
      return rpm < GUARD_LOW_RPM ? { phase: 'low', sinceMs: nowMs } : state;
    case 'low':
      if (rpm >= GUARD_LOW_RPM) return GUARD_IDLE;
      return nowMs - state.sinceMs >= GUARD_LOW_MS ? { phase: 'active' } : state;
    case 'active':
      return rpm > GUARD_RECOVER_RPM ? { phase: 'recovering', sinceMs: nowMs } : state;
    case 'recovering':
      if (rpm < GUARD_LOW_RPM) return { phase: 'active' };
      return nowMs - state.sinceMs >= GUARD_RECOVER_MS ? GUARD_IDLE : state;
  }
}

/** Multiplier for the target: 1, 0.5 while active, ramping back to 1 while recovering. */
export function guardFactor(state: GuardState, nowMs: number): number {
  if (state.phase === 'active') return GUARD_FACTOR;
  if (state.phase === 'recovering') {
    const k = Math.min(1, Math.max(0, (nowMs - state.sinceMs) / GUARD_RECOVER_MS));
    return GUARD_FACTOR + (1 - GUARD_FACTOR) * k;
  }
  return 1;
}

/**
 * Ring level (0..10) for a power: the effort level whose %FTP is nearest, 0 for no power.
 * Trainer mode fills the ring to this level in the usual zone colours (owner decision D13).
 */
export function powerLevel(
  watts: number | null,
  ftp: number,
  table: EffortTable = DEFAULT_EFFORT_TABLE,
): number {
  if (watts === null || !(watts > 0) || !(ftp > 0)) return 0;
  return ftpPctToEffort((watts / ftp) * 100, table);
}
