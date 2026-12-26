import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAN_SETTINGS, type PlanProgress, type PlanSlot } from '../../domain/plan';
import { buildWeek, inThisWeek, mondayOf, shownWeek, weekTotals, weekdayOf } from './plan-week';

// Thursday 26 November 2026, 18:00 local time.
const THU = new Date(2026, 10, 26, 18, 0);

type Status = 'open' | 'done' | 'skipped';
function week(
  status: Partial<Record<PlanSlot, Status>>,
  rideDays: number[] = [0, 3],
  now: Date = THU,
  serve: Partial<Record<PlanSlot, string>> = { progres: 'p1', freestyle: 'f1' },
  startedAt?: Date,
) {
  return buildWeek({
    rideDays,
    week: 1,
    status: (slot) => status[slot] ?? 'open',
    serve: (slot) => serve[slot],
    now,
    ...(startedAt ? { startedAt } : {}),
  });
}

function progress(entries: PlanProgress['entries']): PlanProgress {
  return {
    id: 'p',
    planId: 'p',
    startedAt: '2026-11-01T00:00:00.000Z',
    settings: DEFAULT_PLAN_SETTINGS,
    entries,
  };
}

describe('calendar week', () => {
  it('starts on Monday and counts weekdays from Monday = 0', () => {
    expect(weekdayOf(THU)).toBe(3);
    const mon = mondayOf(THU);
    expect([mon.getFullYear(), mon.getMonth(), mon.getDate(), mon.getHours()]).toEqual([
      2026, 10, 23, 0,
    ]);
    expect(weekdayOf(new Date(2026, 10, 29))).toBe(6); // Sunday is the last day
    expect(mondayOf(new Date(2026, 10, 29, 23, 59)).getDate()).toBe(23);
  });

  it('knows which timestamps fall in this week', () => {
    expect(inThisWeek(new Date(2026, 10, 23, 0, 0).toISOString(), THU)).toBe(true);
    expect(inThisWeek(new Date(2026, 10, 29, 23, 59).toISOString(), THU)).toBe(true);
    expect(inThisWeek(new Date(2026, 10, 22, 23, 59).toISOString(), THU)).toBe(false);
    expect(inThisWeek(new Date(2026, 10, 30, 0, 0).toISOString(), THU)).toBe(false);
    expect(inThisWeek('not a date', THU)).toBe(false);
  });
});

describe('buildWeek', () => {
  it('lays seven days out with dates, rest days between the rides', () => {
    const days = week({});
    expect(days).toHaveLength(7);
    expect(days.map((d) => d.date.getDate())).toEqual([23, 24, 25, 26, 27, 28, 29]);
    expect(days.map((d) => d.slot)).toEqual([
      'progres',
      undefined,
      undefined,
      'freestyle',
      undefined,
      undefined,
      undefined,
    ]);
    expect(days.filter((d) => d.isToday).map((d) => d.index)).toEqual([3]);
  });

  it('gives each day its state: done, today, planned, rest, missed', () => {
    expect(week({ progres: 'done' }).map((d) => d.state)).toEqual([
      'done',
      'rest',
      'rest',
      'today',
      'rest',
      'rest',
      'rest',
    ]);
    // Open ride in the past: missed, can be made up. Future ride: planned.
    const monday = new Date(2026, 10, 23, 9, 0);
    expect(week({}, [0, 3], THU)[0]?.state).toBe('missed');
    expect(week({}, [0, 3], monday)[3]?.state).toBe('planned');
    expect(week({}, [0, 3], monday)[0]?.state).toBe('today');
  });

  it('a ride done today stays done, and a skipped slot shows as missed', () => {
    const days = week({ freestyle: 'done', progres: 'skipped' });
    expect(days[3]?.state).toBe('done');
    expect(days[3]?.isToday).toBe(true);
    expect(days[0]?.state).toBe('missed');
  });

  it('a slot without a session this week is a rest day', () => {
    const days = week({}, [0, 3], THU, { progres: 'p1' });
    expect(days[3]?.state).toBe('rest');
    expect(days[3]?.workoutId).toBeUndefined();
  });

  it('the third ride of plusFreestyle is optional and never missed', () => {
    const days = week({ progres: 'done', freestyle: 'done' }, [0, 2, 4]);
    expect(days[4]).toMatchObject({ free: true, state: 'planned' });
    expect(days[4]?.workoutId).toBeUndefined();
    const later = week({}, [0, 2, 4], new Date(2026, 10, 28, 10, 0));
    expect(later[4]).toMatchObject({ free: true, state: 'rest' });
  });
});

