import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '../../domain/settings';

const db = vi.hoisted(() => ({
  settings: undefined as Settings | undefined,
  saved: new Map<string, unknown>(),
  removed: [] as string[],
  /** Holds the read of a saved plan back until it resolves. */
  gate: undefined as Promise<void> | undefined,
}));
vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      workouts: { list: () => Promise.resolve([]) },
      activeSession: { clear: () => Promise.resolve() },
      settings: {
        get: () => Promise.resolve(db.settings),
        put: (s: Settings) => {
          db.settings = s;
          return Promise.resolve();
        },
      },
      soundtrackPlans: {
        get: async (id: string) => {
          await db.gate;
          return db.saved.get(id);
        },
        put: (r: { id: string }) => {
          db.saved.set(r.id, r);
          return Promise.resolve();
        },
        remove: (id: string) => {
          db.removed.push(id);
          db.saved.delete(id);
          return Promise.resolve();
        },
      },
      players: { list: () => Promise.resolve([]), put: () => Promise.resolve() },
      planProgress: { get: () => Promise.resolve(undefined) },
    }),
}));

vi.setConfig({ testTimeout: 30_000 });

import { parseCatalog } from '../../domain/soundtrack-catalog';
import { planSoundtrack, DEFAULT_SOUNDTRACK_PREFS } from '../../domain/soundtrack-plan';
import { planRecord } from '../../domain/soundtrack-store';
import { effectiveMusicCues } from '../../domain/workout';
import raw from '../../content/soundtrack/catalog.json';
import { builtinWorkouts } from '../data/builtin';
import { resetSettingsForTests } from '../data/useSettings';
import { resetSoundtrackSessionForTests, useSoundtrackSession } from '../soundtrack/session';
import { requestRideNow, resetRideAgainForTests } from '../training/ride-again';
import { useSessionStore } from '../training/session-store';
import { SetupScreen } from './SetupScreen';

const catalog = parseCatalog(raw).tracks;
const workout = builtinWorkouts.find((w) => w.id === 'class-endurance-45')!;

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname + loc.search}</div>;
}

