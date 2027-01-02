import type { EffortLevel } from '../../domain/effort';
import type { Block, RampBlock, SteadyBlock } from '../../domain/workout';

/** Ready sets for the editor: pick one, change a few numbers, get blocks that can be edited on. */
export const RECIPE_IDS = [
  'warmup',
  'threshold',
  'short',
  'tabata',
  'pyramid',
  'tempo',
  'easy',
  'cooldown',
] as const;
export type RecipeId = (typeof RECIPE_IDS)[number];

export interface RecipeValues {
  times: number;
  workSec: number;
  effort: EffortLevel;
  restSec: number;
}
export type RecipeField = keyof RecipeValues;

export interface Recipe {
  /** The numbers worth changing, in the order they are shown. */
  fields: readonly RecipeField[];
  values: RecipeValues;
  /** Where it belongs: the two ends have a fixed place, the rest goes where the editor points. */
  place: 'start' | 'middle' | 'end';
}

const INTERVALS = ['times', 'workSec', 'effort', 'restSec'] as const;

export const RECIPES: Record<RecipeId, Recipe> = {
  warmup: {
    fields: ['workSec', 'effort'],
    values: { times: 1, workSec: 600, effort: 5, restSec: 0 },
    place: 'start',
  },
  threshold: {
    fields: INTERVALS,
    values: { times: 4, workSec: 360, effort: 8, restSec: 180 },
    place: 'middle',
  },
  short: {
    fields: INTERVALS,
    values: { times: 5, workSec: 180, effort: 9, restSec: 180 },
    place: 'middle',
  },
  tabata: {
    fields: INTERVALS,
    values: { times: 8, workSec: 20, effort: 10, restSec: 10 },
    place: 'middle',
  },
  pyramid: {
    fields: ['workSec', 'effort', 'restSec'],
    values: { times: 1, workSec: 60, effort: 8, restSec: 60 },
    place: 'middle',
  },
  tempo: {
    fields: INTERVALS,
    values: { times: 2, workSec: 900, effort: 6, restSec: 300 },
    place: 'middle',
  },
  easy: {
    fields: ['workSec', 'effort'],
    values: { times: 1, workSec: 1800, effort: 3, restSec: 0 },
    place: 'middle',
  },
  cooldown: {
    fields: ['workSec', 'effort'],
    values: { times: 1, workSec: 300, effort: 4, restSec: 0 },
    place: 'end',
  },
};

export const RECIPE_LIMITS: Record<RecipeField, readonly [min: number, max: number]> = {
  times: [1, 20],
  workSec: [10, 3600],
  effort: [1, 10],
  restSec: [0, 1200],
};

/** One tap of + or −: small steps for short efforts, half minutes and minutes for long ones. */
export function stepRecipe(v: RecipeValues, field: RecipeField, dir: 1 | -1): RecipeValues {
  const now = v[field];
  let step = 1;
  if (field === 'workSec' || field === 'restSec') {
    const from = dir > 0 ? now : now - 1;
    step = from < 60 ? 10 : from < 300 ? 30 : 60;
  }
  const [min, max] = RECIPE_LIMITS[field];
  return { ...v, [field]: Math.min(max, Math.max(min, now + dir * step)) };
}

const steady = (durationSec: number, effort: EffortLevel, rpm: number): SteadyBlock => ({
  kind: 'steady',
  // The editor gives every block its own id when the recipe is used (see insertBlocks).
  id: '',
  durationSec,
  intensity: { effort },
  rpm,
});
const ramp = (durationSec: number, from: EffortLevel, to: EffortLevel): RampBlock => ({
  kind: 'ramp',
  id: '',
  durationSec,
  from: { effort: from },
  to: { effort: to },
  rpm: 85,
});

const REST: EffortLevel = 3;
const workRpm = (effort: EffortLevel): number => (effort > 8 ? 100 : 90);

function withIds(blocks: Block[]): Block[] {
  let n = 0;
  const id = (): string => `recipe-${(n += 1)}`;
  return blocks.map((b) =>
    b.kind === 'repeat'
      ? { ...b, id: id(), blocks: b.blocks.map((c) => ({ ...c, id: id() })) }
      : { ...b, id: id() },
  );
}

function parts(id: RecipeId, v: RecipeValues): Block[] {
  const rest = v.restSec > 0 ? [steady(v.restSec, REST, 85)] : [];
  const work = (sec: number): SteadyBlock => steady(sec, v.effort, workRpm(v.effort));
  switch (id) {
    case 'warmup':
      return [ramp(v.workSec, Math.min(2, v.effort) as EffortLevel, v.effort)];
    case 'cooldown':
      return [ramp(v.workSec, v.effort, 1)];
    case 'easy':
      return [steady(v.workSec, v.effort, 85)];
    case 'pyramid':
      // 1, 2, 3, 2, 1 times the first step, with the same rest after each but the last.
      return [1, 2, 3, 2, 1].flatMap((n, i) => [work(v.workSec * n), ...(i < 4 ? rest : [])]);
    default:
      if (v.times < 2) return [work(v.workSec), ...rest];
      return [{ kind: 'repeat', id: '', times: v.times, blocks: [work(v.workSec), ...rest] }];
  }
}

/** The blocks of a recipe. */
export function recipeBlocks(id: RecipeId, v: RecipeValues): Block[] {
  return withIds(parts(id, v));
}

/** A whole workout around a recipe: a 10 minute warm-up before it, a 5 minute cool-down after. */
export function recipeWorkout(id: RecipeId, v: RecipeValues): Block[] {
  return withIds([
    ...parts('warmup', RECIPES.warmup.values),
    ...parts(id, v),
    ...parts('cooldown', RECIPES.cooldown.values),
  ]);
}
