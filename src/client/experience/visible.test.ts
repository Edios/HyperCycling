import { describe, expect, it } from 'vitest';
import { builtinExperiences, builtinWorkouts } from '../data/builtin';
import { visibleExperiences, visibleWorkouts } from './visible';

describe('built-in Experiences', () => {
  it('are all listed, the Desert too, with their workouts, without any flag', () => {
    const ids = visibleExperiences().map((e) => e.id);
    const workouts = visibleWorkouts().map((w) => w.id);
    expect(ids).toEqual(expect.arrayContaining(['pustynia-30', 'pustynia-52']));
    expect(workouts).toEqual(expect.arrayContaining(['class-pustynia-30', 'class-pustynia-52']));
    expect(ids).toHaveLength(builtinExperiences.length);
    expect(workouts).toHaveLength(builtinWorkouts.length);
  });
});
