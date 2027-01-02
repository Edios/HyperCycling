import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PLAN_SETTINGS,
  EASY_RIDE_ID,
  type Plan,
  type PlanProgress,
  type ProgressEntry,
} from '../../domain/plan';
import type { Player } from '../../domain/player';
import { withTabata } from '../../domain/finisher';
import { flattenWorkout } from '../../domain/segments';
import type { SessionLog } from '../../domain/session-log';
import type { RideRecord } from '../../domain/ride';
import { buildRideRecord, createRideRecorder } from '../training/ride-recorder';
import { DEFAULT_SETTINGS, type Settings } from '../../domain/settings';
import { METERED_SETTINGS } from '../test-settings';

interface Db {
  settings?: Settings;
  players: Player[];
  progress: PlanProgress[];
  logs: SessionLog[];
  rides: RideRecord[];
  playerPuts: Player[];
  progressPuts: PlanProgress[];
  gets: number;
  failGetNo?: number;
}
const db: Db = {
  players: [],
  progress: [],
  logs: [],
  rides: [],
  playerPuts: [],
  progressPuts: [],
  gets: 0,
};

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      workouts: { list: () => Promise.resolve([]) },
      settings: { get: () => Promise.resolve(db.settings), put: () => Promise.resolve() },
      players: {
        list: () => Promise.resolve(db.players),
        put: (p: Player) => {
          db.playerPuts.push(p);
          return Promise.resolve();
        },
      },
      planProgress: {
        get: (id: string) => {
          db.gets += 1;
          if (db.gets === db.failGetNo) return Promise.reject(new Error('disk'));
          return Promise.resolve(db.progress.find((p) => p.planId === id));
        },
        put: (p: PlanProgress) => {
          db.progressPuts.push(p);
          db.progress = [...db.progress.filter((x) => x.planId !== p.planId), p];
          return Promise.resolve();
        },
      },
      activeSession: { get: () => Promise.resolve(undefined), clear: () => Promise.resolve() },
      sessionLogs: {
        get: (id: string) => Promise.resolve(db.logs.find((l) => l.id === id)),
        put: (l: SessionLog) => {
          db.logs.push(l);
          return Promise.resolve();
        },
      },
      rides: {
        put: (r: RideRecord) => {
          db.rides.push(r);
          return Promise.resolve();
        },
      },
    }),
}));

vi.setConfig({ testTimeout: 20_000 });

import { builtinPlans, builtinWorkouts } from '../data/builtin';
import { resetSettingsForTests } from '../data/useSettings';
import { useLastResult, type LastResult } from '../training/last-result';
import {
  consumeAutostart,
  keepForAgain,
  resetRideAgainForTests,
  rideNowRequested,
} from '../training/ride-again';
import { RIDE_ORIGIN_KEY } from '../training/ride-origin';
import { useSessionStore, type SessionRuntime } from '../training/session-store';
import { testRiderOf } from './model';
import { SummaryScreen } from './SummaryScreen';

const plan = builtinPlans.find(
  (p) => !p.loop && p.weeks[0]?.sessions.some((s) => s.slot === 'freestyle'),
) as Plan;
const progresWorkout = builtinWorkouts.find((w) => w.category === 'progres')!;
const freestyleWorkout = builtinWorkouts.find(
  (w) => w.category === 'freestyle' && w.id !== 'ramp-test',
)!;
const ramp = builtinWorkouts.find((w) => w.id === 'ramp-test')!;
const twenty = builtinWorkouts.find((w) => w.id === 'ftp-test-20')!;
const twoByEight = builtinWorkouts.find((w) => w.id === 'ftp-test-2x8')!;
const mirek: Player = { id: 'p1', name: 'Mirek', ftp: 270, isMe: true };
const ania: Player = { id: 'p2', name: 'Ania', ftp: 190 };

function totalOf(w: Parameters<typeof flattenWorkout>[0]): number {
  return flattenWorkout(w).reduce((s, x) => s + x.durationSec, 0);
}

function result(over: Partial<LastResult> = {}): LastResult {
  const workout = over.workout ?? progresWorkout;
  return {
    workout,
    riddenSec: totalOf(workout),
    completed: true,
    config: { background: 'basic', hud: 'solo', playerIds: [], music: false },
    players: [mirek, ania],
    startedAt: '2026-03-01T10:00:00.000Z',
    ...over,
  };
}

function freshProgress(entries: ProgressEntry[] = []): PlanProgress {
  return {
    id: plan.id,
    planId: plan.id,
    startedAt: '2026-01-01T00:00:00.000Z',
    settings: DEFAULT_PLAN_SETTINGS,
    entries,
  };
}

function Where() {
  const loc = useLocation();
  return (
    <>
      <div data-testid="where">{loc.pathname + loc.search}</div>
      <div data-testid="where-state">{JSON.stringify(loc.state)}</div>
    </>
  );
}

