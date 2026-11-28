import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAN_SETTINGS, type Plan, type PlanProgress } from '../../domain/plan';
import type { SessionLog } from '../../domain/session-log';
import { DEFAULT_SETTINGS } from '../../domain/settings';
import {
  dayPart,
  formatRidden,
  monthSummary,
  planSetupUrl,
  sameLocalDay,
  todayState,
  weekCounts,
} from './today';

const plan: Plan = {
  id: 'p',
  name: 'P',
  description: '',
  level: 'any',
  loop: false,
  weeks: [
    {
      light: false,
      sessions: [
        { slot: 'progres', workoutId: 'w1a' },
        { slot: 'freestyle', workoutId: 'w1b' },
      ],
    },
    {
      light: false,
      sessions: [
        { slot: 'progres', workoutId: 'w2a' },
        { slot: 'freestyle', workoutId: 'w2b' },
      ],
    },
  ],
};

const equipment = DEFAULT_SETTINGS.equipment;
const NOW = new Date(2026, 10, 28, 19, 30); // local time

function progress(entries: PlanProgress['entries']): PlanProgress {
  return {
    id: 'p',
    planId: 'p',
    startedAt: new Date(2026, 10, 1).toISOString(),
    settings: DEFAULT_PLAN_SETTINGS,
    entries,
  };
}

const entry = (
  week: number,
  slot: 'progres' | 'freestyle',
  workoutId: string,
  at: Date,
  status: 'done' | 'skipped' = 'done',
) => ({ week, slot, workoutId, status, at: at.toISOString() });

describe('todayState', () => {
  it('offers the next session when nothing was ridden today', () => {
    expect(todayState(plan, progress([]), equipment, NOW)).toEqual({
      kind: 'next',
      workoutId: 'w1a',
      week: 1,
      slot: 'progres',
      cycle: 1,
    });
  });

  it('shows "done today" for a session ridden today, not the next one', () => {
    const p = progress([entry(1, 'progres', 'w1a', new Date(2026, 10, 28, 7, 15))]);
    expect(todayState(plan, p, equipment, NOW)).toEqual({
      kind: 'done',
      workoutId: 'w1a',
      week: 1,
    });
  });

  it('shows the latest of two sessions ridden today', () => {
    const p = progress([
      entry(1, 'progres', 'w1a', new Date(2026, 10, 28, 7, 0)),
      entry(1, 'freestyle', 'w1b', new Date(2026, 10, 28, 18, 0)),
    ]);
    expect(todayState(plan, p, equipment, NOW)).toMatchObject({ kind: 'done', workoutId: 'w1b' });
  });

  it('a session ridden yesterday moves on to the next one', () => {
    const p = progress([entry(1, 'progres', 'w1a', new Date(2026, 10, 27, 20, 0))]);
    expect(todayState(plan, p, equipment, NOW)).toMatchObject({
      kind: 'next',
      workoutId: 'w1b',
      slot: 'freestyle',
    });
  });

  it('a session skipped today is not "done today"', () => {
    const p = progress([entry(1, 'progres', 'w1a', new Date(2026, 10, 28, 9, 0), 'skipped')]);
    expect(todayState(plan, p, equipment, NOW)).toMatchObject({ kind: 'next', workoutId: 'w1b' });
  });

  it('a finished plan is complete', () => {
    const d = new Date(2026, 10, 20);
    const p = progress([
      entry(1, 'progres', 'w1a', d),
      entry(1, 'freestyle', 'w1b', d),
      entry(2, 'progres', 'w2a', d),
      entry(2, 'freestyle', 'w2b', d),
    ]);
    expect(todayState(plan, p, equipment, NOW)).toEqual({ kind: 'complete' });
  });
});

describe('weekCounts', () => {
  it('counts ridden sessions of the week', () => {
    const p = progress([entry(1, 'progres', 'w1a', new Date(2026, 10, 27))]);
    expect(weekCounts(plan, p, equipment, 1)).toEqual({ done: 1, total: 2 });
    expect(weekCounts(plan, p, equipment, 2)).toEqual({ done: 0, total: 2 });
  });
});

describe('sameLocalDay', () => {
  it('compares calendar days in local time', () => {
    expect(sameLocalDay(new Date(2026, 10, 28, 0, 1), new Date(2026, 10, 28, 23, 59))).toBe(true);
    expect(sameLocalDay(new Date(2026, 10, 27, 23, 59), new Date(2026, 10, 28, 0, 1))).toBe(false);
  });
});

describe('monthSummary', () => {
  const log = (endedAt: Date, riddenSec: number): SessionLog => ({
    id: endedAt.toISOString(),
    workoutId: 'w',
    startedAt: endedAt.toISOString(),
    endedAt: endedAt.toISOString(),
    riddenSec,
    completed: true,
    playerIds: [],
    config: { background: 'basic', hud: 'solo', playerIds: [], music: false },
  });

  it('adds up this month only', () => {
    const logs = [
      log(new Date(2026, 10, 2), 1800),
      log(new Date(2026, 10, 27), 2700),
      log(new Date(2026, 9, 31), 3600),
      log(new Date(2025, 10, 10), 3600),
    ];
    expect(monthSummary(logs, NOW)).toEqual({ rides: 2, riddenSec: 4500 });
  });
});

describe('formatting', () => {
  it('formats ridden time', () => {
    expect(formatRidden(35 * 60, 'min')).toBe('35 min');
    expect(formatRidden(4 * 3600 + 12 * 60, 'min')).toBe('4 h 12 min');
  });

  it('builds the setup address of a plan session', () => {
    expect(planSetupUrl('w1a', 'p', 1, 'progres', 1)).toBe('/setup/w1a?plan=p&week=1&slot=progres');
    expect(planSetupUrl('w1a', 'p', 1, 'progres', 2)).toBe(
      '/setup/w1a?plan=p&week=1&slot=progres&cycle=2',
    );
  });

  it('names the part of the day', () => {
    expect(dayPart(new Date(2026, 10, 28, 7))).toBe('morning');
    expect(dayPart(new Date(2026, 10, 28, 14))).toBe('afternoon');
    expect(dayPart(new Date(2026, 10, 28, 21))).toBe('evening');
    expect(dayPart(new Date(2026, 10, 28, 2))).toBe('evening');
  });
});
