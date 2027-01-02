import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '../../domain/settings';

const db = vi.hoisted(() => ({
  settings: undefined as Settings | undefined,
  saved: new Map<string, unknown>(),
  removed: [] as string[],
  progress: undefined as unknown,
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
      planProgress: { get: () => Promise.resolve(db.progress) },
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
import { SoundtrackWizard } from '../soundtrack/SoundtrackWizard';
import { openSheet } from './open-sheet';
import { SetupScreen } from './SetupScreen';

const catalog = parseCatalog(raw).tracks;
const workout = builtinWorkouts.find((w) => w.id === 'class-endurance-45')!;

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname + loc.search}</div>;
}

function renderSetup(id = workout.id, state?: { musicOn?: boolean; cancelTo?: string }) {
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
  const auto = screen.getByRole('radio', { name: 'Automatic' });
  if (!(auto as HTMLInputElement).checked) fireEvent.click(auto);
}

beforeEach(() => {
  // Most tests here start without music; "by default" below is the fresh profile.
  db.settings = {
    ...DEFAULT_SETTINGS,
    lastSession: { background: 'basic', hud: 'solo', playerIds: [], music: false },
  };
  localStorage.removeItem('hypercycling.soundtrack.mode');
  localStorage.removeItem('hypercycling.soundtrack.prefs');
  db.saved.clear();
  db.removed.length = 0;
  db.progress = undefined;
  db.gate = undefined;
  resetRideAgainForTests();
  resetSettingsForTests();
  resetSoundtrackSessionForTests();
  useSessionStore.setState({ runtime: undefined });
});

describe('the ride setup with matched music', () => {
  it('offers to match music and opens the wizard on the ride as shown', async () => {
    renderSetup();
    const row = await (await openSheet('music')).findByTestId('setup-soundtrack');
    expect(row).toHaveAttribute('data-state', 'none');
    expect(row).toHaveTextContent('Switch the music on and we’ll match songs to this ride');
    expect(within(row).queryByTestId('setup-match-remove')).not.toBeInTheDocument();
    fireEvent.click(within(row).getByTestId('setup-match-music'));
    expect(await screen.findByTestId('where')).toHaveTextContent(
      `/soundtrack/${workout.id}?from=setup`,
    );
    expect(useSoundtrackSession.getState().workouts[workout.id]?.id).toBe(workout.id);
  });

  it('a scaled plan session keeps its plan and its songs through the music screens', async () => {
    const id = builtinWorkouts.find((w) => w.scaling && w.category === 'progres')!.id;
    db.progress = {
      id: 'build-form',
      planId: 'build-form',
      startedAt: '2026-01-01T00:00:00.000Z',
      settings: { sessionMinutes: 30, difficulty: 0, layout: 'progresFreestyle', startWeek: 1 },
      entries: [],
    };
    const address = `/setup/${id}?plan=build-form&week=2&slot=progres`;
    render(
      <MemoryRouter initialEntries={[address]}>
        <Where />
        <Routes>
          <Route path="/setup/:workoutId" element={<SetupScreen />} />
          <Route path="/soundtrack/:workoutId" element={<SoundtrackWizard />} />
        </Routes>
      </MemoryRouter>,
    );
    const row = await (await openSheet('music')).findByTestId('setup-soundtrack');
    fireEvent.click(within(row).getByTestId('setup-match-music'));
    await waitFor(() => expect(screen.getByTestId('soundtrack-next')).toBeEnabled());
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByTestId('soundtrack-next'));
    const back = await (await openSheet('music')).findByTestId('setup-soundtrack');
    expect(screen.getByTestId('where').textContent).toBe(address);
    await waitFor(() => expect(back).toHaveAttribute('data-state', 'ready'));
  });

  it('puts the matched music on the ride: music on, songs counted, cues in the session', async () => {
    const plan = planSoundtrack(workout, catalog, { ...DEFAULT_SOUNDTRACK_PREFS, seed: 3 });
    useSoundtrackSession.getState().setPlan(workout.id, plan);
    renderSetup(workout.id, { musicOn: true }); // as the wizard comes back
    const row = await (await openSheet('music')).findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    const songs = plan.sections.reduce((n, s) => n + s.picks.length, 0);
    expect(
      within(row).getByRole('button', { name: `Chosen songs (${songs})` }),
    ).toBeInTheDocument();
    expect(within(row).getByTestId('setup-match-music')).toHaveTextContent('Change');
    expect(screen.getByRole('radio', { name: 'Off' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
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
    const row = await (await openSheet('music')).findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    const songs = plan.sections.reduce((n, s) => n + s.picks.length, 0);
    expect(
      within(row).getByRole('button', { name: `Chosen songs (${songs})` }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
    await screen.findByTestId('where');
    const cues = effectiveMusicCues(useSessionStore.getState().runtime!.workout);
    expect(cues.length).toBe(plan.sections.length);
  });

  it('switching the music on without songs matches them and lists them', async () => {
    renderSetup();
    const row = await (await openSheet('music')).findByTestId('setup-soundtrack');
    expect(row).toHaveAttribute('data-state', 'none');
    const auto = screen.getByRole('radio', { name: 'Automatic' });
    expect(auto).toBeEnabled();
    expect(auto).not.toBeChecked();
    fireEvent.click(auto);
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    expect(auto).toBeChecked();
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
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
    await screen.findByTestId('where');
    expect(useSessionStore.getState().runtime!.config.music).toBe(true);
  });

  it('the Music row opens the sheet: Automatic matches songs, Genres others, Off stops', async () => {
    renderSetup();
    const chip = await screen.findByTestId('tile-sound');
    expect(chip).toBeEnabled();
    expect(chip).toHaveTextContent('No music');
    fireEvent.click(chip);
    const planned = () => useSoundtrackSession.getState().plans[workout.id];
    fireEvent.click((await openSheet('music')).getByRole('radio', { name: 'Automatic' }));
    await waitFor(() => expect(planned()).toBeDefined());
    expect(chip).toHaveTextContent('Automatic');
    fireEvent.click((await openSheet('music')).getByRole('radio', { name: 'Genres' }));
    fireEvent.click(await (await openSheet('music')).findByTestId('music-sheet-rock'));
    await waitFor(() => expect(planned()!.prefs.categories).toEqual(['electronic', 'pop', 'rock']));
    expect(chip).toHaveTextContent('Genres');
    const songs = (await openSheet('music')).getByTestId('music-sheet-songs');
    await waitFor(() => expect(songs).toBeEnabled());
    fireEvent.click((await openSheet('music')).getByRole('radio', { name: 'Off' }));
    expect(chip).toHaveTextContent('No music');
    expect((await openSheet('music')).queryByTestId('music-sheet-songs')).not.toBeInTheDocument();
    fireEvent.click((await openSheet('music')).getByRole('radio', { name: 'Genres' }));
    fireEvent.click(await (await openSheet('music')).findByTestId('music-sheet-songs'));
    expect(await screen.findByTestId('where')).toHaveTextContent(
      `/soundtrack/${workout.id}?from=setup&view=songs`,
    );
  });

  it('"New order" draws other songs for this ride only; the saved plan stays', async () => {
    const plan = planSoundtrack(workout, catalog, { ...DEFAULT_SOUNDTRACK_PREFS, seed: 4 });
    const record = planRecord(plan, new Date('2026-11-23T09:00:00.000Z'));
    db.saved.set(workout.id, record);
    renderSetup();
    const row = await (await openSheet('music')).findByTestId('setup-soundtrack');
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
    const row = await (await openSheet('music')).findByTestId('setup-soundtrack');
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
    const row = await (await openSheet('music')).findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'stale'));
    expect(within(row).getByTestId('setup-match-music')).toHaveTextContent('Match again');
    expect(row).toHaveTextContent('Match it again.');
  });

  it('says so when the songs could not be saved on this device', async () => {
    useSoundtrackSession.setState({ saveFailed: true });
    useSoundtrackSession.getState().setPlan(workout.id, planSoundtrack(workout, catalog));
    renderSetup();
    expect(
      await (await openSheet('music')).findByTestId('setup-soundtrack-unsaved'),
    ).toHaveTextContent('could not be saved on this device');
  });

  it('removes the matched music again', async () => {
    useSoundtrackSession.getState().setPlan(workout.id, planSoundtrack(workout, catalog));
    renderSetup();
    const row = await (await openSheet('music')).findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    fireEvent.click(within(row).getByTestId('setup-match-remove'));
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'none'));
    expect(useSoundtrackSession.getState().plans).toEqual({});
  });

  it('does not apply a plan made for another version of the ride, and says so', async () => {
    const plan = planSoundtrack(workout, catalog);
    useSoundtrackSession.getState().setPlan(workout.id, { ...plan, fingerprint: 'deadbeef' });
    renderSetup();
    const row = await (await openSheet('music')).findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'stale'));
    expect(row).toHaveTextContent('The ride changed since you matched the music.');
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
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
    const row = await (await openSheet('music')).findByTestId('setup-soundtrack');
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
    expect((await openSheet('music')).queryByTestId('setup-soundtrack')).not.toBeInTheDocument();
  });
});

