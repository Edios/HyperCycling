import { describe, expect, it } from 'vitest';
import { totalDurationSec, workoutSchema } from '../../domain/workout';
import { newWorkoutDraft } from './model';
import {
  ALL_RECIPE_IDS,
  MOVEMENT_IDS,
  RECIPES,
  recipeBlocks,
  recipeWorkout,
  stepRecipe,
} from './recipes';

describe('recipes', () => {
  it.each(ALL_RECIPE_IDS)('%s makes valid blocks, alone and as a whole workout', (id) => {
    const draft = newWorkoutDraft('x');
    const { values } = RECIPES[id];
    for (const blocks of [recipeBlocks(id, values), recipeWorkout(id, values)]) {
      expect(workoutSchema.safeParse({ ...draft, blocks }).success).toBe(true);
    }
  });

  it('Tabata is 8 × 20 s hard, 10 s easy', () => {
    const blocks = recipeBlocks('tabata', RECIPES.tabata.values);
    expect(blocks).toMatchObject([
      {
        kind: 'repeat',
        times: 8,
        blocks: [
          { durationSec: 20, intensity: { effort: 10 } },
          { durationSec: 10, intensity: { effort: 3 } },
        ],
      },
    ]);
    expect(totalDurationSec({ ...newWorkoutDraft('x'), blocks })).toBe(240);
  });

  it('a movement fills position, effort, cadence and hands', () => {
    const ridden = MOVEMENT_IDS.map((id) => {
      const b = recipeBlocks(id, RECIPES[id].values)[0]!;
      const leaves = b.kind === 'repeat' ? b.blocks : [b];
      return [id, ...leaves.map((x) => `${x.position} ${x.rpm} hands ${x.hands}`)];
    });
    expect(ridden).toEqual([
      ['seatedFlat', 'seated 90 hands 1'],
      ['seatedClimb', 'seated 65 hands 2'],
      ['standingFlat', 'standing 75 hands 2'],
      ['standingClimb', 'standing 65 hands 3'],
      ['jumps', 'seated 75 hands 2', 'standing 75 hands 2'],
    ]);
  });

  it('one repetition or no rest still gives blocks a workout can hold', () => {
    const one = { ...RECIPES.threshold.values, times: 1 };
    expect(recipeBlocks('threshold', one).map((b) => b.kind)).toEqual(['steady', 'steady']);
    expect(recipeBlocks('threshold', { ...one, restSec: 0 })).toHaveLength(1);
  });

  it('a pyramid climbs and comes back, without a rest at the end', () => {
    const blocks = recipeBlocks('pyramid', RECIPES.pyramid.values);
    expect(blocks.map((b) => (b.kind === 'repeat' ? 0 : b.durationSec))).toEqual([
      60, 60, 120, 60, 180, 60, 120, 60, 60,
    ]);
  });

  it('steps are finer for short efforts, and come back to where they started', () => {
    const v = RECIPES.tabata.values;
    expect(stepRecipe(v, 'workSec', 1).workSec).toBe(30);
    const long = { ...v, workSec: 300 };
    expect(stepRecipe(long, 'workSec', 1).workSec).toBe(360);
    expect(stepRecipe(long, 'workSec', -1).workSec).toBe(270);
    expect(stepRecipe({ ...v, effort: 10 }, 'effort', 1).effort).toBe(10);
    expect(stepRecipe({ ...v, restSec: 0 }, 'restSec', -1).restSec).toBe(0);
  });
});
