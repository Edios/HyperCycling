import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLAN_SETTINGS, type PlanProgress, type ProgressEntry } from '../../domain/plan';
import type { SessionLog } from '../../domain/session-log';
import type { Repositories } from '../../domain/repositories';
import { useLastResult, type LastResult } from '../training/last-result';
import { deleteRide, ridePlanChanges } from './delete-ride';

const ride = (id: string, endedAt: string, riddenSec = 1800, workoutId = 'w'): SessionLog => ({
  id,
  workoutId,
  startedAt: endedAt,
  endedAt,
  riddenSec,
  completed: true,
  playerIds: [],
  config: { background: 'basic', hud: 'solo', playerIds: [], music: false },
});
const plan = (...entries: ProgressEntry[]): PlanProgress[] => [
  {
    id: 'p',
    planId: 'p',
    startedAt: '2026-11-01T00:00:00.000Z',
    settings: DEFAULT_PLAN_SETTINGS,
    entries,
  },
];
const entry = (over: Partial<ProgressEntry> = {}): ProgressEntry => ({
  week: 1,
  slot: 'progres',
  workoutId: 'w',
  status: 'done',
  at: '2026-11-03T18:00:00.500Z',
  ...over,
});
const a = ride('a', '2026-11-03T18:00:00.000Z');
const linked = (e: ProgressEntry, r: SessionLog, logs = [r]) =>
  ridePlanChanges(plan(e), r, logs).length > 0;

describe('ride plan links', () => {
  it('trusts the ride named by the entry, whatever the times say', () => {
    expect(linked(entry({ logId: 'a', at: '2026-12-01T00:00:00.000Z' }), a)).toBe(true);
    expect(linked(entry({ logId: 'other' }), a)).toBe(false);
  });

  it('matches an older entry by workout, time and ridden seconds', () => {
    expect(linked(entry(), a)).toBe(true);
    expect(linked(entry({ riddenSec: 1800 }), a)).toBe(true);
    expect(linked(entry({ riddenSec: 1700 }), a)).toBe(false);
    expect(linked(entry({ workoutId: 'x' }), a)).toBe(false);
    expect(linked(entry({ at: '2026-11-03T19:30:00.000Z' }), a)).toBe(false);
    expect(linked(entry({ at: '2026-11-03T17:30:00.000Z' }), a)).toBe(false);
  });

  it('gives an older entry to the last ride before it, not to an earlier try', () => {
    const first = ride('first', '2026-11-03T17:40:00.000Z');
    expect(linked(entry(), first, [first, a])).toBe(false);
    expect(linked(entry(), a, [first, a])).toBe(true);
  });

  it('leaves a legacy link unresolved when rides tie, even with different durations', () => {
    const tied = ride('tied', a.endedAt, 900);
    expect(linked(entry({ riddenSec: a.riddenSec }), a, [a, tied])).toBe(false);
  });

  it('never touches a session skipped on purpose', () => {
    expect(linked(entry({ status: 'skipped' }), a)).toBe(false);
  });
});