describe('music by default', () => {
  beforeEach(() => {
    db.settings = { ...DEFAULT_SETTINGS, bikeSetupDone: true };
  });

  it('a fresh profile gets songs matched by itself; Start keeps them', async () => {
    renderSetup();
    const row = await (await openSheet('music')).findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    expect(screen.getByTestId('tile-sound')).toHaveTextContent('Automatic');
    expect(db.saved.size).toBe(0); // looking at a ride writes nothing
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/train');
    const runtime = useSessionStore.getState().runtime!;
    expect(runtime.config.music).toBe(true);
    expect(effectiveMusicCues(runtime.workout).length).toBeGreaterThan(0);
    await waitFor(() => expect(db.saved.has(workout.id)).toBe(true));
  });

  it('Start pressed while the songs are still being matched waits for them', async () => {
    renderSetup();
    fireEvent.click(await screen.findByRole('button', { name: 'Ride' }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/train');
    expect(useSessionStore.getState().runtime!.config.music).toBe(true);
  });

  it('says next to Start that the ride waits for its songs', async () => {
    let release = (): void => {};
    db.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    renderSetup();
    const start = await screen.findByRole('button', { name: 'Ride' });
    const said = screen.getByTestId('start-waiting'); // there before the text: it is announced
    expect(said).toBeEmptyDOMElement();
    fireEvent.click(start);
    expect(said).toHaveTextContent('Getting your songs ready.');
    expect(said).toHaveAttribute('role', 'status');
    expect(start).toHaveAttribute('aria-busy', 'true');
    release();
    expect(await screen.findByTestId('where')).toHaveTextContent('/train');
  });

  it('"Ride" from Start has its songs too', async () => {
    requestRideNow(workout.id);
    renderSetup();
    expect(await screen.findByTestId('where')).toHaveTextContent('/train');
    expect(useSessionStore.getState().runtime!.config.music).toBe(true);
  });

  it('Remove leaves the ride without music (no other songs jump in)', async () => {
    renderSetup();
    const row = await (await openSheet('music')).findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    fireEvent.click(within(row).getByTestId('setup-match-remove'));
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'none'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(row).toHaveAttribute('data-state', 'none');
    expect(screen.getByTestId('tile-sound')).toHaveTextContent('No music');
  });

  it('does not match by itself offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      renderSetup();
      const row = await (await openSheet('music')).findByTestId('setup-soundtrack');
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(row).toHaveAttribute('data-state', 'none');
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe('songs picked by hand', () => {
  const picked = { ...planSoundtrack(workout, catalog), handPicked: true };
  const inSession = () => useSoundtrackSession.getState().plans[workout.id];
  const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 150)));
  beforeEach(() => {
    db.settings = { ...DEFAULT_SETTINGS, bikeSetupDone: true };
  });

  it('are not swapped when the ride changes: the app asks, and Start keeps the saved ones', async () => {
    const record = planRecord(
      { ...picked, fingerprint: '00000000' },
      new Date('2026-12-25T09:00:00.000Z'),
    );
    db.saved.set(workout.id, record);
    renderSetup();
    const notice = await screen.findByTestId('start-notice');
    expect(notice).toHaveTextContent('the songs you picked no longer fit it');
    await settle();
    expect(inSession()).toBe(record.plan);
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
    await screen.findByTestId('where');
    await settle();
    expect(db.saved.get(workout.id)).toBe(record);
  });

  it('are replaced once the rider says so', async () => {
    useSoundtrackSession.getState().setPlan(workout.id, { ...picked, fingerprint: '00000000' });
    renderSetup();
    fireEvent.click(await screen.findByRole('button', { name: 'Match new songs' }));
    const row = await (await openSheet('music')).findByTestId('setup-soundtrack');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'ready'));
    expect(inSession()!.handPicked).toBeUndefined();
    expect(screen.queryByTestId('start-notice')).not.toBeInTheDocument();
  });

  it('"Ride" stops to ask instead of riding in silence', async () => {
    useSoundtrackSession.getState().setPlan(workout.id, { ...picked, fingerprint: '00000000' });
    requestRideNow(workout.id);
    renderSetup();
    expect(await screen.findByTestId('start-notice')).toHaveTextContent('songs you picked');
    await settle();
    expect(useSessionStore.getState().runtime).toBeUndefined();
  });

  it('stay when an own song of theirs is removed, and when another genre is tapped', async () => {
    useSoundtrackSession.getState().setPlan(workout.id, picked);
    renderSetup();
    fireEvent.click(await screen.findByTestId('tile-sound'));
    fireEvent.click((await openSheet('music')).getByRole('radio', { name: 'Genres' }));
    fireEvent.click(await (await openSheet('music')).findByTestId('music-sheet-rock'));
    const ask = await (await openSheet('music')).findByTestId('music-sheet-ask');
    expect(ask).toHaveTextContent('You picked songs by hand, so they stay.');
    await settle();
    expect(inSession()).toBe(picked);
    fireEvent.click(within(ask).getByRole('button', { name: 'Match new songs' }));
    await waitFor(() => expect(inSession()).not.toBe(picked));
    expect(inSession()!.prefs.categories).toContain('rock');
    await waitFor(() => expect(screen.queryByTestId('music-sheet-ask')).not.toBeInTheDocument());

    const at = picked.sections.findIndex((x) => x.picks.length > 0);
    const gone = {
      ...picked,
      sections: picked.sections.map((x, i) =>
        i === at
          ? {
              ...x,
              picks: x.picks.map((p) => ({
                ...p,
                ref: { kind: 'own' as const, id: 'own-abcdefghijk' },
              })),
            }
          : x,
      ),
    };
    act(() => useSoundtrackSession.getState().setPlan(workout.id, gone));
    expect(await (await openSheet('music')).findByTestId('music-sheet-ask')).toHaveTextContent(
      'One of the songs you picked was removed from My songs.',
    );
    await settle();
    expect(inSession()).toBe(gone);
  });
});

