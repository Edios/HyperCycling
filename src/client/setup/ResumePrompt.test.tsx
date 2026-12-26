import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanProgress } from '../../domain/plan';
import type { Player } from '../../domain/player';
import { scaleWorkout } from '../../domain/scale';
import type { RideRecord } from '../../domain/ride';
import type { ActiveSession, SessionLog } from '../../domain/session-log';

interface Db {
  active?: ActiveSession;
  progress?: PlanProgress;
  players: Player[];
  cleared: number;
  logs: Map<string, SessionLog>;
  rides: Map<string, RideRecord>;
  /** Makes writing to the history fail. */
  logsBroken: boolean;
  /** How many times the component asked for the stored session. */
  reads: number;
}
const db: Db = {
  players: [],
  cleared: 0,
  logs: new Map(),
  rides: new Map(),
  logsBroken: false,
  reads: 0,
};

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      workouts: { list: () => Promise.resolve([]), get: () => Promise.resolve(undefined) },
      settings: { get: () => Promise.resolve(undefined), put: () => Promise.resolve() },
      players: { list: () => Promise.resolve(db.players) },
      planProgress: { get: () => Promise.resolve(db.progress) },
      sessionLogs: {
        get: (id: string) => Promise.resolve(db.logs.get(id)),
        put: (log: SessionLog) => {
          if (db.logsBroken) return Promise.reject(new Error('full'));
          db.logs.set(log.id, log);
          return Promise.resolve();
        },
      },
      rides: {
        put: (ride: RideRecord) => {
          db.rides.set(ride.id, ride);
          return Promise.resolve();
        },
      },
      activeSession: {
        get: () => {
          db.reads++;
          return Promise.resolve(db.active);
        },
        clear: () => {
          db.cleared++;
          db.active = undefined;
          return Promise.resolve();
        },
      },
    }),
}));

vi.setConfig({ testTimeout: 20_000 });

import { flattenWorkout } from '../../domain/segments';
import { DEFAULT_SETTINGS } from '../../domain/settings';
import { builtinWorkouts } from '../data/builtin';
import { resetSettingsForTests } from '../data/useSettings';
import { formatClock } from '../training/format';
import { createRideRecorder, loadRideBuffer, saveRideBuffer } from '../training/ride-recorder';
import { useSessionStore } from '../training/session-store';
import { ResumePrompt } from './ResumePrompt';

const workout = builtinWorkouts[0]!;
const second = flattenWorkout(workout, DEFAULT_SETTINGS.effortTable)[1]!;
const elapsed = second.startSec + 10;
const ania: Player = { id: 'p2', name: 'Ania', ftp: 190 };

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname}</div>;
}

function renderApp() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <ResumePrompt />
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

function active(over: Partial<ActiveSession> = {}, ageMs = 12 * 60_000): ActiveSession {
  return {
    workoutId: workout.id,
    config: { background: 'basic', hud: 'players', playerIds: ['p2', 'gone'], music: false },
    snapshot: { segmentIndex: 1, workoutElapsedSec: elapsed, status: 'running' },
    savedAt: new Date(Date.now() - ageMs).toISOString(),
    ...over,
  };
}

beforeEach(() => {
  db.active = undefined;
  db.progress = undefined;
  db.players = [ania];
  db.cleared = 0;
  db.logs.clear();
  db.rides.clear();
  localStorage.removeItem('hypercycling.rideBuffer');
  db.logsBroken = false;
  db.reads = 0;
  resetSettingsForTests();
  useSessionStore.setState({ runtime: undefined });
});

