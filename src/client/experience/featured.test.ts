import { describe, expect, it } from 'vitest';
import type { Experience } from '../../domain/experience';
import { getExperience } from '../data/builtin';
import { completedIds, featuredExperience } from './featured';

const base = getExperience('neon-grid-30')!;
const ride = (id: string, day: string, extra: Partial<Experience> = {}): Experience => ({
  ...base,
  id,
  workoutRef: { kind: 'builtin', id: `w-${id}` },
  updatedAt: `${day}T00:00:00.000Z`,
  ...extra,
});
const list = [ride('old', '2026-11-01'), ride('new', '2026-12-01'), ride('middle', '2026-11-15')];
const pick = (...done: string[]) =>
  featuredExperience(list, new Set(done.map((id) => `w-${id}`)))?.id;

describe('featuredExperience', () => {
  it('is the newest one not completed yet, whatever the order of the list', () => {
    expect(pick()).toBe('new');
    expect(pick('new')).toBe('middle');
    expect(pick('middle')).toBe('new');
    expect(pick('new', 'middle')).toBe('old');
  });

  it('falls back to the newest when all are completed', () => {
    expect(pick('old', 'new', 'middle')).toBe('new');
    expect(featuredExperience([], new Set())).toBeUndefined();
  });

  it('of the same day takes the shorter, then the easier one', () => {
    const day = '2026-12-01';
    const same = [
      ride('hard', day, { lengthMin: 45, level: 'hard' }),
      ride('easy', day, { lengthMin: 45, level: 'easy' }),
      ride('short', day, { lengthMin: 30, level: 'hard' }),
    ];
    expect(featuredExperience(same, new Set())?.id).toBe('short');
    expect(featuredExperience(same, new Set(['w-short']))?.id).toBe('easy');
  });
});

describe('completedIds', () => {
  it('leaves out rides ended early', () => {
    const logs = [
      { workoutId: 'a', completed: true },
      { workoutId: 'b', completed: false },
      { workoutId: 'a', completed: false },
    ];
    expect([...completedIds(logs)]).toEqual(['a']);
  });
});
