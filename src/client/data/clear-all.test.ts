import { describe, expect, it, vi } from 'vitest';
import type { Repositories } from '../../domain/repositories';
import { clearAllData, clearOwnKeys } from './clear-all';

describe('clearAllData', () => {
  it('replaces everything with nothing, then removes the ride recordings', async () => {
    const calls: string[] = [];
    const replaceAll = vi.fn(() => {
      calls.push('replaceAll');
      return Promise.resolve();
    });
    const repos = {
      replaceAll,
      rides: {
        list: () => Promise.resolve([{ id: 'r1' }, { id: 'r2' }]),
        remove: (id: string) => {
          calls.push(id);
          return Promise.resolve();
        },
      },
    } as unknown as Repositories;

    await clearAllData(repos, []);

    expect(calls).toEqual(['replaceAll', 'r1', 'r2']);
    expect(replaceAll).toHaveBeenCalledWith(
      expect.objectContaining({
        workouts: [],
        players: [],
        planProgress: [],
        sessionLogs: [],
        soundtrackPlans: [],
        ownTracks: [],
        songFeedback: [],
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
