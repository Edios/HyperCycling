import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAN_SETTINGS, type PlanProgress, type ProgressEntry } from '../../domain/plan';
import type { SessionLog } from '../../domain/session-log';
import type { Repositories } from '../../domain/repositories';
import { useLastResult, type LastResult } from '../training/last-result';
import { deleteRide, planLinks } from './delete-ride';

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
  planLinks(plan(e), r, logs).length > 0;

describe('planLinks', () => {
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

  it('never touches a session skipped on purpose', () => {
    expect(linked(entry({ status: 'skipped' }), a)).toBe(false);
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
