import { describe, expect, it } from 'vitest';
import { suggestHands, type HandsInput } from './hands';
import { flattenWorkout } from './segments';
import { workoutSchema, type Block, type Hands, type Workout } from './workout';

describe('suggestHands', () => {
  const rows: [name: string, block: Partial<HandsInput>, hands: Hands][] = [
    ['warm-up', { role: 'warmup' }, 1],
    ['cool-down', { role: 'cooldown' }, 1],
    ['standing warm-up', { role: 'warmup', position: 'standing', effort: 9, rpm: 60 }, 1],
    ['no position', {}, 2],
    ['seated, easy', { position: 'seated', effort: 2, rpm: 90 }, 2],
    ['seated climb', { position: 'seated', effort: 9, rpm: 60 }, 2],
    ['seated sprint', { position: 'seated', effort: 10, durationSec: 20 }, 2],
    ['standing run', { position: 'standing', effort: 6, rpm: 75 }, 2],
    ['standing climb', { position: 'standing', effort: 7, rpm: 79 }, 3],
    ['standing, hard and fast', { position: 'standing', effort: 7, rpm: 80 }, 2],
    ['standing, hard, no cadence', { position: 'standing', effort: 8 }, 2],
    ['standing sprint', { position: 'standing', effort: 9, rpm: 110, durationSec: 30 }, 3],
    ['standing sprint, no cadence', { position: 'standing', effort: 10, durationSec: 20 }, 3],
    ['too long for a sprint', { position: 'standing', effort: 9, rpm: 110, durationSec: 31 }, 2],
    ['too easy for a sprint', { position: 'standing', effort: 8, rpm: 110, durationSec: 20 }, 2],
  ];
  it.each(rows)('%s', (_, block, hands) => {
    expect(suggestHands({ effort: 5, durationSec: 120, ...block })).toBe(hands);
  });
});

describe('hands of the segments', () => {
  const block = (id: string, more: Partial<Block> = {}): Block =>
    ({ kind: 'steady', id, durationSec: 120, intensity: { effort: 8 }, ...more }) as Block;
  const workout = (blocks: Block[]): Workout =>
    workoutSchema.parse({
      id: 'w',
      name: 'W',
      description: '',
      category: 'freestyle',
      tags: [],
      source: { kind: 'user' },
      blocks,
      musicCues: [],
      fallbackPlaylist: [],
      schemaVersion: 1,
      updatedAt: '2027-01-02T10:00:00.000Z',
    }) as Workout;
  const handsOf = (blocks: Block[]) => flattenWorkout(workout(blocks)).map((s) => s.hands);

  it('a choice wins over the suggestion, and the suggestion is never written to the workout', () => {
    const w = workout([
      block('a', { position: 'standing', rpm: 65 }),
      block('b', { position: 'standing', rpm: 65, hands: 2 }),
    ]);
    expect(flattenWorkout(w).map((s) => s.hands)).toEqual([3, 2]);
    expect(w.blocks.map((b) => 'hands' in b && b.hands)).toEqual([false, 2]);
  });

  it('knows a warm-up and a cool-down by their shape and by their label', () => {
    expect(
      handsOf([
        { kind: 'ramp', id: 'u', durationSec: 300, from: { effort: 2 }, to: { effort: 5 } },
        block('m', { label: '@warmup' }),
        block('a'),
        block('z', { intensity: { effort: 2 } }),
      ]),
    ).toEqual([1, 1, 2, 1]);
  });

  it('a label that is no role changes nothing, whatever it is called', () => {
    expect(handsOf([block('a', { label: 'constructor' })])).toEqual([2]);
  });

  it('reads a ramp by its hardest end, and every round of a series', () => {
    const climb = {
      kind: 'ramp',
      id: 'r',
      durationSec: 60,
      rpm: 65,
      position: 'standing',
    } as const;
    expect(
      handsOf([
        block('a'),
        {
          kind: 'repeat',
          id: 's',
          times: 2,
          blocks: [{ ...climb, from: { effort: 4 }, to: { effort: 8 } }],
        },
      ]),
    ).toEqual([2, 3, 3]);
  });

  it('drops a value it does not know and keeps the workout', () => {
    expect(handsOf([block('a', { hands: 2.5 as Hands })])).toEqual([2]);
  });
});