describe('deleteRide and a repeated ride', () => {
  const b = ride('b', '2026-11-05T18:00:00.000Z', 1790);
  /** Deletes the ride and returns the plan entries left. */
  const entriesAfter = async (
    deleted: SessionLog,
    logs: SessionLog[],
    ...entries: ProgressEntry[]
  ): Promise<ProgressEntry[]> => {
    let stored = plan(...entries);
    const put = vi.fn(async (p: PlanProgress) => void (stored = [p]));
    await deleteRide(
      {
        planProgress: {
          list: async () => stored,
          get: async (id: string) => stored.find((p) => p.id === id),
          put,
        },
        sessionLogs: { list: async () => logs, remove: async () => {} },
        rides: { remove: async () => {} },
      } as unknown as Repositories,
      deleted,
    );
    expect(put).toHaveBeenCalledTimes(1);
    return stored[0]!.entries;
  };

  it('hands the tick to the other ride, whichever of the two is deleted', async () => {
    expect(await entriesAfter(a, [a, b], entry({ logId: 'a', cycle: 2 }))).toEqual([
      entry({ logId: 'b', cycle: 2, at: b.endedAt, riddenSec: 1790 }),
    ]);
    expect(await entriesAfter(b, [a, b], entry({ logId: 'b' }))).toEqual([
      entry({ logId: 'a', at: a.endedAt, riddenSec: 1800 }),
    ]);
  });

  it('keeps an older entry, which names no ride, as well', async () => {
    expect(await entriesAfter(a, [a, b], entry())).toMatchObject([{ status: 'done', logId: 'b' }]);
  });

  it('counts the ride that started the plan, stored a moment before it', async () => {
    const first = ride('first', '2026-10-31T23:59:58.000Z');
    expect(await entriesAfter(a, [first, a], entry({ logId: 'a' }))).toMatchObject([
      { logId: 'first' },
    ]);
  });

  it('takes the nearest ride', async () => {
    const far = ride('far', '2026-11-20T18:00:00.000Z');
    expect(await entriesAfter(a, [far, a, b], entry({ logId: 'a' }))).toMatchObject([
      { logId: 'b' },
    ]);
  });

  it.each([
    ['of another workout', { ...b, workoutId: 'x' }],
    ['cut short', { ...b, completed: false, riddenSec: 600 }],
    ['from before the plan', { ...b, endedAt: '2026-10-05T18:00:00.000Z' }],
  ])('opens the session again when the other ride is %s', async (_, other) => {
    expect(await entriesAfter(a, [a, other], entry({ logId: 'a' }))).toEqual([]);
  });

  it('uses the plan cutoff and input order for equally near replacements', () => {
    const earlier = ride('earlier', '2026-11-01T18:00:00.000Z');
    const [first] = plan(entry({ logId: 'a' }));
    const later = { ...first!, id: 'later', startedAt: '2026-11-02T00:00:00.000Z' };
    expect(
      ridePlanChanges([first!, later], a, [earlier, a, b]).map((c) => c.replacement?.id),
    ).toEqual(['earlier', 'b']);
    expect(ridePlanChanges([first!], a, [b, a, earlier])[0]?.replacement?.id).toBe('b');
  });

  it('does not replace a ride with one already linked by a legacy entry', async () => {
    const second = entry({ week: 2, at: b.endedAt });
    expect(await entriesAfter(a, [a, b], entry({ logId: 'a' }), second)).toEqual([second]);
  });

  it('updates multiple slots of the same plan together and keeps untouched entries in order', async () => {
    const first = entry({ logId: 'a', week: 1 });
    const second = entry({ logId: 'a', week: 2 });
    const untouched = entry({ status: 'skipped', week: 3 });
    expect(await entriesAfter(a, [a, b], first, untouched, second)).toEqual([
      untouched,
      { ...first, logId: b.id, at: b.endedAt, riddenSec: b.riddenSec },
      { ...second, logId: b.id, at: b.endedAt, riddenSec: b.riddenSec },
    ]);
  });

  it('does not use one ride for two sessions', async () => {
    const second = entry({ week: 2, logId: 'b' });
    expect(await entriesAfter(a, [a, b], entry({ logId: 'a' }), second)).toEqual([second]);
  });
});

describe('deleteRide and the last result', () => {
  const repos = {
    planProgress: { list: async () => [] },
    sessionLogs: { list: async () => [a], remove: async () => {} },
    rides: { remove: async () => {} },
  } as unknown as Repositories;
  const keep = (logId: string): void =>
    useLastResult.getState().set({ logId, players: [] } as unknown as LastResult);
  const stored = () => sessionStorage.getItem('hypercycling.lastResult');

  it('drops the copy of the deleted ride, also from session storage', async () => {
    keep('a');
    await deleteRide(repos, a);
    expect(useLastResult.getState().result).toBeUndefined();
    expect(stored()).toBeNull();
  });

  it('leaves the result of another ride', async () => {
    keep('b');
    await deleteRide(repos, a);
    expect(useLastResult.getState().result?.logId).toBe('b');
    expect(stored()).toContain('"logId":"b"');
    useLastResult.getState().clear();
  });
});