function renderSetup(id = workout.id, state?: { musicOn: boolean }) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: `/setup/${id}`, state }]}>
      <Routes>
        <Route path="/setup/:workoutId" element={<SetupScreen />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** The ride's music on (a plan read from the device leaves it as the last ride had it). */
function musicOnInThisRide(): void {
  const sw = screen.getByRole('switch', { name: 'Music in this ride' });
  if (!(sw as HTMLInputElement).checked) fireEvent.click(sw);
}

beforeEach(() => {
  localStorage.setItem('hypercycling.setup.advanced', '1');
  // Most tests here start without music; "by default" below is the fresh profile.
  db.settings = {
    ...DEFAULT_SETTINGS,
    lastSession: { background: 'basic', hud: 'solo', playerIds: [], music: false },
  };
  localStorage.removeItem('hypercycling.soundtrack.mode');
  localStorage.removeItem('hypercycling.soundtrack.prefs');
  db.saved.clear();
  db.removed.length = 0;
  db.gate = undefined;
  resetRideAgainForTests();
  resetSettingsForTests();
  resetSoundtrackSessionForTests();
  useSessionStore.setState({ runtime: undefined });
});

describe('the ride setup with matched music', () => {
  it('offers to match music and opens the wizard on the ride as shown', async () => {
    renderSetup();
    const row = await screen.findByTestId('setup-soundtrack');
    expect(row).toHaveAttribute('data-state', 'none');
    expect(row).toHaveTextContent('Switch the music on and we’ll match songs to this ride');
    expect(within(row).queryByTestId('setup-match-remove')).not.toBeInTheDocument();
    fireEvent.click(within(row).getByTestId('setup-match-music'));
    expect(await screen.findByTestId('where')).toHaveTextContent(
      `/soundtrack/${workout.id}?from=setup`,
    );
    expect(useSoundtrackSession.getState().workouts[workout.id]?.id).toBe(workout.id);
  });

  it('puts the matched music on the ride: music on, songs counted, cues in the session', async () => {
    const plan = planSoundtrack(workout, catalog, { ...DEFAULT_SOUNDTRACK_PREFS, seed: 3 });
    useSoundtrackSession.getState().setPlan(workout.id, plan);
    renderSetup(workout.id, { musicOn: true }); // as the wizard comes back
    const row = await screen.findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    const songs = plan.sections.reduce((n, s) => n + s.picks.length, 0);
    expect(
      within(row).getByRole('button', { name: `Chosen songs (${songs})` }),
    ).toBeInTheDocument();
    expect(within(row).getByTestId('setup-match-music')).toHaveTextContent('Change');
    expect(screen.getByRole('switch', { name: 'Music in this ride' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/train');
    const runtime = useSessionStore.getState().runtime!;
    expect(runtime.config.music).toBe(true);
    const cues = effectiveMusicCues(runtime.workout);
    expect(cues.length).toBe(plan.sections.length);
    expect(cues.reduce((n, c) => n + 1 + (c.queue?.length ?? 0), 0)).toBe(songs);
    expect(cues.every((c) => c.track.provider === 'youtube')).toBe(true);
    // The workout itself (the library's) was not touched.
    expect(workout.musicCues).toEqual([]);
  });

  it('finds the plan saved on this device when the ride is opened again', async () => {
    const plan = planSoundtrack(workout, catalog, { ...DEFAULT_SOUNDTRACK_PREFS, seed: 4 });
    db.saved.set(workout.id, planRecord(plan, new Date('2026-11-23T09:00:00.000Z')));
    renderSetup();
    const row = await screen.findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    const songs = plan.sections.reduce((n, s) => n + s.picks.length, 0);
    expect(
      within(row).getByRole('button', { name: `Chosen songs (${songs})` }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByTestId('where');
    const cues = effectiveMusicCues(useSessionStore.getState().runtime!.workout);
    expect(cues.length).toBe(plan.sections.length);
  });

  it('switching the music on without songs matches them and lists them', async () => {
    renderSetup();
    const row = await screen.findByTestId('setup-soundtrack');
    expect(row).toHaveAttribute('data-state', 'none');
    const sw = screen.getByRole('switch', { name: 'Music in this ride' });
    expect(sw).toBeEnabled();
    expect(sw).not.toBeChecked();
    fireEvent.click(sw);
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    expect(sw).toBeChecked();
    const plan = useSoundtrackSession.getState().plans[workout.id]!;
    const songs = plan.sections.reduce((n, x) => n + x.picks.length, 0);
    expect(songs).toBeGreaterThan(0);
    // Kept like a plan confirmed in the wizard.
    await waitFor(() => expect(db.saved.has(workout.id)).toBe(true));
    // "Chosen songs (n)": the list opens on demand.
    const chosen = within(row).getByRole('button', { name: `Chosen songs (${songs})` });
    expect(chosen).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(chosen);
    expect(chosen).toHaveAttribute('aria-expanded', 'true');
    expect(within(screen.getByTestId('setup-song-list')).getAllByRole('listitem')).toHaveLength(
      songs,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByTestId('where');
    expect(useSessionStore.getState().runtime!.config.music).toBe(true);
  });

  it('the Music chip opens the sheet: Automatic matches songs, Genres others, Off stops', async () => {
    localStorage.removeItem('hypercycling.setup.advanced');
    renderSetup();
    const chip = await screen.findByTestId('bar-music');
    expect(chip).toBeEnabled();
    expect(chip).toHaveTextContent('Music: off');
    fireEvent.click(chip);
    const planned = () => useSoundtrackSession.getState().plans[workout.id];
    fireEvent.click(screen.getByRole('radio', { name: 'Automatic' }));
    await waitFor(() => expect(planned()).toBeDefined());
    expect(chip).toHaveTextContent('Music: auto');
    fireEvent.click(screen.getByRole('radio', { name: 'Genres' }));
    fireEvent.click(await screen.findByTestId('music-sheet-rock'));
    await waitFor(() => expect(planned()!.prefs.categories).toEqual(['electronic', 'pop', 'rock']));
    expect(chip).toHaveTextContent('Music: genres');
    const songs = screen.getByTestId('music-sheet-songs');
    await waitFor(() => expect(songs).toBeEnabled());
    fireEvent.click(screen.getByRole('radio', { name: 'Off' }));
    expect(chip).toHaveTextContent('Music: off');
    expect(screen.queryByTestId('music-sheet-songs')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Genres' }));
    fireEvent.click(await screen.findByTestId('music-sheet-songs'));
    expect(await screen.findByTestId('where')).toHaveTextContent(
      `/soundtrack/${workout.id}?from=setup&view=songs`,
    );
  });

  it('"New order" draws other songs for this ride only; the saved plan stays', async () => {
    const plan = planSoundtrack(workout, catalog, { ...DEFAULT_SOUNDTRACK_PREFS, seed: 4 });
    const record = planRecord(plan, new Date('2026-11-23T09:00:00.000Z'));
    db.saved.set(workout.id, record);
    renderSetup();
    const row = await screen.findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    musicOnInThisRide();
    expect(within(row).queryByTestId('setup-song-order')).not.toBeInTheDocument();
    const ids = () =>
      useSoundtrackSession
        .getState()
        .plans[workout.id]!.sections.flatMap((x) => x.picks.map((p) => p.ref.id));
    const savedIds = ids();
    const again = within(row).getByRole('button', { name: 'New order' });
    await waitFor(() => expect(again).toBeEnabled());
    fireEvent.click(again);
    await waitFor(() => expect(ids()).not.toEqual(savedIds));
    expect(within(row).getByTestId('setup-song-order')).toHaveTextContent(
      'Newly drawn songs for this ride. You can save them after the ride.',
    );
    expect(db.saved.get(workout.id)).toBe(record);
    const firstDraw = ids();
    fireEvent.click(within(row).getByRole('button', { name: 'New order' }));
    await waitFor(() => expect(ids()).not.toEqual(firstDraw));
  });

  it('removing the matched music removes the saved plan too, for good', async () => {
    const plan = planSoundtrack(workout, catalog);
    db.saved.set(workout.id, planRecord(plan, new Date('2026-11-23T09:00:00.000Z')));
    renderSetup();
    const row = await screen.findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    fireEvent.click(within(row).getByTestId('setup-match-remove'));
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'none'));
    await waitFor(() => expect(db.removed).toEqual([workout.id]));
    expect(db.saved.size).toBe(0);
  });

  it('asks to match again when the saved plan is for another version of the ride', async () => {
    const plan = planSoundtrack(workout, catalog);
    db.saved.set(
      workout.id,
      planRecord({ ...plan, fingerprint: '00000000' }, new Date('2026-11-23T09:00:00.000Z')),
    );
    renderSetup();
    const row = await screen.findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'stale'));
    expect(within(row).getByTestId('setup-match-music')).toHaveTextContent('Match again');
    expect(row).toHaveTextContent('Match it again.');
  });

  it('says so when the songs could not be saved on this device', async () => {
    useSoundtrackSession.setState({ saveFailed: true });
    useSoundtrackSession.getState().setPlan(workout.id, planSoundtrack(workout, catalog));
    renderSetup();
    expect(await screen.findByTestId('setup-soundtrack-unsaved')).toHaveTextContent(
      'could not be saved on this device',
    );
  });

  it('removes the matched music again', async () => {
    useSoundtrackSession.getState().setPlan(workout.id, planSoundtrack(workout, catalog));
    renderSetup();
    const row = await screen.findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    fireEvent.click(within(row).getByTestId('setup-match-remove'));
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'none'));
    expect(useSoundtrackSession.getState().plans).toEqual({});
  });

  it('does not apply a plan made for another version of the ride, and says so', async () => {
    const plan = planSoundtrack(workout, catalog);
    useSoundtrackSession.getState().setPlan(workout.id, { ...plan, fingerprint: 'deadbeef' });
    renderSetup();
    const row = await screen.findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'stale'));
    expect(row).toHaveTextContent('The ride changed since you matched the music.');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByTestId('where');
    expect(effectiveMusicCues(useSessionStore.getState().runtime!.workout)).toHaveLength(0);
  });

  it('says that an own song of the plan was removed (not that the ride changed)', async () => {
    const plan = planSoundtrack(workout, catalog);
    const at = plan.sections.findIndex((x) => x.picks.length > 0);
    const sections = plan.sections.map((x, i) =>
      i === at
        ? {
            ...x,
            picks: x.picks.map((p, j) =>
              j === 0 ? { ...p, ref: { kind: 'own' as const, id: 'own-abcdefghijk' } } : p,
            ),
          }
        : x,
    );
    useSoundtrackSession.getState().setPlan(workout.id, { ...plan, sections });
    renderSetup();
    const row = await screen.findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'stale'));
    expect(row).toHaveTextContent('A song of yours in this music was removed from My songs.');
    expect(row).not.toHaveTextContent('The ride changed');
  });

  it('is not offered for an Experience (it has its own music)', async () => {
    render(
      <MemoryRouter initialEntries={['/setup/class-neon-grid-45?exp=neon-grid-45']}>
        <Routes>
          <Route path="/setup/:workoutId" element={<SetupScreen />} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByTestId('setup-soundtrack')).not.toBeInTheDocument();
  });
});