describe('buildWeek before the plan started', () => {
  it('plan started on Thursday: Monday is not missed', () => {
    const days = week({}, [0, 3], THU, undefined, new Date(2026, 10, 26, 9, 0));
    expect(days[0]?.state).not.toBe('missed');
    expect(days[0]).toMatchObject({ state: 'rest', beforeStart: true, workoutId: 'p1' });
    expect(days[3]?.state).toBe('today');
    expect(weekTotals(days, () => 30)).toMatchObject({ rides: 2, missed: 0 });
  });

  it('plan started on Friday, after both ride days: its sessions still count, never 0 of 0', () => {
    const friday = new Date(2026, 10, 27, 18, 0);
    const days = week({}, [0, 3], friday, undefined, friday);
    expect(weekTotals(days, () => 45)).toEqual({
      rides: 2,
      ridesDone: 0,
      minutes: 90,
      minutesDone: 0,
      missed: 0,
    });
  });

  it('a plan started in an earlier week leaves past open rides missed', () => {
    const days = week({}, [0, 3], THU, undefined, new Date(2026, 10, 10, 9, 0));
    expect(days[0]?.state).toBe('missed');
    expect(days[0]?.beforeStart).toBeUndefined();
  });

  it('a skipped slot is skipped, not missed', () => {
    const days = week({ progres: 'skipped' });
    expect(days[0]).toMatchObject({ state: 'missed', skipped: true });
    expect(weekTotals(days, () => 30).missed).toBe(0);
  });
});

describe('weekTotals', () => {
  it('counts plan rides and minutes, done and missed', () => {
    const days = week({ progres: 'done' }, [0, 3], new Date(2026, 10, 29, 10, 0));
    const mins: Record<string, number> = { p1: 45, f1: 30 };
    expect(weekTotals(days, (id) => mins[id] ?? 0)).toEqual({
      rides: 2,
      ridesDone: 1,
      minutes: 75,
      minutesDone: 45,
      missed: 1,
    });
  });
});

describe('weekTotals with ridden time', () => {
  it('adds the minutes really ridden, at most the session; older entries count whole', () => {
    const done = (riddenSec: number | undefined) =>
      weekTotals(
        buildWeek({
          rideDays: [0],
          week: 1,
          status: () => 'done',
          serve: () => 'p1',
          ridden: () => riddenSec,
          now: THU,
        }),
        () => 45,
      ).minutesDone;
    expect(done(36 * 60)).toBe(36);
    expect(done(50 * 60)).toBe(45);
    expect(done(undefined)).toBe(45);
  });
});

describe('shownWeek', () => {
  it('is the next plan week when nothing was ridden this calendar week', () => {
    const p = progress([
      { week: 1, slot: 'progres', workoutId: 'a', status: 'done', at: '2026-11-10T10:00:00.000Z' },
    ]);
    expect(shownWeek(p, 1, 2, THU)).toBe(2);
  });

  it('keeps a plan week closed earlier this calendar week on screen', () => {
    const at = new Date(2026, 10, 24, 18, 0).toISOString();
    const p = progress([
      { week: 1, slot: 'progres', workoutId: 'a', status: 'done', at },
      { week: 1, slot: 'freestyle', workoutId: 'b', status: 'done', at },
    ]);
    expect(shownWeek(p, 1, 2, THU)).toBe(1);
    // Entries of an earlier pass through a looping plan do not count.
    expect(shownWeek(p, 2, 1, THU)).toBe(1);
    expect(shownWeek(p, 2, 3, THU)).toBe(3);
  });
});
