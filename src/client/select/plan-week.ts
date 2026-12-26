import type { PlanProgress, PlanSlot } from '../../domain/plan';

/** What a weekday of the current calendar week shows in the Plan tab. */
export type DayState = 'done' | 'today' | 'planned' | 'rest' | 'missed';

export interface WeekDay {
  /** 0 = Monday .. 6 = Sunday. */
  index: number;
  /** Local midnight of the day. */
  date: Date;
  isToday: boolean;
  state: DayState;
  /** Plan slot ridden on this day; absent on rest days and on the optional easy ride. */
  slot?: PlanSlot;
  /** Workout served on this day (after layout and equipment swaps). */
  workoutId?: string;
  /** The third, never-blocking ride of the `plusFreestyle` layout. */
  free?: boolean;
  /** A ride day before the plan was started: shown as a rest day, never missed. */
  beforeStart?: true;
  /** Time really ridden in a done slot; absent in older entries (the whole session counts). */
  riddenSec?: number;
  /** The slot was skipped on purpose: closed, so it cannot be made up and is not counted missed. */
  skipped?: true;
}

export interface WeekInput {
  /** Riding weekdays (0 = Monday), in order: the first gets the progres slot, the second freestyle. */
  rideDays: readonly number[];
  /** Plan week shown on the calendar. */
  week: number;
  /** Status of a slot in that week ('skipped' also covers slots with no session). */
  status: (slot: PlanSlot) => 'open' | 'done' | 'skipped';
  /** Workout served by a slot in that week, or undefined when the week has none. */
  serve: (slot: PlanSlot) => string | undefined;
  /** Time really ridden for a done slot, when its entry knows it. */
  ridden?: (slot: PlanSlot) => number | undefined;
  now: Date;
  /** When the plan was started; ride days before that day are not missed. */
  startedAt?: Date;
}

const SLOTS: readonly PlanSlot[] = ['progres', 'freestyle'];

/** Weekday index with Monday = 0. */
export function weekdayOf(d: Date): number {
  return (d.getDay() + 6) % 7;
}

/** Local midnight of the Monday that starts the week of `now`. */
export function mondayOf(now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - weekdayOf(d));
  return d;
}

/** Local midnight `n` days after `d` (safe across DST changes). */
function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** True when the ISO timestamp falls within the calendar week (Mon..Sun, local time) of `now`. */
export function inThisWeek(at: string, now: Date): boolean {
  const t = Date.parse(at);
  if (Number.isNaN(t)) return false;
  const start = mondayOf(now);
  const end = addDays(start, 7);
  return t >= start.getTime() && t < end.getTime();
}

/**
 * Plan week to show for this calendar week. The plan moves on when a week is closed, not on a
 * date, so a week finished earlier this calendar week stays on screen (its rides shown done)
 * instead of the next plan week turning those days into missed ones.
 */
export function shownWeek(
  progress: PlanProgress,
  cycle: number,
  nextWeek: number,
  now: Date,
): number {
  let week = nextWeek;
  for (const e of progress.entries) {
    if ((e.cycle ?? 1) !== cycle || !inThisWeek(e.at, now)) continue;
    week = Math.min(week, e.week);
  }
  return week;
}

/** The seven days of the current calendar week with the plan laid over them. */
export function buildWeek({
  rideDays,
  status,
  serve,
  ridden,
  now,
  startedAt,
}: WeekInput): WeekDay[] {
  const monday = mondayOf(now);
  const today = weekdayOf(now);
  // Weekday the plan started on, when that was this week (-1: an earlier week, so no limit).
  const start =
    startedAt && !Number.isNaN(startedAt.getTime()) && startedAt >= monday
      ? weekdayOf(startedAt)
      : -1;
  const days: WeekDay[] = Array.from({ length: 7 }, (_, index) => ({
    index,
    date: addDays(monday, index),
    isToday: index === today,
    state: 'rest',
  }));

  rideDays.forEach((dayIndex, i) => {
    const day = days[dayIndex];
    if (!day) return;
    const slot = SLOTS[i];
    if (slot === undefined) {
      // Third ride of plusFreestyle: optional, so it is never missed.
      day.free = true;
      day.state = dayIndex === today ? 'today' : dayIndex > today ? 'planned' : 'rest';
      return;
    }
    const workoutId = serve(slot);
    if (workoutId === undefined) return;
    day.slot = slot;
    day.workoutId = workoutId;
    const st = status(slot);
    if (st === 'done') {
      day.state = 'done';
      const riddenSec = ridden?.(slot);
      if (riddenSec !== undefined) day.riddenSec = riddenSec;
    } else if (st === 'skipped') {
      day.state = 'missed';
      day.skipped = true;
    } else if (dayIndex === today) day.state = 'today';
    else if (dayIndex > today) day.state = 'planned';
    else if (dayIndex < start) {
      // The plan did not exist yet on that day.
      day.state = 'rest';
      day.beforeStart = true;
    } else day.state = 'missed';
  });
  return days;
}

export interface WeekTotals {
  rides: number;
  ridesDone: number;
  minutes: number;
  minutesDone: number;
  missed: number;
}

/**
 * Rides and minutes of the plan sessions in the week (the optional easy ride does not count). A
 * done session adds the minutes really ridden, at most its own length. A session whose day passed
 * before the plan started counts too: it is still waiting, and Start counts it (home/today.ts).
 */
export function weekTotals(
  days: readonly WeekDay[],
  minutesOf: (id: string) => number,
): WeekTotals {
  const out: WeekTotals = { rides: 0, ridesDone: 0, minutes: 0, minutesDone: 0, missed: 0 };
  for (const d of days) {
    if (d.workoutId === undefined) continue;
    const min = minutesOf(d.workoutId);
    out.rides++;
    out.minutes += min;
    if (d.state === 'done') {
      out.ridesDone++;
      out.minutesDone +=
        d.riddenSec === undefined ? min : Math.min(min, Math.round(d.riddenSec / 60));
    }
    if (d.state === 'missed' && !d.skipped) out.missed++;
  }
  return out;
}
