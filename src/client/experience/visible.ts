import type { Experience } from '../../domain/experience';
import type { Workout } from '../../domain/workout';
import { builtinExperiences, builtinWorkouts } from '../data/builtin';
import { flagEnabled } from '../world/flags';

/**
 * What the lists show. An Experience with a `preview` flag, and its workout, stay out until that
 * flag is on for this device (/dev, or `?pustynia=1`); opening them by address always works.
 */
const hidden = (e: Experience): boolean => e.preview !== undefined && !flagEnabled(e.preview);

export function visibleExperiences(): Experience[] {
  return builtinExperiences.filter((e) => !hidden(e));
}

export function visibleWorkouts(): Workout[] {
  const out = new Set(builtinExperiences.filter(hidden).map((e) => e.workoutRef.id));
  return builtinWorkouts.filter((w) => !out.has(w.id));
}
