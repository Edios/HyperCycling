import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanProgress } from '../../domain/plan';
import type { RideRecord } from '../../domain/ride';
import type { ActiveSession, SessionLog } from '../../domain/session-log';
import { METERED_SETTINGS } from '../test-settings';

const db = {
  logs: new Map<string, SessionLog>(),
  rides: new Map<string, RideRecord>(),
  progress: new Map<string, PlanProgress>(),
  /** The session of the ride as the last autosave left it. */
  active: undefined as ActiveSession | undefined,
  failActive: false,
  failLogs: false,
  failRides: false,
  failPlans: false,
  /** When set, history writes wait for it. */
  slow: undefined as Promise<void> | undefined,
};
const write = <T extends { id: string }>(to: Map<string, T>, item: T, fail: boolean) => {
  if (fail) return Promise.reject(new Error('QuotaExceededError'));
  to.set(item.id, item);
  return Promise.resolve();
};

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      workouts: { list: () => Promise.resolve([]) },
      settings: { get: () => Promise.resolve(METERED_SETTINGS), put: () => Promise.resolve() },
      players: { list: () => Promise.resolve([]) },
      sessionLogs: {
        get: (id: string) => Promise.resolve(db.logs.get(id)),
        put: async (l: SessionLog) => {
          await db.slow;
          await write(db.logs, l, db.failLogs);
        },
      },
      activeSession: {
        get: () =>
          db.failActive ? Promise.reject(new Error('blocked')) : Promise.resolve(db.active),
        clear: () => {
          if (db.failActive) return Promise.reject(new Error('blocked'));
          db.active = undefined;
          return Promise.resolve();
        },
      },
      rides: { put: (r: RideRecord) => write(db.rides, r, db.failRides) },
      planProgress: {
        get: (id: string) =>
          db.failPlans
            ? Promise.reject(new Error('blocked'))
            : Promise.resolve(db.progress.get(id)),
        put: (p: PlanProgress) => write(db.progress, p, db.failPlans),
      },
    }),
}));

vi.setConfig({ testTimeout: 20_000 });

import { builtinPlans, builtinWorkouts } from '../data/builtin';
import { resetSettingsForTests } from '../data/useSettings';
import { loadStoredResult, useLastResult, type LastResult } from '../training/last-result';
import { ResumePrompt } from '../setup/ResumePrompt';
import { SummaryScreen } from './SummaryScreen';
import { buildSessionLog } from './persist';
import { UnsavedRides } from './UnsavedRides';
import { clearUnsavedRides, storeRide, unsavedRides } from './unsaved-rides';

const plan = builtinPlans.find((p) => !p.loop)!;
const workout = builtinWorkouts.find((w) => w.category === 'progres')!;

function result(over: Partial<LastResult> = {}): LastResult {
  return {
    workout,
    riddenSec: 1200,
    completed: false,
    config: { background: 'basic', hud: 'solo', playerIds: [], music: false },
    players: [],
    startedAt: '2026-03-01T10:00:00.000Z',
    logId: 'log-1',
    ...over,
  };
}

/** One second of recording is enough: only its way through the storage matters here. */
const ride = { id: 'log-1', schemaVersion: 1 } as unknown as RideRecord;

function app(path = '/summary') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ResumePrompt />
      <UnsavedRides />
      <Routes>
        <Route path="/summary" element={<SummaryScreen />} />
        <Route path="*" element={<div data-testid="elsewhere" />} />
      </Routes>
    </MemoryRouter>,
  );
}

const failed = () => screen.findByText('This ride is not in your history yet');
const retry = () => fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