describe('music by default', () => {
  beforeEach(() => {
    db.settings = { ...DEFAULT_SETTINGS, bikeSetupDone: true };
  });

  it('a fresh profile gets songs matched by itself; Start keeps them', async () => {
    renderSetup();
    const row = await screen.findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    expect(screen.getByTestId('bar-music')).toHaveTextContent('Music: auto');
    expect(db.saved.size).toBe(0); // looking at a ride writes nothing
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/train');
    const runtime = useSessionStore.getState().runtime!;
    expect(runtime.config.music).toBe(true);
    expect(effectiveMusicCues(runtime.workout).length).toBeGreaterThan(0);
    await waitFor(() => expect(db.saved.has(workout.id)).toBe(true));
  });

  it('Start pressed while the songs are still being matched waits for them', async () => {
    renderSetup();
    fireEvent.click(await screen.findByRole('button', { name: 'Start' }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/train');
    expect(useSessionStore.getState().runtime!.config.music).toBe(true);
  });

  it('"Ride" from Start has its songs too', async () => {
    requestRideNow(workout.id);
    renderSetup();
    expect(await screen.findByTestId('where')).toHaveTextContent('/train');
    expect(useSessionStore.getState().runtime!.config.music).toBe(true);
  });

  it('Remove leaves the ride without music (no other songs jump in)', async () => {
    renderSetup();
    const row = await screen.findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    fireEvent.click(within(row).getByTestId('setup-match-remove'));
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'none'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(row).toHaveAttribute('data-state', 'none');
    expect(screen.getByTestId('bar-music')).toHaveTextContent('Music: off');
  });

  it('does not match by itself offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      renderSetup();
      const row = await screen.findByTestId('setup-soundtrack');
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(row).toHaveAttribute('data-state', 'none');
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe('"Ride" from Start', () => {
  /** A saved plan whose read is held back, and "Ride" pressed for its workout. */
  function rideWithSlowPlan(): () => void {
    const plan = planSoundtrack(workout, catalog, { ...DEFAULT_SOUNDTRACK_PREFS, seed: 5 });
    db.saved.set(workout.id, planRecord(plan, new Date('2026-11-23T09:00:00.000Z')));
    db.settings = { ...DEFAULT_SETTINGS, bikeSetupDone: true };
    let release = (): void => {};
    db.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    requestRideNow(workout.id);
    renderSetup();
    return release;
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 50));

  it('waits for the saved music plan, so the ride has its music', async () => {
    const release = rideWithSlowPlan();
    await screen.findByTestId('setup-soundtrack');
    await tick();
    expect(useSessionStore.getState().runtime).toBeUndefined();
    release();
    expect(await screen.findByTestId('where')).toHaveTextContent('/train');
    expect(useSessionStore.getState().runtime!.config.music).toBe(true);
  });

  it('starts anyway, without songs, when the saved plan is never read', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      rideWithSlowPlan();
      await screen.findByTestId('setup-soundtrack');
      await act(() => vi.advanceTimersByTimeAsync(7000));
      expect(useSessionStore.getState().runtime).toBeUndefined();
      await act(() => vi.advanceTimersByTimeAsync(1500));
      expect(await screen.findByTestId('where')).toHaveTextContent('/train');
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['a press', () => fireEvent.pointerDown(document.body)],
    ['a key', () => fireEvent.keyDown(document.body, { key: 'Tab' })],
    ['a scroll', () => fireEvent.wheel(document.body)],
  ])('%s while the songs load keeps the rider on setup', async (_name, act) => {
    const release = rideWithSlowPlan();
    const row = await screen.findByTestId('setup-soundtrack');
    act();
    release();
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    await tick();
    expect(useSessionStore.getState().runtime).toBeUndefined();
    expect(screen.queryByTestId('where')).not.toBeInTheDocument();
  });
});
