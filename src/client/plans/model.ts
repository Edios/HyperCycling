import { ftpPctToEffort, type EffortLevel } from '../../domain/effort';
import { flattenWorkout } from '../../domain/segments';
import { totalDurationSec, type Workout } from '../../domain/workout';
import { weeklyLoad, type Plan, type PlanLayout, type PlanSettings } from '../../domain/plan';
import { scaleForPlan } from '../../domain/scale';
import type { Equipment } from '../../domain/settings';
import { getWorkout } from '../data/builtin';
import type { MessageKey } from '../i18n';
import { ftpTestKindOf } from '../../domain/ftp-test';
import { effectiveSession } from './effective-session';

export type PlanGroup = 'short' | 'longer';

/** Up to six weeks is a short plan; more weeks, or a loop with no end, is a longer one. */
export function planGroup(plan: Plan): PlanGroup {
  return !plan.loop && plan.weeks.length <= 6 ? 'short' : 'longer';
}

/** Hard minutes per week of a built-in plan; a missing workout makes every week count as 0. */
export function planLoad(plan: Plan): number[] {
  try {
    return weeklyLoad(plan, (id) => {
      const w = getWorkout(id);
      if (!w) throw new Error(`Unknown workout ${id}`);
      return w;
    });
  } catch (err) {
    console.warn('Computing the weekly load failed', err);
    return plan.weeks.map(() => 0);
  }
}

/** CSS color token for a week bar: light weeks are blue, the rest climb with relative load. */
export function loadColor(load: number, max: number, light: boolean): string {
  if (light) return 'var(--z3)';
  const ratio = max > 0 ? load / max : 0;
  if (ratio >= 0.9) return 'var(--z8)';
  if (ratio >= 0.7) return 'var(--z7)';
  return 'var(--z5)';
}

/** Bar height in percent; a small stub keeps empty weeks visible. */
export function loadHeightPct(load: number, max: number): number {
  return max > 0 ? Math.max(8, Math.round((load / max) * 100)) : 8;
}

export function sessionsPerWeek(layout: PlanLayout): number {
  return layout === 'plusFreestyle' ? 3 : 2;
}

/** The week's rhythm in words: the third ride of plusFreestyle is an optional easy ride, not a session. */
export function rhythmKey(layout: PlanLayout): MessageKey {
  return layout === 'plusFreestyle' ? 'plan.rhythm.plusFree' : 'plan.rhythm.sessions';
}

/** Weekday columns (0 = Monday) used when the rider has not chosen fixed days. */
const DEFAULT_DAYS_3 = [0, 2, 4];
const DEFAULT_DAYS_2 = [0, 3];

/**
 * Weekdays (0 = Monday) the sessions of a week land on. Without chosen days: Mon/Wed/Fri or
 * Mon/Thu. Chosen days are used in order; extra ones are dropped, missing ones topped up from the defaults.
 */
export function rideDays(layout: PlanLayout, chosen?: readonly number[]): number[] {
  const n = sessionsPerWeek(layout);
  const defaults = n === 3 ? DEFAULT_DAYS_3 : DEFAULT_DAYS_2;
  const picked = [...new Set(chosen ?? [])].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
  if (picked.length === 0) return [...defaults];
  const days = picked.slice(0, n);
  for (const d of defaults) if (days.length < n && !days.includes(d)) days.push(d);
  return days.sort((a, b) => a - b);
}

/** Rough riding hours in a week, rounded to half an hour. */
export function hoursPerWeek(minutes: number, layout: PlanLayout): number {
  return Math.round(((minutes * sessionsPerWeek(layout)) / 60) * 2) / 2;
}

/** 1-based weeks whose served sessions include an FTP test (after the equipment swap). */
export function testWeeks(
  plan: Plan,
  equipment: Equipment,
  layout: PlanLayout,
  skipFirstTest = false,
): number[] {
  const out: number[] = [];
  plan.weeks.forEach((_, i) => {
    const hit = (['progres', 'freestyle'] as const).some((slot) => {
      const id = effectiveSession(plan, i + 1, slot, equipment, layout, skipFirstTest);
      return id !== undefined && ftpTestKindOf(id) !== undefined;
    });
    if (hit) out.push(i + 1);
  });
  return out;
}

/** Typical session length of a built-in plan: mean of its sessions, to the nearest 5 minutes. */
export function typicalMinutes(plan: Plan): number {
  let sec = 0;
  let n = 0;
  for (const week of plan.weeks) {
    for (const s of week.sessions) {
      const w = getWorkout(s.workoutId);
      if (!w) continue;
      sec += totalDurationSec(w);
      n++;
    }
  }
  return n === 0 ? 45 : Math.round(sec / n / 60 / 5) * 5;
}

/** Shortest and longest session of a plan as it is ridden: after scaling and the test swap. */
export function rideMinutes(
  plan: Plan,
  settings: PlanSettings,
  equipment: Equipment,
): { min: number; max: number } {
  const all = plan.weeks.flatMap((_, i) =>
    (['progres', 'freestyle'] as const).flatMap((slot) => {
      const { layout, skipFirstTest } = settings;
      const id = effectiveSession(plan, i + 1, slot, equipment, layout, skipFirstTest);
      const w = id === undefined ? undefined : getWorkout(id);
      return w ? [Math.round(totalDurationSec(scaleForPlan(w, settings)) / 60)] : [];
    }),
  );
  return all.length === 0
    ? { min: settings.sessionMinutes, max: settings.sessionMinutes }
    : { min: Math.min(...all), max: Math.max(...all) };
}

/**
 * Effort level (1..10) that colours a workout in the plan calendar: the hardest sustained stretch
 * (blocks of 3 minutes or more; any block when none is that long).
 */
export function workoutPeakLevel(workout: Workout): EffortLevel {
  const segments = flattenWorkout(workout);
  const sustained = segments.filter((s) => s.durationSec >= 180);
  const pool = sustained.length > 0 ? sustained : segments;
  const peak = Math.max(0, ...pool.map((s) => (s.ftpPctStart + s.ftpPctEnd) / 2));
  return ftpPctToEffort(peak);
}