beforeEach(() => {
  db.logs.clear();
  db.rides.clear();
  db.progress.clear();
  db.failLogs = db.failRides = db.failPlans = db.failActive = false;
  db.active = undefined;
  db.slow = undefined;
  clearUnsavedRides();
  localStorage.clear();
  sessionStorage.clear();
  resetSettingsForTests();
  useLastResult.getState().clear();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('a ride that could not be saved', () => {
  it('says so and saves it with "Try again", once and under the same id', async () => {
    db.failLogs = true;
    useLastResult.getState().set(result());
    app();
    await failed();
    retry();
    await failed();
    expect(db.logs.size).toBe(0);

    db.failLogs = false;
    retry();
    expect(await screen.findByText('Ride saved.')).toBeInTheDocument();
    expect([...db.logs.keys()]).toEqual(['log-1']);
    expect(unsavedRides()).toHaveLength(0);
  });

  it('a failed recording counts as a failed save too', async () => {
    db.failRides = true;
    useLastResult.getState().set(result({ ride }));
    // The ride card needs a full record: only the storage is checked here.
    const { saveSessionLog } = await import('./persist');
    expect(await saveSessionLog(useLastResult.getState().result!)).toBe(false);
    expect(unsavedRides()[0]?.ride).toMatchObject({ id: 'log-1' });
    db.failRides = false;
    expect(await saveSessionLog(useLastResult.getState().result!)).toBe(true);
    expect(db.rides.get('log-1')).toMatchObject({ sessionLogId: 'log-1' });
  });

  it('a reload of the summary does not take the failed save for a saved ride', async () => {
    db.failLogs = true;
    useLastResult.getState().set(result());
    const first = app();
    await failed();
    first.unmount();

    useLastResult.setState({ result: loadStoredResult()! });
    app();
    await failed();
    db.failLogs = false;
    retry();
    await screen.findByText('Ride saved.');
    expect(db.logs.size).toBe(1);
  });

  it('leaving the summary keeps the ride: it is saved later without the rider', async () => {
    db.failLogs = true;
    useLastResult.getState().set(result());
    const first = app();
    await failed();
    fireEvent.click(screen.getByTestId('summary-back'));
    await screen.findByTestId('elsewhere');
    expect(await screen.findByText(/A ride is still not saved/)).toBeInTheDocument();
    first.unmount();

    db.failLogs = false; // the next start of the app
    app('/');
    expect(
      await screen.findByText('A ride that could not be saved earlier is now in your history.'),
    ).toBeInTheDocument();
    expect(db.logs.get('log-1')).toMatchObject({ riddenSec: 1200 });
    expect(unsavedRides()).toHaveLength(0);
  });

  it('leaving before a slow first save ends is not reported as a ride saved late', async () => {
    let finish = (): void => undefined;
    db.slow = new Promise((resolve) => (finish = resolve));
    useLastResult.getState().set(result());
    app();
    fireEvent.click(await screen.findByTestId('summary-back'));
    await screen.findByTestId('elsewhere');
    finish();
    await waitFor(() => expect(db.logs.size).toBe(1));
    await act(async () => {});
    expect(screen.queryByText(/could not be saved earlier/)).toBeNull();
    expect(unsavedRides()).toHaveLength(0);
  });

  it('without browser storage the ride stays in memory while the app is open', async () => {
    db.failLogs = true;
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    useLastResult.getState().set(result());
    app();
    await failed();
    expect(screen.getByText(/Keep the app open/)).toBeInTheDocument();
    expect(unsavedRides()).toHaveLength(1);
    setItem.mockRestore();
  });

  it('a stale shorter copy of a ride never replaces the longer one or its recording', async () => {
    const longer = { ...ride, blocks: ['longer'] } as unknown as RideRecord;
    db.logs.set('log-1', buildSessionLog(result({ riddenSec: 2700 }), '2026-03-01T10:45:00.000Z'));
    db.rides.set('log-1', longer);
    const save = (riddenSec: number) =>
      storeRide({ log: buildSessionLog(result({ riddenSec }), '2026-03-01T10:50:00.000Z'), ride });

    expect(await save(660)).toBe(true);
    expect(db.logs.get('log-1')?.riddenSec).toBe(2700);
    expect(db.rides.get('log-1')).toBe(longer);
    expect(unsavedRides()).toHaveLength(0);

    // The same length is a retry (the recording may have failed the first time), so it is written.
    expect(await save(2700)).toBe(true);
    expect(db.rides.get('log-1')).not.toBe(longer);
  });

  describe('together with the resume offer', () => {
    const MIN = 60_000;
    const ago = (min: number) => new Date(Date.now() - min * MIN).toISOString();
    const active = (savedAt: string, workoutId = workout.id): ActiveSession => ({
      workoutId,
      config: result().config,
      snapshot: { segmentIndex: 0, workoutElapsedSec: 100, riddenSec: 100, status: 'running' },
      savedAt,
      workout,
    });
    /** A finished ride whose end reached no storage but the copy. */
    const leaveUnsaved = (endedMin: number) =>
      localStorage.setItem(
        'hypercycling.unsavedRides',
        JSON.stringify([
          {
            log: {
              ...buildSessionLog(result({ startedAt: ago(endedMin + 20) }), ago(endedMin)),
            },
          },
        ]),
      );
    const settled = async () => {
      await waitFor(() => expect(unsavedRides()).toHaveLength(0));
      await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    };

    it.each([5, 300])('a ride finished %i min ago is saved once and not offered', async (min) => {
      leaveUnsaved(min);
      db.active = active(ago(min + 1));
      app('/');
      await settled();
      expect(screen.queryByTestId('resume-prompt')).toBeNull();
      expect([...db.logs.keys()]).toEqual(['log-1']);
      expect(db.active).toBeUndefined();
    });

    it('nor when it was resumed and nothing was stored since', async () => {
      leaveUnsaved(5);
      db.active = { ...active(ago(60)), rideId: 'log-1' };
      app('/');
      await settled();
      expect(screen.queryByTestId('resume-prompt')).toBeNull();
      expect(db.active).toBeUndefined();
    });

    it('nor while saving it still fails', async () => {
      db.failLogs = true;
      leaveUnsaved(300);
      db.active = active(ago(301));
      app('/');
      await screen.findByText(/A ride is still not saved/);
      await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
      expect(screen.queryByTestId('resume-prompt')).toBeNull();
      expect(db.active).toBeDefined();
      expect(db.logs.size).toBe(0);
    });

    it('"Try again" on the summary clears the old session as well', async () => {
      db.failLogs = db.failActive = true;
      db.active = active(ago(1));
      useLastResult.getState().set(result({ startedAt: ago(20) }));
      app();
      await failed();
      db.failLogs = db.failActive = false;
      retry();
      await screen.findByText('Ride saved.');
      expect(db.active).toBeUndefined();
    });

    it('another interrupted ride is still offered', async () => {
      leaveUnsaved(30);
      db.active = active(ago(5)); // started after the unsaved one ended
      app('/');
      expect(await screen.findByTestId('resume-prompt')).toBeInTheDocument();
      expect(db.active).toBeDefined();
    });
  });

  it('a plan ride too short to count shows no plan message', async () => {
    db.failLogs = db.failPlans = true;
    useLastResult
      .getState()
      .set(result({ riddenSec: 60, plan: { planId: plan.id, week: 1, slot: 'progres' } }));
    app();
    await failed();
    db.failLogs = db.failPlans = false;
    retry();
    await screen.findByText('Ride saved.');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a saved ride shows no message and leaves no copy', async () => {
    useLastResult.getState().set(result());
    app();
    await waitFor(() => expect(db.logs.size).toBe(1));
    await act(async () => {});
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('Ride saved.')).toBeNull();
    expect(unsavedRides()).toHaveLength(0);
  });

  it('the plan that could not be updated is told apart and ticked off by "Try again"', async () => {
    db.failPlans = true;
    const total = 24 * 3600; // long enough to count by itself
    useLastResult
      .getState()
      .set(result({ riddenSec: total, plan: { planId: plan.id, week: 1, slot: 'progres' } }));
    app();
    await screen.findByText('The ride is saved, but your plan was not updated');
    db.failPlans = false;
    retry();
    await waitFor(() => expect(db.progress.get(plan.id)?.entries).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(db.logs.size).toBe(1);
  });
});