function renderSummary(strict = false) {
  const tree = (
    <MemoryRouter initialEntries={['/summary']}>
      <Routes>
        <Route path="/summary" element={<SummaryScreen />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

const planRef = { planId: plan.id, week: 1, slot: 'progres' as const };

beforeEach(() => {
  db.settings = { ...METERED_SETTINGS, activePlanId: plan.id };
  db.players = [mirek, ania];
  db.progress = [freshProgress()];
  db.logs = [];
  db.rides = [];
  db.playerPuts = [];
  db.progressPuts = [];
  db.gets = 0;
  delete db.failGetNo;
  resetSettingsForTests();
  useLastResult.getState().clear();
  sessionStorage.removeItem(RIDE_ORIGIN_KEY);
  resetRideAgainForTests();
  useSessionStore.getState().stop();
});

const toggle = () => screen.findByRole('switch', { name: 'Count toward plan' });
const noToggle = () =>
  expect(screen.queryByRole('switch', { name: 'Count toward plan' })).not.toBeInTheDocument();

describe('SummaryScreen', () => {
  it('shows name, status, floored ridden time, chart and players', async () => {
    useLastResult.getState().set(result({ riddenSec: 125.9, completed: false, plan: planRef }));
    renderSummary();
    expect(await screen.findByTestId('summary-name')).toHaveTextContent(progresWorkout.name);
    expect(screen.getByTestId('summary-status')).toHaveTextContent('Ended early');
    expect(screen.getByTestId('summary-ridden')).toHaveTextContent('2:05');
    expect(screen.getByTestId('profile-chart')).toBeInTheDocument();
    expect(screen.getByText('Mirek')).toBeInTheDocument();
    expect(screen.getByText('Ania')).toBeInTheDocument();
  });

  it('explains that there is no finished ride instead of redirecting', async () => {
    renderSummary();
    expect(
      await screen.findByRole('heading', { name: 'No finished ride yet' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the start page' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('labels the big time', async () => {
    useLastResult.getState().set(result({ plan: planRef }));
    renderSummary();
    expect(await screen.findByTestId('summary-ridden-label')).toHaveTextContent('Time ridden');
  });

  describe('reload and short rides', () => {
    it('a restored result shows the summary but writes and counts nothing again', async () => {
      useLastResult.getState().set(result({ plan: planRef }));
      // Simulates the page after F5: the result comes back from session storage.
      useLastResult.setState({ result: { ...result({ plan: planRef }), restored: true } });
      renderSummary();
      await screen.findByTestId('summary-name');
      await new Promise((r) => setTimeout(r, 30));
      expect(db.logs).toHaveLength(0);
      expect(db.progressPuts).toHaveLength(0);
      noToggle();
    });

    it('a plan ride shorter than 2 minutes is not credited and says why', async () => {
      useLastResult.getState().set(result({ plan: planRef, riddenSec: 90, completed: false }));
      renderSummary();
      expect(await screen.findByTestId('count-short')).toHaveTextContent('2 minutes');
      noToggle();
      await waitFor(() => expect(db.logs).toHaveLength(1));
      expect(db.progressPuts).toHaveLength(0);
    });
  });

  describe('skipped blocks', () => {
    it('a plan session skipped through in seconds is logged as such and not ticked off', async () => {
      const total = totalOf(progresWorkout);
      useLastResult
        .getState()
        .set(result({ plan: planRef, riddenSec: 19, reachedSec: total, completed: false }));
      renderSummary();
      expect(await screen.findByTestId('summary-ridden')).toHaveTextContent('0:19');
      expect(screen.getByTestId('count-short')).toBeInTheDocument();
      noToggle();
      await waitFor(() => expect(db.logs).toHaveLength(1));
      expect(db.logs[0]).toMatchObject({ riddenSec: 19, completed: false });
      expect(db.progressPuts).toHaveLength(0);
    });

    it('a counted ride keeps its ridden time in the plan entry', async () => {
      const riddenSec = totalOf(progresWorkout) * 0.9;
      useLastResult.getState().set(result({ plan: planRef, riddenSec }));
      renderSummary();
      await waitFor(() => expect(db.progressPuts).toHaveLength(1));
      expect(db.progressPuts[0]!.entries.at(-1)).toMatchObject({ status: 'done', riddenSec });
    });
  });

  describe('count toward plan', () => {
    it('plan session at 100 % defaults on and shows plan, week and slot', async () => {
      useLastResult.getState().set(result({ plan: planRef }));
      renderSummary();
      expect(await toggle()).toBeChecked();
      expect(screen.getByTestId('count-detail')).toHaveTextContent(
        `${plan.name} · week 1 · Progres`,
      );
    });

    it('plan session below 80 % defaults off', async () => {
      const total = totalOf(progresWorkout);
      useLastResult
        .getState()
        .set(result({ plan: planRef, riddenSec: total * 0.5, completed: false }));
      renderSummary();
      expect(await toggle()).not.toBeChecked();
    });

    it('exactly 80 % defaults on', async () => {
      const total = totalOf(progresWorkout);
      useLastResult
        .getState()
        .set(result({ plan: planRef, riddenSec: total * 0.8, completed: false }));
      renderSummary();
      expect(await toggle()).toBeChecked();
    });

    it('freestyle outside the plan counts when the open week has a free freestyle slot', async () => {
      useLastResult.getState().set(result({ workout: freestyleWorkout }));
      renderSummary();
      expect(await toggle()).toBeChecked();
      expect(screen.getByTestId('count-detail')).toHaveTextContent('Freestyle');
    });

    it('the optional easy ride of the plan never ticks off the Freestyle session by itself', async () => {
      const easy = builtinWorkouts.find((w) => w.id === EASY_RIDE_ID)!;
      useLastResult.getState().set(result({ workout: easy }));
      renderSummary();
      expect(await toggle()).not.toBeChecked();
      expect(db.progressPuts).toHaveLength(0);
    });

    it('freestyle outside the plan below 80 % defaults off', async () => {
      useLastResult
        .getState()
        .set(result({ workout: freestyleWorkout, riddenSec: 130, completed: false }));
      renderSummary();
      expect(await toggle()).not.toBeChecked();
    });

    it('is hidden for freestyle when the freestyle slot is already done', async () => {
      const done = (slot: 'progres' | 'freestyle'): ProgressEntry => ({
        week: 1,
        slot,
        workoutId: 'x',
        status: 'done',
        at: '2026-01-02T00:00:00.000Z',
      });
      db.progress = [freshProgress([done('freestyle')])];
      useLastResult.getState().set(result({ workout: freestyleWorkout }));
      renderSummary();
      await screen.findByTestId('summary-name');
      noToggle();
    });

    it('is hidden for a progres workout ridden outside the plan', async () => {
      useLastResult.getState().set(result({ workout: progresWorkout }));
      renderSummary();
      await screen.findByTestId('summary-name');
      noToggle();
    });

    it('is hidden without an active plan', async () => {
      db.settings = { ...METERED_SETTINGS };
      useLastResult.getState().set(result({ workout: freestyleWorkout }));
      renderSummary();
      await screen.findByTestId('summary-name');
      noToggle();
    });
  });

  describe('ride (T6)', () => {
    function recordedRide(id: string): RideRecord {
      let clock = 0;
      const r = createRideRecorder(undefined, () => clock);
      r.run();
      for (let i = 0; i < 40; i++) {
        clock += 1000;
        r.catchUp({ powerW: 200 + i, cadenceRpm: 90, hrBpm: 150, targetW: 210, segmentIndex: 0 });
      }
      return buildRideRecord(r.data(), {
        id,
        workoutId: progresWorkout.id,
        startedAt: '2026-03-01T10:00:00.000Z',
        endedAt: '2026-03-01T10:01:00.000Z',
        ftp: 270,
        hrMax: 190,
        blocks: [{ segmentIndex: 0, score: 80, met: true, measuredSec: 40 }],
      })!;
    }

    it('shows the ride card, saves the ride under the log id and downloads its JSON', async () => {
      useLastResult.getState().set(result({ logId: 'log-7', ride: recordedRide('log-7') }));
      renderSummary();
      const card = await screen.findByTestId('summary-ride');
      expect(screen.getByTestId('ride-avg-power')).toHaveTextContent('220 W');
      expect(screen.getByTestId('ride-np')).toHaveTextContent(/^\d+ W$/);
      expect(screen.getByTestId('ride-hr')).toHaveTextContent('150 / 150 bpm');
      expect(screen.getByTestId('ride-chart')).toBeInTheDocument();
      expect(screen.getByTestId('ride-zones')).toBeInTheDocument();
      await waitFor(() => expect(db.rides).toHaveLength(1));
      expect(db.logs[0]!.id).toBe('log-7');
      expect(db.rides[0]).toMatchObject({ id: 'log-7', sessionLogId: 'log-7' });

      const create = vi.fn(() => 'blob:ride');
      const revoke = vi.fn();
      const urlBefore = {
        createObjectURL: URL.createObjectURL,
        revokeObjectURL: URL.revokeObjectURL,
      };
      Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      fireEvent.click(screen.getByRole('button', { name: 'Download ride (JSON)' }));
      expect(click).toHaveBeenCalledTimes(1);
      const blob = (create.mock.calls[0] as unknown as [Blob])[0];
      const text = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.readAsText(blob);
      });
      const json = JSON.parse(text) as RideRecord;
      expect(json).toMatchObject({ id: 'log-7', schemaVersion: 1 });
      click.mockRestore();
      Object.assign(URL, urlBefore);
      expect(card).toHaveTextContent('Saved on this device only.');
    });

    it('downloads the ride as a FIT file, with or without the heart rate', async () => {
      useLastResult.getState().set(result({ logId: 'log-8', ride: recordedRide('log-8') }));
      renderSummary();
      await screen.findByTestId('summary-ride');
      const create = vi.fn(() => 'blob:fit');
      const urlBefore = {
        createObjectURL: URL.createObjectURL,
        revokeObjectURL: URL.revokeObjectURL,
      };
      Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      const names: string[] = [];
      const create2 = create as unknown as { mock: { calls: [Blob][] } };
      const read = (blob: Blob) =>
        new Promise<Uint8Array>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
          reader.readAsArrayBuffer(blob);
        });
      const anchors = vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
        const el = Document.prototype.createElement.call(document, tag) as HTMLElement;
        if (tag === 'a') {
          Object.defineProperty(el, 'download', {
            set: (v: string) => names.push(v),
            get: () => '',
          });
        }
        return el;
      }) as typeof document.createElement);

      fireEvent.click(screen.getByRole('button', { name: 'Download FIT file' }));
      await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
      const withHr = await read(create2.mock.calls[0]![0]);
      expect(String.fromCharCode(...withHr.slice(8, 12))).toBe('.FIT');
      expect(names[0]).toMatch(/^hypercycling-ride-.*\.fit$/);

      fireEvent.click(screen.getByRole('switch', { name: 'Heart rate in the FIT file' }));
      fireEvent.click(screen.getByRole('button', { name: 'Download FIT file' }));
      await waitFor(() => expect(click).toHaveBeenCalledTimes(2));
      const withoutHr = await read(create2.mock.calls[1]![0]);
      // One byte less per record (and in the laps and session): the heart rate is really gone.
      expect(withoutHr.length).toBeLessThan(withHr.length);
      expect(screen.getByRole('link', { name: 'Open the upload page' })).toHaveAttribute(
        'href',
        'https://www.strava.com/upload/select',
      );
      anchors.mockRestore();
      click.mockRestore();
      Object.assign(URL, urlBefore);
    });

    it('a ride without sensors shows no card and saves no ride', async () => {
      useLastResult.getState().set(result());
      renderSummary();
      await waitFor(() => expect(db.logs).toHaveLength(1));
      expect(screen.queryByTestId('summary-ride')).toBeNull();
      expect(db.rides).toHaveLength(0);
    });
  });

  describe('persistence', () => {
    const progressNow = () => db.progress.find((p) => p.planId === plan.id)!;

    it('writes the log and a done entry as soon as the summary opens', async () => {
      useLastResult.getState().set(
        result({
          plan: planRef,
          players: [mirek],
          config: { background: 'basic', hud: 'players', playerIds: ['p1'], music: false },
        }),
      );
      renderSummary();
      await toggle();
      await waitFor(() => expect(db.progressPuts).toHaveLength(1));
      expect(db.logs).toHaveLength(1);
      const log = db.logs[0]!;
      expect(log).toMatchObject({
        workoutId: progresWorkout.id,
        startedAt: '2026-03-01T10:00:00.000Z',
        riddenSec: totalOf(progresWorkout),
        completed: true,
        playerIds: ['p1'],
        config: { background: 'basic', hud: 'players', playerIds: ['p1'], music: false },
      });
      expect(log.id).toBeTruthy();
      expect(Number.isNaN(Date.parse(log.endedAt))).toBe(false);
      expect(progressNow().entries).toEqual([
        expect.objectContaining({
          week: 1,
          slot: 'progres',
          workoutId: progresWorkout.id,
          status: 'done',
        }),
      ]);
    });

    it('keeps the log and the entry when the screen closes without a button', async () => {
      useLastResult.getState().set(result({ plan: planRef }));
      const { unmount } = renderSummary();
      await toggle();
      await waitFor(() => expect(db.progressPuts).toHaveLength(1));
      unmount();
      await new Promise((r) => setTimeout(r, 30));
      expect(db.logs).toHaveLength(1);
      expect(progressNow().entries).toHaveLength(1);
    });

    it('below 80 % only the log is written', async () => {
      useLastResult.getState().set(result({ plan: planRef, riddenSec: 130, completed: false }));
      renderSummary();
      await toggle();
      await waitFor(() => expect(db.logs).toHaveLength(1));
      await new Promise((r) => setTimeout(r, 30));
      expect(db.progressPuts).toHaveLength(0);
    });

    it('turning the toggle off removes the entry and on writes it again', async () => {
      useLastResult.getState().set(result({ plan: planRef }));
      renderSummary();
      const sw = await toggle();
      await waitFor(() => expect(progressNow().entries).toHaveLength(1));
      fireEvent.click(sw);
      await waitFor(() => expect(progressNow().entries).toHaveLength(0));
      fireEvent.click(sw);
      await waitFor(() => expect(progressNow().entries).toHaveLength(1));
      expect(db.logs).toHaveLength(1);
    });

    it('turning the toggle off restores the entry it replaced', async () => {
      const earlier: ProgressEntry = {
        week: 1,
        slot: 'progres',
        workoutId: 'earlier',
        status: 'done',
        at: '2026-02-01T00:00:00.000Z',
      };
      db.progress = [freshProgress([earlier])];
      useLastResult.getState().set(result({ plan: planRef }));
      renderSummary();
      const sw = await toggle();
      await waitFor(() => expect(progressNow().entries[0]?.workoutId).toBe(progresWorkout.id));
      fireEvent.click(sw);
      await waitFor(() => expect(progressNow().entries).toEqual([earlier]));
    });

    it('StrictMode writes the log and the entry once', async () => {
      useLastResult.getState().set(result({ plan: planRef }));
      renderSummary(true);
      await toggle();
      await waitFor(() => expect(db.progressPuts).toHaveLength(1));
      await new Promise((r) => setTimeout(r, 30));
      expect(db.logs).toHaveLength(1);
      expect(db.progressPuts).toHaveLength(1);
    });

    it('the buttons only navigate, even when double clicked', async () => {
      useLastResult.getState().set(result({ plan: planRef }));
      renderSummary(true);
      await toggle();
      await waitFor(() => expect(db.progressPuts).toHaveLength(1));
      const btn = screen.getByRole('button', { name: 'Done · back to Plan' });
      fireEvent.click(btn);
      fireEvent.click(btn);
      await screen.findByTestId('where');
      await new Promise((r) => setTimeout(r, 30));
      expect(db.logs).toHaveLength(1);
      expect(db.progressPuts).toHaveLength(1);
    });

    it('without a remembered tab, Done fits the ride: Freestyle list, Experience list', async () => {
      useLastResult.getState().set(result());
      const { unmount } = renderSummary();
      fireEvent.click(await screen.findByRole('button', { name: 'Done · back to Workouts' }));
      expect(await screen.findByTestId('where')).toHaveTextContent('/freestyle');
      unmount();

      useLastResult.getState().set(result({ experienceId: 'neon-grid-45' }));
      renderSummary();
      fireEvent.click(await screen.findByRole('button', { name: 'Done · back to Experience' }));
      expect(await screen.findByTestId('where')).toHaveTextContent('/experiences');
    });

    it('Ride again after a reload (no kept ride) rides at once with the same plan query', async () => {
      useLastResult.getState().set(result({ plan: { ...planRef, week: 2 } }));
      renderSummary();
      await toggle();
      fireEvent.click(screen.getByRole('button', { name: 'Ride again' }));
      expect(await screen.findByTestId('where')).toHaveTextContent(
        `/setup/${progresWorkout.id}?plan=${plan.id}&week=2&slot=progres`,
      );
      expect(rideNowRequested(progresWorkout.id)).toBe(true);
    });

    it('Ride again through the setup keeps the Tabata that was added to the ride', async () => {
      const workout = withTabata(freestyleWorkout, DEFAULT_SETTINGS.effortTable);
      useLastResult.getState().set(result({ workout }));
      renderSummary();
      await toggle();
      fireEvent.click(screen.getByRole('button', { name: 'Ride again' }));
      expect(await screen.findByTestId('where')).toHaveTextContent(`/setup/${workout.id}`);
      expect(screen.getByTestId('where-state')).toHaveTextContent('"tabata":true');
    });

    it('Ride again on a smart trainer that is gone asks in the setup, not in the ride', async () => {
      db.settings = { ...METERED_SETTINGS, resistanceMode: 'smart' };
      resetSettingsForTests();
      useLastResult.getState().set(result({ plan: planRef }));
      keepForAgain({
        workout: progresWorkout,
        plan: planRef,
        options: { sounds: true, coach: true, bike: 'smart' },
      } as unknown as SessionRuntime);
      renderSummary();
      await toggle();
      fireEvent.click(screen.getByRole('button', { name: 'Ride again' }));
      expect(await screen.findByTestId('where')).toHaveTextContent(
        `/setup/${progresWorkout.id}?plan=${plan.id}&week=1&slot=progres`,
      );
      expect(rideNowRequested(progresWorkout.id)).toBe(true);
      expect(consumeAutostart()).toBe(false);
    });

    it('Ride again keeps a later cycle in the query', async () => {
      useLastResult.getState().set(result({ plan: { ...planRef, cycle: 2 } }));
      renderSummary();
      await toggle();
      fireEvent.click(screen.getByRole('button', { name: 'Ride again' }));
      expect(await screen.findByTestId('where')).toHaveTextContent('&slot=progres&cycle=2');
    });

    it('Ride again without a plan has no query', async () => {
      useLastResult.getState().set(result({ workout: freestyleWorkout }));
      renderSummary();
      await toggle();
      fireEvent.click(screen.getByRole('button', { name: 'Ride again' }));
      expect(await screen.findByTestId('where')).toHaveTextContent(`/setup/${freestyleWorkout.id}`);
    });

    it('Done goes back to the tab the ride was started from, with its name', async () => {
      sessionStorage.setItem(RIDE_ORIGIN_KEY, '/');
      useLastResult.getState().set(result({ plan: planRef }));
      renderSummary();
      fireEvent.click(await screen.findByRole('button', { name: 'Done · back to Start' }));
      expect(await screen.findByTestId('where')).toHaveTextContent(/^\/$/);
    });

    it('Escape is Done (the ride is already saved)', async () => {
      sessionStorage.setItem(RIDE_ORIGIN_KEY, '/freestyle');
      useLastResult.getState().set(result({ workout: freestyleWorkout }));
      renderSummary();
      await screen.findByRole('button', { name: 'Done · back to Workouts' });
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(await screen.findByTestId('where')).toHaveTextContent('/freestyle');
      await waitFor(() => expect(useLastResult.getState().result).toBeUndefined());
    });

    it('Escape while typing does not leave', async () => {
      useLastResult.getState().set(result({ workout: freestyleWorkout }));
      renderSummary();
      await screen.findByTestId('summary-back');
      const input = document.createElement('input');
      document.body.append(input);
      fireEvent.keyDown(input, { key: 'Escape' });
      expect(screen.getByTestId('summary-screen')).toBeInTheDocument();
      input.remove();
    });

    it('Ride again with the kept ride loads it and goes straight to the countdown', async () => {
      const kept = {
        workout: freestyleWorkout,
        segments: flattenWorkout(freestyleWorkout),
        config: { background: 'basic', hud: 'solo', playerIds: [], music: false },
        players: [],
      } as unknown as SessionRuntime;
      keepForAgain(kept);
      useLastResult.getState().set(result({ workout: freestyleWorkout }));
      renderSummary();
      fireEvent.click(await screen.findByRole('button', { name: 'Ride again' }));
      expect(await screen.findByTestId('where')).toHaveTextContent('/train');
      expect(useSessionStore.getState().runtime?.workout.id).toBe(freestyleWorkout.id);
      expect(consumeAutostart()).toBe(true);
    });

    it('counting a freestyle ride records the freestyle slot of the open week', async () => {
      useLastResult.getState().set(result({ workout: freestyleWorkout }));
      renderSummary();
      await toggle();
      await waitFor(() => expect(db.progressPuts).toHaveLength(1));
      expect(db.progressPuts[0]!.entries[0]).toMatchObject({
        slot: 'freestyle',
        workoutId: freestyleWorkout.id,
        status: 'done',
      });
    });

    it('turning off uses the slot the on write resolved, even if the active cycle moved', async () => {
      const loop = builtinPlans.find(
        (p) => p.loop && p.weeks[0]?.sessions.some((x) => x.slot === 'freestyle'),
      ) as Plan;
      const entries: ProgressEntry[] = loop.weeks.flatMap((w, i) =>
        w.sessions
          .filter((x) => !(i === 0 && x.slot === 'freestyle'))
          .map((x) => ({
            week: i + 1,
            slot: x.slot,
            workoutId: x.workoutId,
            status: 'done' as const,
            at: '2026-02-01T00:00:00.000Z',
          })),
      );
      db.settings = { ...METERED_SETTINGS, activePlanId: loop.id };
      db.progress = [{ ...freshProgress(entries), id: loop.id, planId: loop.id }];
      useLastResult.getState().set(result({ workout: freestyleWorkout }));
      renderSummary();
      const sw = await toggle();
      // Counting closes cycle 1, so a recomputed cycle would now be 2.
      await waitFor(() => expect(db.progressPuts).toHaveLength(1));
      expect(db.progressPuts[0]!.entries).toHaveLength(entries.length + 1);
      fireEvent.click(sw);
      await waitFor(() => expect(db.progressPuts).toHaveLength(2));
      expect(db.progressPuts[1]!.entries).toHaveLength(entries.length);
    });

    it('off removes nothing when the on write failed before it captured the entry', async () => {
      db.failGetNo = 2; // 1st get loads the screen, 2nd is the on write
      useLastResult.getState().set(result({ plan: planRef }));
      renderSummary();
      const sw = await toggle();
      await waitFor(() => expect(db.gets).toBeGreaterThanOrEqual(2));
      fireEvent.click(sw);
      await new Promise((r) => setTimeout(r, 50));
      expect(db.progressPuts).toHaveLength(0);
    });

    describe('looping plan', () => {
      const loop = builtinPlans.find((p) => p.loop) as Plan;
      const allDone = (): ProgressEntry[] =>
        loop.weeks.flatMap((w, i) =>
          w.sessions.map((s) => ({
            week: i + 1,
            slot: s.slot,
            workoutId: s.workoutId,
            status: 'done' as const,
            at: '2026-02-01T00:00:00.000Z',
          })),
        );
      const first = loop.weeks[0]!.sessions[0]!;
      const startedIn = (cycle: number) =>
        result({
          workout: builtinWorkouts.find((w) => w.id === first.workoutId)!,
          plan: { planId: loop.id, week: 1, slot: first.slot, cycle },
        });

      beforeEach(() => {
        db.settings = { ...METERED_SETTINGS, activePlanId: loop.id };
        // Cycle 1 is closed, so cycle 2 is the active pass.
        db.progress = [{ ...freshProgress(allDone()), id: loop.id, planId: loop.id }];
      });

      it('re-riding an older cycle records that cycle, not the current one', async () => {
        useLastResult.getState().set(startedIn(1));
        renderSummary();
        await toggle();
        await waitFor(() => expect(db.progressPuts).toHaveLength(1));
        const entries = db.progressPuts[0]!.entries;
        expect(entries).toHaveLength(allDone().length);
        expect(entries.some((e) => e.cycle === 2)).toBe(false);
      });

      it('a ride started in the current cycle records that cycle', async () => {
        useLastResult.getState().set(startedIn(2));
        renderSummary();
        await toggle();
        await waitFor(() => expect(db.progressPuts).toHaveLength(1));
        expect(db.progressPuts[0]!.entries.filter((e) => e.cycle === 2)).toHaveLength(1);
      });
    });
  });

  describe('FTP test', () => {
    const best = () => screen.findByLabelText('Best 1-minute power (W)');

    it('is hidden for ordinary workouts', async () => {
      useLastResult.getState().set(result());
      renderSummary();
      await screen.findByTestId('summary-name');
      expect(screen.queryByLabelText('Best 1-minute power (W)')).not.toBeInTheDocument();
    });

    it('is hidden when the equipment shows no watts', async () => {
      db.settings = {
        ...METERED_SETTINGS,
        equipment: { ...METERED_SETTINGS.equipment, showsWatts: false },
      };
      useLastResult.getState().set(result({ workout: ramp }));
      renderSummary();
      await screen.findByTestId('summary-name');
      expect(screen.queryByLabelText('Best 1-minute power (W)')).not.toBeInTheDocument();
    });

    it('is hidden on a summary restored after a reload, so it cannot overwrite a newer FTP', async () => {
      useLastResult.setState({ result: { ...result({ workout: ramp }), restored: true } });
      renderSummary();
      await screen.findByTestId('summary-name');
      expect(screen.queryByLabelText('Best 1-minute power (W)')).not.toBeInTheDocument();
      expect(screen.queryByTestId('ftp-card')).not.toBeInTheDocument();
    });

    it('proposes 75 % for the isMe player and saves it', async () => {
      useLastResult.getState().set(result({ workout: ramp }));
      renderSummary();
      fireEvent.change(await best(), { target: { value: '400' } });
      expect(screen.getByTestId('ftp-proposal')).toHaveTextContent('300 W');
      fireEvent.click(screen.getByRole('button', { name: 'Save FTP' }));
      await waitFor(() => expect(db.playerPuts).toHaveLength(1));
      expect(db.playerPuts[0]).toEqual({ ...mirek, ftp: 300 });
    });

    it('saves it for the rider who rode, not for "me", and says who that is', async () => {
      useLastResult.getState().set(result({ workout: ramp, players: [ania] }));
      renderSummary();
      fireEvent.change(await best(), { target: { value: '280' } });
      expect(screen.getByLabelText('Rider')).toHaveValue('p2');
      fireEvent.click(screen.getByRole('button', { name: 'Save FTP' }));
      await waitFor(() => expect(db.playerPuts).toHaveLength(1));
      expect(db.playerPuts[0]).toEqual({ ...ania, ftp: 210 });
    });

    it('in a group it is the rider on the trainer when it measured the power', () => {
      const ride = { samples: { power: [null, 200] } } as unknown as RideRecord;
      expect(testRiderOf({ players: [ania, mirek], ride }, db.players)).toBe(ania);
      expect(testRiderOf({ players: [ania, mirek] }, db.players)).toBe(mirek);
      expect(testRiderOf({ players: [] }, db.players)).toBe(mirek);
    });

    it('20-minute test: asks for the 20-minute average and proposes 95 %', async () => {
      useLastResult.getState().set(result({ workout: twenty }));
      renderSummary();
      fireEvent.change(await screen.findByLabelText('20-minute average power (W)'), {
        target: { value: '300' },
      });
      expect(screen.getByTestId('ftp-proposal')).toHaveTextContent('285 W');
      fireEvent.click(screen.getByRole('button', { name: 'Save FTP' }));
      await waitFor(() => expect(db.playerPuts).toHaveLength(1));
      expect(db.playerPuts[0]).toEqual({ ...mirek, ftp: 285 });
    });

    describe('with a recording', () => {
      /** The whole 20-minute test ridden at 100 W, its measured block at 260 W. */
      function testRide(cutSec = 0): RideRecord {
        const samples: RideRecord['samples'] = {
          timeMs: [],
          power: [],
          cadence: [],
          heartRate: [],
          targetW: [],
          segmentIndex: [],
        };
        for (const s of flattenWorkout(twenty)) {
          const main = s.blockId === 'ft2x-main';
          for (let i = 0; i < s.durationSec - (main ? cutSec : 0); i++) {
            samples.timeMs.push(samples.timeMs.length * 1000);
            samples.power.push(main ? 260 : 100);
            samples.cadence.push(90);
            samples.heartRate.push(null);
            samples.targetW.push(null);
            samples.segmentIndex.push(s.index);
          }
        }
        return buildRideRecord(
          { originMs: 0, samples, events: [] },
          {
            id: 'test-ride',
            workoutId: twenty.id,
            startedAt: '2026-03-01T10:00:00.000Z',
            endedAt: '2026-03-01T11:00:00.000Z',
            ftp: 270,
            hrMax: null,
            blocks: [],
          },
        )!;
      }
      const average = () => screen.findByLabelText('20-minute average power (W)');

      it('fills in the average of the test block; the rider can change it', async () => {
        useLastResult.getState().set(result({ workout: twenty, ride: testRide() }));
        renderSummary();
        expect(await average()).toHaveValue('260');
        expect(screen.getByTestId('ftp-from-ride')).toBeInTheDocument();
        expect(screen.getByTestId('ftp-proposal')).toHaveTextContent('247 W');
        expect(db.playerPuts).toHaveLength(0);
        fireEvent.change(await average(), { target: { value: '300' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save FTP' }));
        await waitFor(() => expect(db.playerPuts).toHaveLength(1));
        expect(db.playerPuts[0]).toEqual({ ...mirek, ftp: 285 });
      });

      it('stays empty when the recording does not cover the block', async () => {
        useLastResult.getState().set(result({ workout: twenty, ride: testRide(300) }));
        renderSummary();
        expect(await average()).toHaveValue('');
        expect(screen.queryByTestId('ftp-from-ride')).not.toBeInTheDocument();
      });

      it('shows the card for a measured test even without the "shows watts" switch', async () => {
        db.settings = {
          ...METERED_SETTINGS,
          equipment: { ...METERED_SETTINGS.equipment, showsWatts: false },
        };
        useLastResult.getState().set(result({ workout: twenty, ride: testRide() }));
        renderSummary();
        expect(await average()).toHaveValue('260');
      });
    });

    it('2 x 8 test: asks for both efforts and proposes 90 % of their mean', async () => {
      useLastResult.getState().set(result({ workout: twoByEight }));
      renderSummary();
      const first = await screen.findByLabelText('Effort 1 average power (W)');
      fireEvent.change(first, { target: { value: '300' } });
      expect(screen.queryByTestId('ftp-proposal')).not.toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Effort 2 average power (W)'), {
        target: { value: '280' },
      });
      expect(screen.getByTestId('ftp-proposal')).toHaveTextContent('261 W');
    });

    it('is hidden for the 20-minute test when the equipment shows no watts', async () => {
      db.settings = {
        ...METERED_SETTINGS,
        equipment: { ...METERED_SETTINGS.equipment, showsWatts: false },
      };
      useLastResult.getState().set(result({ workout: twenty }));
      renderSummary();
      await screen.findByTestId('summary-name');
      expect(screen.queryByTestId('ftp-card')).not.toBeInTheDocument();
    });

    it('rounds the proposal', async () => {
      useLastResult.getState().set(result({ workout: ramp }));
      renderSummary();
      fireEvent.change(await best(), { target: { value: '333' } });
      expect(screen.getByTestId('ftp-proposal')).toHaveTextContent('250 W');
    });

    it('shows the formula with the numbers, live', async () => {
      useLastResult.getState().set(result({ workout: ramp }));
      renderSummary();
      fireEvent.change(await best(), { target: { value: '700' } });
      expect(screen.getByTestId('ftp-proposal')).toHaveTextContent('FTP = 700 × 0.75 = 525 W');
    });

    it('2 x 8 formula shows the mean of both efforts', async () => {
      useLastResult.getState().set(result({ workout: twoByEight }));
      renderSummary();
      fireEvent.change(await screen.findByLabelText('Effort 1 average power (W)'), {
        target: { value: '300' },
      });
      fireEvent.change(screen.getByLabelText('Effort 2 average power (W)'), {
        target: { value: '280' },
      });
      expect(screen.getByTestId('ftp-proposal')).toHaveTextContent(
        'FTP = (300 + 280) / 2 × 0.9 = 261 W',
      );
    });

    it('warns at once, as an error, when the result is outside 50-600', async () => {
      useLastResult.getState().set(result({ workout: ramp }));
      renderSummary();
      fireEvent.change(await best(), { target: { value: '20' } });
      const warn = screen.getByTestId('ftp-range-warning');
      expect(warn).toHaveAttribute('role', 'alert');
      expect(warn).toHaveTextContent('15 W');
      expect(warn).toHaveTextContent('50 to 600');
      fireEvent.change(await best(), { target: { value: '400' } });
      expect(screen.queryByTestId('ftp-range-warning')).toBeNull();
    });

    it('shows no proposal for a non-integer reading', async () => {
      useLastResult.getState().set(result({ workout: ramp }));
      renderSummary();
      fireEvent.change(await best(), { target: { value: '333.5' } });
      expect(screen.queryByTestId('ftp-proposal')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Save FTP' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('whole number');
      expect(db.playerPuts).toHaveLength(0);
    });

    it('asks to choose a rider when none is selected', async () => {
      db.players = [{ ...mirek, isMe: false }, ania];
      useLastResult.getState().set(result({ workout: ramp }));
      renderSummary();
      fireEvent.change(await best(), { target: { value: '200' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save FTP' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Choose a rider');
      expect(db.playerPuts).toHaveLength(0);
    });

    it('rejects an FTP outside 50-600', async () => {
      useLastResult.getState().set(result({ workout: ramp }));
      renderSummary();
      fireEvent.change(await best(), { target: { value: '1000' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save FTP' }));
      expect((await screen.findAllByRole('alert')).length).toBe(2);
      expect(screen.getAllByRole('alert')[0]).toHaveTextContent('50 to 600');
      expect(db.playerPuts).toHaveLength(0);
    });

    it('asks for a rider when nobody is marked as me', async () => {
      db.players = [{ ...mirek, isMe: false }, ania];
      useLastResult.getState().set(result({ workout: ramp }));
      renderSummary();
      fireEvent.change(await best(), { target: { value: '200' } });
      fireEvent.change(screen.getByLabelText('Rider'), { target: { value: 'p2' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save FTP' }));
      await waitFor(() => expect(db.playerPuts).toHaveLength(1));
      expect(db.playerPuts[0]).toEqual({ ...ania, ftp: 150 });
    });
  });
});
