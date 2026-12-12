import { describe, expect, it } from 'vitest';
import { builtinWorkouts } from '../client/data/builtin';
import { en } from '../client/i18n/en';
import { pl } from '../client/i18n/pl';
import { CADENCE_COACH_TAG, isCadenceCoach } from '../domain/cadence-coach';
import { doseWarnings } from '../domain/dose-rules';
import { flattenWorkout } from '../domain/segments';
import { totalDurationSec } from '../domain/workout';

const coach = builtinWorkouts.filter(isCadenceCoach);

describe('cadence coach workouts', () => {
  it('ships the three existing cadence workouts and the new ones', () => {
    const ids = coach.map((w) => w.id);
    for (const id of ['high-cadence-drills', 'cadence-pyramid', 'cadence-test']) {
      expect(ids, id).toContain(id);
    }
    expect(coach.length).toBeGreaterThanOrEqual(8);
  });

  it('are freestyle, tagged cadence, and named in both languages', () => {
    for (const w of coach) {
      expect(w.category, w.id).toBe('freestyle');
      expect(w.tags, w.id).toContain('cadence');
      expect(w.localized?.pl?.name, w.id).toBeTruthy();
      expect(w.localized?.en?.name, w.id).toBeTruthy();
    }
  });

  it('give almost the whole ride a target cadence, so there is something to score', () => {
    for (const w of coach) {
      const segs = flattenWorkout(w);
      const withRpm = segs
        .filter((s) => s.rpm !== undefined)
        .reduce((a, s) => a + s.durationSec, 0);
      expect(withRpm / totalDurationSec(w), w.id).toBeGreaterThanOrEqual(0.95);
    }
  });

  it('never ask for a cadence outside the safe range', () => {
    for (const w of coach) {
      const bad = doseWarnings(w).filter((x) => x.code === 'rpm-low' || x.code === 'rpm-high');
      expect(bad, w.id).toEqual([]);
    }
  });

  it('have a label in both dictionaries', () => {
    expect(en.tag[CADENCE_COACH_TAG]).toBeTruthy();
    expect(pl.tag[CADENCE_COACH_TAG]).toBeTruthy();
    expect(en.tagEffect[CADENCE_COACH_TAG]).toBeTruthy();
    expect(pl.tagEffect[CADENCE_COACH_TAG]).toBeTruthy();
  });
});
