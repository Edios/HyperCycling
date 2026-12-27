import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAN_SETTINGS, type Plan } from '../../domain/plan';
import { METERED_SETTINGS } from '../test-settings';
import { builtinPlans } from '../data/builtin';
import {
  hoursPerWeek,
  loadColor,
  loadHeightPct,
  planGroup,
  planLoad,
  rideDays,
  rideMinutes,
  testWeeks,
} from './model';

const buildForm = builtinPlans.find((p) => p.id === 'build-form') as Plan;

describe('plans model', () => {
  it('groups plans: up to six weeks is short, more or a loop is longer', () => {
    expect(Object.fromEntries(builtinPlans.map((p) => [p.id, planGroup(p)]))).toEqual({
      'quick-boost': 'short',
      'back-to-form': 'short',
      'build-form': 'longer',
      'keep-fit': 'longer',
    });
  });

  it('gives the shortest and longest ride as they are really ridden', () => {
    const at = (planId: string, sessionMinutes: 30 | 45 | 60, showsWatts = true) =>
      rideMinutes(
        builtinPlans.find((p) => p.id === planId) as Plan,
        { ...DEFAULT_PLAN_SETTINGS, sessionMinutes },
        { ...METERED_SETTINGS.equipment, showsWatts },
      );
    expect(at('quick-boost', 30)).toEqual({ min: 30, max: 39 });
    expect(at('build-form', 45)).toEqual({ min: 45, max: 53 });
    // Without watts the 53-minute test is replaced by the week's own session.
    expect(at('build-form', 45, false)).toEqual({ min: 45, max: 52 });
    // No ready plan has rides of 90 minutes.
    for (const p of builtinPlans) expect(at(p.id, 60).max).toBeLessThan(70);
  });

  it('computes a load per week', () => {
    const load = planLoad(buildForm);
    expect(load).toHaveLength(buildForm.weeks.length);
    expect(Math.max(...load)).toBeGreaterThan(0);
  });

  it('colors light weeks blue and heavy weeks warm', () => {
    expect(loadColor(5, 20, true)).toBe('var(--z3)');
    expect(loadColor(20, 20, false)).toBe('var(--z8)');
    expect(loadColor(15, 20, false)).toBe('var(--z7)');
    expect(loadColor(5, 20, false)).toBe('var(--z5)');
    expect(loadColor(0, 0, false)).toBe('var(--z5)');
  });

  it('keeps a stub height for empty weeks', () => {
    expect(loadHeightPct(0, 20)).toBe(8);
    expect(loadHeightPct(10, 20)).toBe(50);
    expect(loadHeightPct(0, 0)).toBe(8);
  });

  it('rounds weekly hours to half an hour', () => {
    expect(hoursPerWeek(45, 'progresFreestyle')).toBe(1.5);
    expect(hoursPerWeek(30, 'progresFreestyle')).toBe(1);
    expect(hoursPerWeek(60, 'plusFreestyle')).toBe(3);
  });

  it('finds the ramp-test weeks and drops them without watts', () => {
    const weeks = testWeeks(buildForm, METERED_SETTINGS.equipment, 'progresFreestyle');
    expect(weeks).toContain(1);
    // The light last week offers the test only as the alternative (R4b), so it is not a test week.
    expect(weeks).not.toContain(buildForm.weeks.length);
    const none = testWeeks(
      buildForm,
      { ...METERED_SETTINGS.equipment, showsWatts: false },
      'progresFreestyle',
    );
    expect(none).toEqual([]);
  });

  it('does not count week 1 as a test week when the first test is skipped', () => {
    const weeks = testWeeks(buildForm, METERED_SETTINGS.equipment, 'progresFreestyle', true);
    expect(weeks).toEqual([]);
  });
});

describe('rideDays', () => {
  it('uses the classic Mon/Wed/Fri and Mon/Thu when no days are chosen', () => {
    expect(rideDays('plusFreestyle')).toEqual([0, 2, 4]);
    expect(rideDays('progresFreestyle', [])).toEqual([0, 3]);
    expect(rideDays('doubleProgres', undefined)).toEqual([0, 3]);
  });

  it('uses the chosen weekdays, sorted and de-duplicated', () => {
    expect(rideDays('progresFreestyle', [5, 1])).toEqual([1, 5]);
    expect(rideDays('plusFreestyle', [6, 2, 2, 4])).toEqual([2, 4, 6]);
  });

  it('keeps only the first sessions-per-week days when more are chosen', () => {
    expect(rideDays('progresFreestyle', [1, 3, 5])).toEqual([1, 3]);
  });

  it('tops up missing days from the defaults without clashing', () => {
    expect(rideDays('plusFreestyle', [0, 5])).toEqual([0, 2, 5]);
    expect(rideDays('progresFreestyle', [3])).toEqual([0, 3]);
  });
});
