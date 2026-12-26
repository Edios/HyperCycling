import { describe, expect, it, vi } from 'vitest';
import type { Repositories } from '../../domain/repositories';
import { clearAllData, clearOwnKeys } from './clear-all';

describe('clearAllData', () => {
  it('replaces everything with nothing, the ride recordings too', async () => {
    const replaceAll = vi.fn(() => Promise.resolve());
    await clearAllData({ replaceAll } as unknown as Repositories, []);
    expect(replaceAll).toHaveBeenCalledWith(
      expect.objectContaining({
        workouts: [],
        players: [],
        planProgress: [],
        sessionLogs: [],
        soundtrackPlans: [],
        ownTracks: [],
        songFeedback: [],
        rides: [],
        settings: null,
      }),
    );
  });

  it('removes only the keys of the app', () => {
    localStorage.clear();
    for (const key of ['hypercycling.a', 'spinning-tutor.b', 'hc.c', 'tour.d', 'someoneElse']) {
      localStorage.setItem(key, '1');
    }
    clearOwnKeys(localStorage);
    expect(Object.keys({ ...localStorage })).toEqual(['someoneElse']);
  });
});