describe('leaving the songs without a change', () => {
  it.each([
    ['Back', () => fireEvent.click(screen.getByRole('button', { name: /back/i }))],
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
  ])('%s keeps the music just switched on', async (_name, leave) => {
    // The last ride was without music (see beforeEach).
    render(
      <MemoryRouter initialEntries={[`/setup/${workout.id}`]}>
        <Routes>
          <Route path="/setup/:workoutId" element={<SetupScreen />} />
          <Route path="/soundtrack/:workoutId" element={<SoundtrackWizard />} />
        </Routes>
      </MemoryRouter>,
    );
    const chip = await screen.findByTestId('tile-sound');
    expect(chip).toHaveTextContent('No music');
    fireEvent.click(chip);
    fireEvent.click((await openSheet('music')).getByRole('radio', { name: 'Automatic' }));
    const songs = await (await openSheet('music')).findByTestId('music-sheet-songs');
    await waitFor(() => expect(songs).toBeEnabled());
    fireEvent.click(songs);
    await screen.findByRole('heading', { name: 'Songs in this ride' });
    leave();
    expect(await screen.findByTestId('tile-sound')).toHaveTextContent('Automatic');
  });
});

describe('"Ride" from Start', () => {
  /** A saved plan whose read is held back, and "Ride" pressed for its workout. */
  function rideWithSlowPlan(state?: { cancelTo?: string; musicOn?: boolean }): () => void {
    const plan = planSoundtrack(workout, catalog, { ...DEFAULT_SOUNDTRACK_PREFS, seed: 5 });
    db.saved.set(workout.id, planRecord(plan, new Date('2026-11-23T09:00:00.000Z')));
    db.settings = { ...DEFAULT_SETTINGS, bikeSetupDone: true };
    let release = (): void => {};
    db.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    requestRideNow(workout.id);
    renderSetup(workout.id, state);
    return release;
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 50));

  it('waits for the saved music plan, so the ride has its music', async () => {
    const release = rideWithSlowPlan();
    // Not a silent wait: the cover says what it waits for, and the setup is not drawn.
    expect(await screen.findByText(/Getting your songs ready/)).toBeInTheDocument();
    expect(screen.queryByTestId('setup-screen')).not.toBeInTheDocument();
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
      await screen.findByTestId('ride-hold');
      await act(() => vi.advanceTimersByTimeAsync(7000));
      expect(useSessionStore.getState().runtime).toBeUndefined();
      await act(() => vi.advanceTimersByTimeAsync(1500));
      expect(await screen.findByTestId('where')).toHaveTextContent('/train');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a stray press or key while the songs load does not uncover the setup', async () => {
    const release = rideWithSlowPlan();
    await screen.findByTestId('ride-hold');
    fireEvent.pointerDown(document.body);
    fireEvent.keyDown(document.body, { key: 'Tab' });
    expect(screen.queryByTestId('setup-screen')).not.toBeInTheDocument();
    release();
    expect(await screen.findByTestId('where')).toHaveTextContent('/train');
  });

  it('does not wait for a saved music plan when the music is off', async () => {
    rideWithSlowPlan({ musicOn: false });
    // Well under the 8 s after which a wait for songs gives up.
    expect(await screen.findByTestId('where', undefined, { timeout: 4000 })).toHaveTextContent(
      '/train',
    );
    expect(useSessionStore.getState().runtime!.config.music).toBe(false);
  });

  it('"Cancel" while the songs load leaves without riding', async () => {
    const release = rideWithSlowPlan({ cancelTo: '/back' });
    fireEvent.click(await screen.findByTestId('ride-hold-cancel'));
    expect(await screen.findByTestId('where')).toHaveTextContent('/back');
    release();
    await tick();
    expect(useSessionStore.getState().runtime).toBeUndefined();
  });
});