describe('ResumePrompt', () => {
  it('gives focus back to the element that had it before the dialog opened', async () => {
    db.active = active();
    render(
      <MemoryRouter initialEntries={['/']}>
        <button type="button">Opener</button>
        <ResumePrompt />
      </MemoryRouter>,
    );
    const opener = screen.getByRole('button', { name: 'Opener' });
    opener.focus();
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });

  it('restores the session-only options (R19) when resuming', async () => {
    db.active = active({ options: { sounds: false, coach: false, world: 'road' } });
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Resume' }));
    await screen.findByText('/train');
    expect(useSessionStore.getState().runtime?.options).toEqual({
      sounds: false,
      coach: false,
      world: 'road',
    });
  });

  it('an old autosave without options falls back to the Settings defaults', async () => {
    db.active = active();
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Resume' }));
    await screen.findByText('/train');
    expect(useSessionStore.getState().runtime?.options).toBeUndefined();
  });

  it('shows nothing without an interrupted session', async () => {
    renderApp();
    await screen.findByTestId('where');
    // Not a fixed sleep: wait until the prompt has read the (empty) store, then let it settle.
    await waitFor(() => expect(db.reads).toBeGreaterThan(0));
    await act(async () => {});
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('offers a fresh session with name, age and position, and Resume loads it paused', async () => {
    db.active = active();
    renderApp();
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Resume your interrupted workout?');
    expect(dialog).toHaveTextContent(`“${workout.name}” was interrupted 12 min ago.`);
    expect(screen.getByTestId('resume-progress')).toHaveTextContent(
      new RegExp(`^Block 2 of [0-9]+ · ${formatClock(elapsed, { round: 'floor' })} of `),
    );
    expect(dialog).toHaveTextContent('Resumes paused');
    expect(screen.getByTestId('profile-chart')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(await screen.findByText('/train')).toBeInTheDocument();
    const s = useSessionStore.getState();
    expect(s.state.status).toBe('paused');
    expect(s.state.segmentIndex).toBe(1);
    expect(s.state.workoutElapsedSec).toBeCloseTo(elapsed, 0);
    // Unknown players are dropped, known ones kept.
    expect(s.runtime?.players).toEqual([ania]);
    expect(s.runtime?.config.playerIds).toEqual(['p2']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(db.cleared).toBe(0);
  });

  it('Discard clears the stored session and stays put', async () => {
    db.active = active();
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(db.cleared).toBe(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/');
    expect(useSessionStore.getState().runtime).toBeUndefined();
  });

  it('Discard says that it deletes the ride, and does not save it', async () => {
    db.active = active();
    renderApp();
    expect(await screen.findByRole('dialog')).toHaveTextContent('Discard deletes this ride');
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(db.cleared).toBe(1));
    expect(db.logs.size).toBe(0);
  });

  it('"End and save" keeps the ride in the history', async () => {
    db.active = active();
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'End and save' }));
    await waitFor(() => expect(db.cleared).toBe(1));
    expect([...db.logs.values()]).toMatchObject([{ workoutId: workout.id, completed: false }]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  describe('the recorded power and heart rate', () => {
    /** Two seconds of riding, as the ride screen leaves them behind when the browser is closed. */
    const record = (rideId: string): void => {
      let clock = Date.parse('2026-12-26T08:00:00.000Z');
      const r = createRideRecorder(undefined, () => clock);
      r.run();
      for (const powerW of [200, 220]) {
        clock += 1000;
        r.catchUp({ powerW, cadenceRpm: 90, hrBpm: 140, targetW: 210, segmentIndex: 0 });
      }
      const block = { segmentIndex: 0, score: 90, met: true, measuredSec: 2 };
      saveRideBuffer(rideId, r.data(), [block], { ftp: 250, hrMax: 190 });
      sessionStorage.clear(); // the tab is gone
    };
    const endAndSave = async (): Promise<void> => {
      renderApp();
      fireEvent.click(await screen.findByRole('button', { name: 'End and save' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    };

    it('"End and save" keeps them with the ride, also after the browser was closed', async () => {
      db.active = active({ rideId: 'ride-1' });
      record('ride-1');
      await endAndSave();
      expect(db.rides.get('ride-1')).toMatchObject({
        sessionLogId: 'ride-1',
        ftp: 250,
        hrMax: 190,
        samples: { power: [200, 220], heartRate: [140, 140] },
        summary: { avgPowerW: 210, avgHr: 140, blocksMet: 1 },
      });
      expect(loadRideBuffer('ride-1')).toBeUndefined();
    });

    it('a ride too old to resume keeps them too', async () => {
      db.active = active({ rideId: 'ride-1' }, 3 * 3600_000);
      record('ride-1');
      renderApp();
      await waitFor(() => expect(db.cleared).toBe(1));
      expect(db.rides.get('ride-1')?.summary.avgPowerW).toBe(210);
    });

    it('never takes those of another ride', async () => {
      db.active = active({ rideId: 'ride-1' });
      record('ride-2');
      await endAndSave();
      expect(db.logs.has('ride-1')).toBe(true);
      expect(db.rides.size).toBe(0);
      expect(loadRideBuffer('ride-2')).toBeDefined();
    });

    it('a failed save keeps them for the next try', async () => {
      db.active = active({ rideId: 'ride-1' });
      db.logsBroken = true;
      record('ride-1');
      renderApp();
      fireEvent.click(await screen.findByRole('button', { name: 'End and save' }));
      await screen.findByRole('alert');
      expect(loadRideBuffer('ride-1')).toBeDefined();
      db.logsBroken = false;
      fireEvent.click(screen.getByRole('button', { name: 'End and save' }));
      await waitFor(() => expect(db.logs.has('ride-1')).toBe(true));
      expect(db.rides.has('ride-1')).toBe(true);
    });

    it('a damaged recording does not keep the ride out of the history', async () => {
      db.active = active({ rideId: 'ride-1' });
      const samples = { timeMs: [-5], power: [200], cadence: [90], heartRate: [140] };
      localStorage.setItem(
        'hypercycling.rideBuffer',
        JSON.stringify({
          rideId: 'ride-1',
          originMs: 0,
          events: [],
          samples: { ...samples, targetW: [200], segmentIndex: [0] },
        }),
      );
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await endAndSave();
      warn.mockRestore();
      expect(db.logs.has('ride-1')).toBe(true);
      expect(db.rides.size).toBe(0);
    });

    it('Discard deletes them', async () => {
      db.active = active({ rideId: 'ride-1' });
      record('ride-1');
      renderApp();
      fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
      await waitFor(() => expect(loadRideBuffer('ride-1')).toBeUndefined());
      expect(db.rides.size).toBe(0);
    });
  });

  it('"End and save" that fails says so and loses nothing', async () => {
    db.active = active();
    db.logsBroken = true;
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'End and save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('not saved');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(db.cleared).toBe(0);
  });

  it('a ride interrupted over two hours ago goes to the history as unfinished', async () => {
    const snapshot = {
      segmentIndex: 1,
      workoutElapsedSec: elapsed,
      riddenSec: 40,
      status: 'running' as const,
    };
    const old = active({ snapshot }, 3 * 3600_000);
    db.active = old;
    renderApp();
    await waitFor(() => expect(db.cleared).toBe(1));
    expect([...db.logs.values()]).toEqual([
      {
        id: `interrupted-${old.savedAt}`,
        workoutId: workout.id,
        startedAt: new Date(Date.parse(old.savedAt) - 40_000).toISOString(),
        endedAt: old.savedAt,
        riddenSec: 40,
        completed: false,
        playerIds: old.config.playerIds,
        config: old.config,
      },
    ]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  describe('the same ride open in another tab', () => {
    const line = (over: Partial<SessionLog>): SessionLog => ({
      id: 'ride-1',
      workoutId: workout.id,
      startedAt: new Date(Date.now() - 4 * 3600_000).toISOString(),
      endedAt: new Date().toISOString(),
      riddenSec: 900,
      completed: true,
      playerIds: [],
      config: active().config,
      ...over,
    });

    it('goes to the history under the id it will have when that tab ends it', async () => {
      db.active = active({ rideId: 'ride-1' }, 3 * 3600_000);
      renderApp();
      await waitFor(() => expect(db.cleared).toBe(1));
      expect([...db.logs.keys()]).toEqual(['ride-1']);
    });

    it('resuming keeps the id of the ride; an older record gets the one of its history line', async () => {
      db.active = active({ rideId: 'ride-1' });
      const first = renderApp();
      fireEvent.click(await screen.findByRole('button', { name: 'Resume' }));
      await screen.findByText('/train');
      expect(useSessionStore.getState().runtime?.rideId).toBe('ride-1');
      first.unmount();
      act(() => useSessionStore.setState({ runtime: undefined }));

      const old = active();
      db.active = old;
      renderApp();
      fireEvent.click(await screen.findByRole('button', { name: 'Resume' }));
      await screen.findByText('/train');
      expect(useSessionStore.getState().runtime?.rideId).toBe(`interrupted-${old.savedAt}`);
    });

    it('"End and save" leaves the session that tab stored since', async () => {
      db.active = active({ rideId: 'ride-1' });
      renderApp();
      const save = await screen.findByRole('button', { name: 'End and save' });
      const newer = active({ rideId: 'ride-1' }, 0);
      db.active = newer;
      fireEvent.click(save);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect([...db.logs.keys()]).toEqual(['ride-1']);
      expect(db.active).toBe(newer);
    });

    it('Discard leaves it too', async () => {
      db.active = active({ rideId: 'ride-1' });
      renderApp();
      const discard = await screen.findByRole('button', { name: 'Discard' });
      const newer = active({ rideId: 'ride-1' }, 0);
      db.active = newer;
      fireEvent.click(discard);
      await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
      expect(db.active).toBe(newer);
    });

    it('"End and save" never replaces the finished ride with the older part of it', async () => {
      db.active = active({ rideId: 'ride-1' });
      renderApp();
      const save = await screen.findByRole('button', { name: 'End and save' });
      db.active = undefined;
      db.logs.set('ride-1', line({}));
      fireEvent.click(save);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(db.logs.get('ride-1')).toMatchObject({ riddenSec: 900, completed: true });
    });
  });

  it('an old ride that cannot be written to the history stays stored', async () => {
    db.active = active({}, 3 * 3600_000);
    db.logsBroken = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderApp();
    await waitFor(() => expect(warn).toHaveBeenCalled());
    warn.mockRestore();
    expect(db.cleared).toBe(0);
    expect(db.active).toBeDefined();
  });

  it('an old session with nothing ridden leaves no history line', async () => {
    db.active = active(
      { snapshot: { segmentIndex: 0, workoutElapsedSec: 0, status: 'paused' } },
      3 * 3600_000,
    );
    renderApp();
    await waitFor(() => expect(db.cleared).toBe(1));
    expect(db.logs.size).toBe(0);
  });

  it('a ride whose workout is gone cannot resume, so it goes to the history', async () => {
    db.active = active({ workoutId: 'no-such-workout' });
    renderApp();
    await waitFor(() => expect(db.cleared).toBe(1));
    expect([...db.logs.values()]).toMatchObject([{ workoutId: 'no-such-workout' }]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a session that carries its workout survives the original being deleted', async () => {
    const copy = { ...workout, id: 'deleted-user-workout', source: { kind: 'user' as const } };
    db.active = active({ workoutId: copy.id, workout: copy });
    renderApp();
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(db.cleared).toBe(0);
  });

  const scalable = builtinWorkouts.find((w) => w.scaling)!;
  const atStart = { segmentIndex: 0, workoutElapsedSec: 0, status: 'paused' as const };
  const planRef = { planId: 'plan-x', week: 1, slot: 'progres' as const };
  const planProgress = (sessionMinutes: 30 | 45 | 60): PlanProgress => ({
    id: 'plan-x',
    planId: 'plan-x',
    startedAt: '2026-01-01T00:00:00.000Z',
    settings: { sessionMinutes, difficulty: 0, layout: 'progresFreestyle', startWeek: 1 },
    entries: [],
  });

  it('resumes the stored workout even when the plan settings changed since', async () => {
    const ridden = scaleWorkout(scalable, { targetMinutes: 30, difficultyPct: 5 });
    db.progress = planProgress(60);
    db.active = active({
      workoutId: scalable.id,
      workout: ridden,
      plan: planRef,
      snapshot: atStart,
      config: { background: 'basic', hud: 'solo', playerIds: [], music: false },
    });
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Resume' }));
    await screen.findByText('/train');
    expect(useSessionStore.getState().runtime?.workout).toEqual(ridden);
  });

  it('without a stored workout rebuilds it from the plan settings', async () => {
    db.progress = planProgress(30);
    db.active = active({
      workoutId: scalable.id,
      plan: planRef,
      snapshot: atStart,
      config: { background: 'basic', hud: 'solo', playerIds: [], music: false },
    });
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Resume' }));
    await screen.findByText('/train');
    expect(useSessionStore.getState().runtime?.workout).toEqual(
      scaleWorkout(scalable, { targetMinutes: 30, difficultyPct: 0 }),
    );
  });

  it('clears a snapshot that lies outside its segment', async () => {
    db.active = active({ snapshot: { segmentIndex: 1, workoutElapsedSec: 0, status: 'paused' } });
    renderApp();
    await waitFor(() => expect(db.cleared).toBe(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps Tab inside the dialog', async () => {
    db.active = active();
    renderApp();
    await screen.findByRole('dialog');
    const resume = screen.getByRole('button', { name: 'Resume' });
    const discard = screen.getByRole('button', { name: 'Discard' });
    resume.focus();
    fireEvent.keyDown(document.body, { key: 'Tab' });
    expect(discard).toHaveFocus();
    fireEvent.keyDown(document.body, { key: 'Tab', shiftKey: true });
    expect(resume).toHaveFocus();
  });

  it('hides when a session starts while it is open', async () => {
    db.active = active();
    renderApp();
    await screen.findByRole('dialog');
    act(() => {
      useSessionStore.setState({
        runtime: { workout, segments: [], config: active().config, players: [] },
      });
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
  it('does not come back when that session is later cleared (leave without saving)', async () => {
    db.active = active();
    renderApp();
    await screen.findByRole('dialog');
    act(() => {
      useSessionStore.setState({
        runtime: { workout, segments: [], config: active().config, players: [] },
      });
    });
    act(() => {
      useSessionStore.setState({ runtime: undefined });
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
