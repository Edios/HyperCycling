import { describe, expect, it } from 'vitest';
import { doneTodayIds } from './done-today';

const now = new Date(2026, 11, 1, 18, 0, 0);
const at = (h: number, day = 1) => new Date(2026, 11, day, h, 0, 0).toISOString();

describe('doneTodayIds', () => {
  it('a finished ride or 10+ minutes today counts', () => {
    const ids = doneTodayIds(
      [
        { workoutId: 'done', endedAt: at(7), completed: true, riddenSec: 2700 },
        { workoutId: 'long', endedAt: at(9), completed: false, riddenSec: 600 },
        { workoutId: 'short', endedAt: at(10), completed: false, riddenSec: 120 },
        { workoutId: 'yesterday', endedAt: at(20, 0), completed: true, riddenSec: 2700 },
        { workoutId: 'broken', endedAt: 'not a date', completed: true, riddenSec: 2700 },
      ],
      now,
    );
    expect([...ids].sort()).toEqual(['done', 'long']);
  });
});
