import {
  canCountFreestyle,
  nextSession,
  EASY_RIDE_ID,
  suggestCountTowardPlan,
  type Plan,
  type PlanProgress,
  type PlanSlot,
} from '../../domain/plan';
import { FTP_TESTS, ftpEstimate, isValidFtp, type FtpTestKind } from '../../domain/ftp-test';
import { playerSchema, withRealFtp, type Player } from '../../domain/player';
import { flattenWorkout } from '../../domain/segments';
import type { EffortTable } from '../../domain/effort';
import type { LastResult } from '../training/last-result';
import { resolveChapters, type Experience } from '../../domain/experience';
import type { Workout } from '../../domain/workout';

/** Where a counted ride would be recorded, and whether the toggle starts on. */
export interface CountTarget {
  plan: Plan;
  week: number;
  slot: PlanSlot;
  defaultOn: boolean;
}

export function totalOf(result: LastResult, table?: EffortTable): number {
  return flattenWorkout(result.workout, table).reduce((s, x) => s + x.durationSec, 0);
}

/**
 * Plan slot this ride can count toward, or undefined (toggle hidden). A ride started from a plan
 * always can; a freestyle workout ridden on its own only when the open week has a free freestyle
 * slot. Progres workouts count only when started from the plan. The plan's optional easy ride does
 * not tick the freestyle session off by itself: the rider can still switch it on.
 */
export function countTarget(
  result: LastResult,
  plan: Plan | undefined,
  progress: PlanProgress | undefined,
  totalSec: number,
): CountTarget | undefined {
  if (!plan || !progress) return undefined;
  if (result.riddenSec < MIN_COUNT_SEC) return undefined;
  const defaultOn = suggestCountTowardPlan(result.riddenSec, totalSec);
  if (result.plan) {
    return plan.id === result.plan.planId
      ? { plan, week: result.plan.week, slot: result.plan.slot, defaultOn }
      : undefined;
  }
  if (result.workout.category !== 'freestyle') return undefined;
  const open = canCountFreestyle(plan, progress);
  return open
    ? {
        plan,
        week: open.week,
        slot: 'freestyle',
        defaultOn: defaultOn && result.workout.id !== EASY_RIDE_ID,
      }
    : undefined;
}

/**
 * Pass through a looping plan the ride belongs to: the one it was started in, else the pass the
 * plan is currently in (1 for non-looping plans).
 */
export function entryCycle(result: LastResult, plan: Plan, progress: PlanProgress): number {
  return result.plan?.cycle ?? nextSession(plan, progress)?.cycle ?? 1;
}

/**
 * FTP proposed from what the rider typed after an FTP test (one value for ramp and 20-minute,
 * two for 2 x 8). Undefined unless every entry is a positive whole number. Uses the shared
 * formula, so the range check stays with `withFtp`.
 */
export function proposeFtp(kind: FtpTestKind, entries: readonly string[]): number | undefined {
  const watts: number[] = [];
  for (const entry of entries) {
    const trimmed = entry.trim();
    if (!/^\d+$/.test(trimmed)) return undefined;
    const n = Number(trimmed);
    if (!Number.isSafeInteger(n) || n <= 0) return undefined;
    watts.push(n);
  }
  return ftpEstimate(kind, watts);
}

/** A ride shorter than this is never credited to a plan. */
export const MIN_COUNT_SEC = 120;

/** The numbers behind the proposal, ready for "FTP = {expr} × {factor} = {ftp} W". */
export function ftpFormulaParts(
  kind: FtpTestKind,
  entries: readonly string[],
): { expr: string; factor: number; ftp: number } | undefined {
  const ftp = proposeFtp(kind, entries);
  if (ftp === undefined) return undefined;
  const nums = entries.map((e) => Number(e.trim()));
  const expr = nums.length === 1 ? String(nums[0]) : `(${nums.join(' + ')}) / ${nums.length}`;
  return { expr, factor: FTP_TESTS[kind].factor, ftp };
}

/** True when the proposal cannot be stored as a player FTP (50-600 whole watts). */
export function ftpOutOfRange(ftp: number): boolean {
  return !isValidFtp(ftp);
}

/**
 * Whose FTP a test result is: the rider of the ride; in a group the one on the trainer (the first)
 * when it measured the power, else "me" if they rode; "me" when nobody was picked. Undefined: ask.
 */
export function testRiderOf(
  result: Pick<LastResult, 'players' | 'ride'>,
  stored: readonly Player[],
): Player | undefined {
  const [first, ...others] = result.players;
  const me = stored.find((p) => p.isMe);
  if (!first) return me;
  const measured = result.ride?.samples.power.some((w) => w !== null) ?? false;
  if (others.length === 0 || measured) return stored.find((p) => p.id === first.id);
  return me && result.players.some((p) => p.id === me.id) ? me : undefined;
}

/** The player with the new FTP, or undefined when the schema rejects it (50-600 whole watts). */
export function withFtp(player: Player, ftp: number): Player | undefined {
  const r = playerSchema.safeParse(withRealFtp(player, ftp));
  return r.success ? r.data : undefined;
}

export function setupPath(
  result: Pick<LastResult, 'workout' | 'plan' | 'experienceId' | 'extraOf'>,
): string {
  const base = `/setup/${encodeURIComponent(result.workout.id)}`;
  const p = result.plan;
  if (!p) {
    if (result.extraOf) return `${base}?extra=${encodeURIComponent(result.extraOf)}`;
    return result.experienceId ? `${base}?exp=${encodeURIComponent(result.experienceId)}` : base;
  }
  const cycle = p.cycle !== undefined && p.cycle > 1 ? `&cycle=${p.cycle}` : '';
  return `${base}?plan=${encodeURIComponent(p.planId)}&week=${p.week}&slot=${p.slot}${cycle}`;
}

/** Chapters of an Experience the rider reached (a chapter counts once the ride got to its first second). */
export function reachedChapters(
  experience: Experience,
  workout: Workout,
  reachedSec: number,
): { looks: string[]; total: number } {
  const chapters = resolveChapters(experience, workout);
  return {
    looks: chapters.filter((c) => c.startSec < reachedSec).map((c) => c.look),
    total: chapters.length,
  };
}
