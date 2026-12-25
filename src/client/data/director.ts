import { compileDirector, directorScriptSchema, type DirectorPlan } from '../../domain/director';
import type { Segment } from '../../domain/segments';
import type { Workout } from '../../domain/workout';

/** Director scripts, one file per Experience. */
const files = import.meta.glob<unknown>('../../content/director/*.json', {
  eager: true,
  import: 'default',
});

/** The script of an Experience laid out on a ride; undefined = it has none and rides as before. */
export function directorPlanFor(
  experienceId: string,
  workout: Workout,
  segments: readonly Segment[],
): DirectorPlan | undefined {
  const raw = files[`../../content/director/${experienceId}.json`];
  if (raw === undefined) return undefined;
  const script = directorScriptSchema.safeParse(raw);
  // a preview must never stop a ride: a broken script is reported and the ride goes on without it
  if (!script.success) {
    console.error(`Invalid director script ${experienceId}`, script.error.message);
    return undefined;
  }
  return compileDirector(script.data, workout, segments).plan;
}
