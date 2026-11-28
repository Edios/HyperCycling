import {
  nextSession,
  weekStatus,
  type Plan,
  type PlanProgress,
  type PlanSlot,
} from '../../domain/plan';
import type { SessionLog } from '../../domain/session-log';
import type { Equipment } from '../../domain/settings';
import { effectiveSession } from '../plans/effective-session';

const SLOTS: readonly PlanSlot[] = ['progres', 'freestyle'];

/** True when both instants fall on the same calendar day in the rider's local time zone. */
export function sameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** What the "For today" card on Start shows for the active plan. */
export type TodayState =
  | { kind: 'done'; workoutId: string; week: number }
  | { kind: 'next'; workoutId: string; week: number; slot: PlanSlot; cycle: number }
  | { kind: 'complete' };

/**
 * The plan session for today: the one ridden today (a `done` entry dated today wins, so the card
 * says "Done today" instead of jumping to the next session), else the next open session, else
 * the plan is complete.
 */
export function todayState(
  plan: Plan,
  progress: PlanProgress,
  equipment: Equipment,
  now: Date,
): TodayState {
  const doneToday = progress.entries
    .filter((e) => e.status === 'done' && sameLocalDay(new Date(e.at), now))
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  if (doneToday) return { kind: 'done', workoutId: doneToday.workoutId, week: doneToday.week };
  const n = nextSession(plan, progress);
  if (!n) return { kind: 'complete' };
  const workoutId =
    effectiveSession(
      plan,
      n.week,
      n.slot,
      equipment,
      progress.settings.layout,
      progress.settings.skipFirstTest,
      n.cycle,
    ) ?? n.workoutId;
  return { kind: 'next', workoutId, week: n.week, slot: n.slot, cycle: n.cycle };
}

/** Sessions ridden in one plan week, against the sessions that week has. */
export function weekCounts(
  plan: Plan,
  progress: PlanProgress,
  equipment: Equipment,
  week: number,
): { done: number; total: number } {
  const st = weekStatus(plan, progress, week);
  let done = 0;
  let total = 0;
  for (const slot of SLOTS) {
    const id = effectiveSession(
      plan,
      week,
      slot,
      equipment,
      progress.settings.layout,
      progress.settings.skipFirstTest,
    );
    if (id === undefined) continue;
    total++;
    if (st[slot] === 'done') done++;
  }
  return { done, total };
}

/** Rides and riding time in the calendar month of `now` (local time). */
export function monthSummary(
  logs: readonly SessionLog[],
  now: Date,
): { rides: number; riddenSec: number } {
  let rides = 0;
  let riddenSec = 0;
  for (const l of logs) {
    const d = new Date(l.endedAt);
    if (d.getFullYear() !== now.getFullYear() || d.getMonth() !== now.getMonth()) continue;
    rides++;
    riddenSec += l.riddenSec;
  }
  return { rides, riddenSec };
}

/** "4 h 12 min" / "35 min". */
export function formatRidden(sec: number, minLabel: string): string {
  const totalMin = Math.round(sec / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h} h ${m} ${minLabel}` : `${m} ${minLabel}`;
}

/** Setup screen for a plan session (the same address the Plan tab opens). */
export function planSetupUrl(
  workoutId: string,
  planId: string,
  week: number,
  slot: PlanSlot,
  cycle: number,
): string {
  const cyclePart = cycle > 1 ? `&cycle=${cycle}` : '';
  return `/setup/${encodeURIComponent(workoutId)}?plan=${encodeURIComponent(planId)}&week=${week}&slot=${slot}${cyclePart}`;
}

export type DayPart = 'morning' | 'afternoon' | 'evening';

export function dayPart(now: Date): DayPart {
  const h = now.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 18) return 'afternoon';
  return 'evening';
}
