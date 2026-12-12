import { afterEach, describe, expect, it } from 'vitest';
import { builtinExperiences, builtinWorkouts } from '../data/builtin';
import { setFlag } from '../world/flags';
import { visibleExperiences, visibleWorkouts } from './visible';

const DESERT = ['pustynia-30', 'pustynia-52'];
const DESERT_WORKOUTS = ['class-pustynia-30', 'class-pustynia-52'];

describe('preview Experiences', () => {
  afterEach(() => void setFlag('pustynia', false));

  it('stay out of the lists, with their workouts, until their flag is on', () => {
    const ids = () => visibleExperiences().map((e) => e.id);
    const workouts = () => visibleWorkouts().map((w) => w.id);
    for (const id of DESERT) expect(ids()).not.toContain(id);
    for (const id of DESERT_WORKOUTS) expect(workouts()).not.toContain(id);
    // nothing else is hidden
    expect(ids()).toHaveLength(builtinExperiences.length - DESERT.length);
    expect(workouts()).toHaveLength(builtinWorkouts.length - DESERT_WORKOUTS.length);
    setFlag('pustynia', true);
    expect(ids()).toEqual(expect.arrayContaining(DESERT));
    expect(workouts()).toEqual(expect.arrayContaining(DESERT_WORKOUTS));
  });
});
