import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLAN_SETTINGS, type PlanProgress, type PlanSettings } from '../../domain/plan';
import type { Player } from '../../domain/player';
import { scaleWorkout } from '../../domain/scale';
import { DEFAULT_SETTINGS, type Settings } from '../../domain/settings';
import { totalDurationSec } from '../../domain/workout';

interface Db {
  settings?: Settings;
  players: Player[];
  progress: PlanProgress[];
  puts: Player[];
  failPut?: boolean;
  workouts?: import('../../domain/workout').Workout[];
}
const db: Db = { players: [], progress: [], puts: [] };
const saved: Settings[] = [];

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      workouts: { list: () => Promise.resolve(db.workouts ?? []) },
      activeSession: { clear: () => Promise.resolve() },
      settings: {
        get: () => Promise.resolve(db.settings),
        put: (s: Settings) => {
          saved.push(s);
          return Promise.resolve();
        },
      },
      players: {
        list: () => Promise.resolve(db.players),
        put: (p: Player) => {
          if (db.failPut) return Promise.reject(new Error('disk'));
          db.puts.push(p);
          return Promise.resolve();
        },
      },
      planProgress: {
        get: (id: string) => Promise.resolve(db.progress.find((p) => p.planId === id)),
      },
    }),
}));

vi.setConfig({ testTimeout: 20_000 });

import { builtinWorkouts } from '../data/builtin';
import { resetSettingsForTests } from '../data/useSettings';
import { useSessionStore } from '../training/session-store';
import { resetSoundtrackSessionForTests } from '../soundtrack/session';
import { SetupScreen } from './SetupScreen';

const scalable = builtinWorkouts.find((w) => w.scaling && w.musicCues.length === 0)!;
const withCues = builtinWorkouts.find((w) => w.musicCues.length > 0);

const mirek: Player = { id: 'p1', name: 'Mirek', ftp: 270 };
const ania: Player = { id: 'p2', name: 'Ania', ftp: 190 };

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname}</div>;
}

function renderSetup(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/setup/:workoutId" element={<SetupScreen />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

function progress(settings: PlanSettings): PlanProgress {
  return {
    id: 'plan-x',
    planId: 'plan-x',
    startedAt: '2026-01-01T00:00:00.000Z',
    settings,
    entries: [],
  };
}

/** The rider's last ride had no music, so none is matched (the workout stays as it is). */
function lastRideWithoutMusic(): void {
  db.settings = {
    ...db.settings!,
    rideMemory: {
      knobPower: { background: 'basic', hud: 'solo', playerIds: [], music: false },
    },
  };
}

beforeEach(() => {
  // These tests work with the advanced settings, which start closed.
  localStorage.setItem('hypercycling.setup.advanced', '1');
  // A bike with a power meter (the default bike has none): riders carry an FTP in these tests.
  db.settings = {
    ...DEFAULT_SETTINGS,
    equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: true },
  };
  db.players = [mirek, ania];
  db.progress = [];
  db.puts = [];
  db.failPut = false;
  db.workouts = undefined;
  saved.length = 0;
  resetSettingsForTests();
  resetSoundtrackSessionForTests(); // songs matched in one test are not the next one's
  useSessionStore.setState({ runtime: undefined });
});

describe('SetupScreen', () => {
  it('shows the workout summary and badge from the plan', async () => {
    db.progress = [progress(DEFAULT_PLAN_SETTINGS)];
    renderSetup(`/setup/${scalable.id}?plan=plan-x&week=3&slot=progres`);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(scalable.name);
    expect(screen.getByTestId('setup-badge')).toHaveTextContent('Progress · week 3');
    expect(screen.getByTestId('profile-chart')).toBeInTheDocument();
    expect(screen.getByTestId('setup-time')).toBeInTheDocument();
  });

  it('the optional easy ride takes the plan length, not its difficulty, and is no plan session', async () => {
    lastRideWithoutMusic();
    db.progress = [progress({ ...DEFAULT_PLAN_SETTINGS, sessionMinutes: 30, difficulty: 5 })];
    renderSetup('/setup/zone2-cadence-60?extra=plan-x');
    fireEvent.click(await screen.findByRole('button', { name: 'Start' }));
    await screen.findByTestId('where');
    const easy = builtinWorkouts.find((w) => w.id === 'zone2-cadence-60')!;
    const runtime = useSessionStore.getState().runtime!;
    expect(runtime.workout).toEqual(scaleWorkout(easy, { targetMinutes: 30, difficultyPct: 0 }));
    expect(runtime.plan).toBeUndefined();
    expect(runtime.options?.setupExtraOf).toBe('plan-x');
  });

  it('without a plan there is no badge', async () => {
    renderSetup(`/setup/${scalable.id}`);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByTestId('setup-badge')).not.toBeInTheDocument();
  });

  it('Start builds the runtime scaled by the plan settings and saves the choices', async () => {
    lastRideWithoutMusic();
    const settings: PlanSettings = { ...DEFAULT_PLAN_SETTINGS, sessionMinutes: 30, difficulty: 5 };
    db.progress = [progress(settings)];
    renderSetup(`/setup/${scalable.id}?plan=plan-x&week=2&slot=freestyle`);

    fireEvent.click(await screen.findByRole('button', { name: /Mirek/ }));
    fireEvent.click(screen.getByRole('switch', { name: 'Beeps' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));

    expect(await screen.findByTestId('where')).toHaveTextContent('/train');
    const runtime = useSessionStore.getState().runtime!;
    const expected = scaleWorkout(scalable, { targetMinutes: 30, difficultyPct: 5 });
    expect(runtime.workout).toEqual(expected);
    expect(totalDurationSec(runtime.workout)).not.toBe(totalDurationSec(scalable));
    expect(runtime.config).toEqual({
      background: 'basic',
      hud: 'players',
      playerIds: ['p1'],
      music: false,
    });
    expect(runtime.players).toEqual([mirek]);
    expect(runtime.plan).toEqual({ planId: 'plan-x', week: 2, slot: 'freestyle' });
    expect(runtime.segments.length).toBeGreaterThan(0);

    // R19: the choices belong to this ride; the saved defaults are not touched.
    expect(runtime.options).toMatchObject({ sounds: false, coach: true });
    await new Promise((r) => setTimeout(r, 20));
    // The answered bike question and this bike's ride memory; the saved defaults stay.
    const stored = saved.at(-1)!;
    expect(stored).toMatchObject({ bikeSetupDone: true, sounds: DEFAULT_SETTINGS.sounds });
    expect(stored.lastSession).toBeUndefined();
    expect(Object.values(stored.rideMemory ?? {})).toHaveLength(1);
  });

  it('preselects the me rider, or the only rider', async () => {
    db.players = [mirek, ania];
    db.players = [{ ...mirek, isMe: true }, ania];
    const first = renderSetup(`/setup/${scalable.id}`);
    expect(await screen.findByRole('button', { name: /Mirek/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /Ania/ })).toHaveAttribute('aria-pressed', 'false');
    first.unmount();
    resetSettingsForTests();
    db.players = [ania];
    renderSetup(`/setup/${scalable.id}`);
    expect(await screen.findByRole('button', { name: /Ania/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('says why Show riders is unavailable: no rider (every v3 layout has room)', async () => {
    renderSetup(`/setup/${scalable.id}`);
    expect(await screen.findByTestId('layout-hint')).toHaveTextContent(/Select a rider/);
    expect(screen.getByRole('switch', { name: 'Show riders' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /^World/ }));
    expect(screen.getByTestId('layout-hint')).toHaveTextContent(/Select a rider/);
    fireEvent.click(screen.getByRole('button', { name: /Mirek/ }));
    expect(screen.queryByTestId('layout-hint')).toBeNull();
    expect(screen.getByRole('switch', { name: 'Show riders' })).toBeEnabled();
    fireEvent.click(screen.getByRole('radio', { name: 'Cockpit' }));
    expect(screen.queryByTestId('layout-hint')).toBeNull();
    expect(screen.getByRole('switch', { name: 'Show riders' })).toBeEnabled();
  });

  it('shows the reason under a disabled Music toggle (a ride too short to match music)', async () => {
    db.workouts = [
      {
        ...scalable,
        id: 'user-short',
        source: { kind: 'user' },
        scaling: undefined,
        songs: undefined,
        blocks: [{ kind: 'steady', id: 'b1', durationSec: 120, intensity: { effort: 3 } }],
      } as (typeof builtinWorkouts)[number],
    ];
    renderSetup('/setup/user-short');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByTestId('music-hint')).toHaveTextContent(/no pinned tracks/i);
    expect(screen.getByRole('switch', { name: 'Music in this ride' })).toBeDisabled();
    db.workouts = undefined;
  });

  it('keeps the Music toggle on offer for a long ride without songs', async () => {
    renderSetup(`/setup/${scalable.id}`);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByTestId('music-hint')).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Music in this ride' })).toBeEnabled();
  });

  it('says the choices are for this ride only', async () => {
    lastRideWithoutMusic();
    renderSetup(`/setup/${scalable.id}`);
    expect(await screen.findByText(/this ride only/i)).toBeInTheDocument();
  });

  it('a freestyle start without plan or players is solo and unscaled', async () => {
    lastRideWithoutMusic();
    renderSetup(`/setup/${scalable.id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Start' }));
    await screen.findByTestId('where');
    const runtime = useSessionStore.getState().runtime!;
    expect(runtime.workout).toEqual(scalable);
    expect(runtime.config.hud).toBe('solo');
    expect(runtime.plan).toBeUndefined();
  });

  it('a preselected rider does not switch the layout away from the Settings default', async () => {
    db.players = [{ ...mirek, isMe: true }, ania];
    renderSetup(`/setup/${scalable.id}`);
    expect(await screen.findByRole('button', { name: /Mirek/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // No ride yet: the World, in Cockpit, stored as "nothing picked".
    expect(screen.getByRole('radio', { name: 'Cockpit' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Show riders' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByTestId('where');
    expect(useSessionStore.getState().runtime!.config).toMatchObject({
      background: 'world',
      hud: 'players',
      playerIds: ['p1'],
    });
  });

  it('music starts on when Settings has it on by default and the workout has cues', async () => {
    if (!withCues) return;
    db.settings = {
      ...DEFAULT_SETTINGS,
      lastSession: { background: 'basic', hud: 'solo', playerIds: [], music: true },
    };
    renderSetup(`/setup/${withCues.id}`);
    expect(await screen.findByRole('switch', { name: 'Music in this ride' })).toBeChecked();
  });

  it('prefills players and toggles from the last session', async () => {
    db.settings = {
      ...DEFAULT_SETTINGS,
      coach: false,
      equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: true },
      lastSession: { background: 'basic', hud: 'players', playerIds: ['p2', 'gone'], music: false },
    };
    renderSetup(`/setup/${scalable.id}`);
    expect(await screen.findByRole('button', { name: /Ania/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /Mirek/ })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('switch', { name: 'On-screen cues' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Classic' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Show riders' })).toBeChecked();
  });

  it('layout: every layout is offered on Basic; Show riders can be switched off', async () => {
    renderSetup(`/setup/${scalable.id}`);
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click(screen.getByRole('button', { name: /Basic/ }));
    expect(screen.getByRole('switch', { name: 'Show riders' })).toBeDisabled();
    for (const name of ['Classic', 'Cockpit', 'Column']) {
      expect(screen.getByRole('radio', { name })).toBeEnabled();
    }
    expect(screen.queryByRole('radio', { name: 'Corners' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Minimal' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Mirek/ }));
    expect(screen.getByRole('switch', { name: 'Show riders' })).toBeChecked();
    fireEvent.click(screen.getByRole('switch', { name: 'Show riders' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByTestId('where');
    expect(useSessionStore.getState().runtime!.config).toMatchObject({
      hud: 'solo',
      playerIds: ['p1'],
    });
  });

  it('World, YouTube and Basic are all selectable', async () => {
    renderSetup(`/setup/${scalable.id}`);
    expect(await screen.findByRole('button', { name: /^World/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /YouTube/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Basic/ })).toBeEnabled();
  });

  it('offers the world only for World and saves the choice on start', async () => {
    renderSetup(`/setup/${scalable.id}`);
    fireEvent.click(await screen.findByRole('button', { name: /Basic/ }));
    expect(screen.queryByRole('radio', { name: 'Road' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^World/ }));
    expect(screen.getByRole('radio', { name: 'Neon tunnel' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Road' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByTestId('where');
    expect(useSessionStore.getState().runtime!.options?.world).toBe('road');
    await new Promise((r) => setTimeout(r, 20));
    // The answered bike question and this bike's ride memory; the saved defaults stay.
    const stored = saved.at(-1)!;
    expect(stored).toMatchObject({ bikeSetupDone: true, sounds: DEFAULT_SETTINGS.sounds });
    expect(stored.lastSession).toBeUndefined();
    expect(Object.values(stored.rideMemory ?? {})).toHaveLength(1);
  });

  it('World offers every layout (Cockpit by default), with or without riders', async () => {
    renderSetup(`/setup/${scalable.id}`);
    fireEvent.click(await screen.findByRole('button', { name: /^World/ }));
    expect(screen.getByRole('radio', { name: 'Cockpit' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /Mirek/ }));
    for (const name of ['Classic', 'Cockpit', 'Column']) {
      expect(screen.getByRole('radio', { name })).toBeEnabled();
    }
    fireEvent.click(screen.getByRole('radio', { name: 'Column' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByTestId('where');
    expect(useSessionStore.getState().runtime!.config).toMatchObject({
      background: 'world',
      hud: 'column',
      playerIds: ['p1'],
    });
  });

  it('music with pinned songs: the switch turns it on for the ride', async () => {
    if (!withCues) return;
    renderSetup(`/setup/${withCues.id}`);
    const sw = await screen.findByRole('switch', { name: 'Music in this ride' });
    expect(sw).toBeEnabled();
    fireEvent.click(sw);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByTestId('where');
    expect(useSessionStore.getState().runtime!.config.music).toBe(true);
  });

  it('adding a player validates name and FTP, saves it and selects it', async () => {
    renderSetup(`/setup/${scalable.id}`);
    fireEvent.click(await screen.findByRole('button', { name: /^Add$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add rider' }));
    expect(screen.getByText('Enter a name of 1 to 24 characters.')).toBeInTheDocument();
    expect(screen.getByText('FTP must be a whole number from 50 to 600.')).toBeInTheDocument();
    expect(db.puts).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Kasia' } });
    fireEvent.change(screen.getByLabelText('FTP (W)'), { target: { value: '700' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add rider' }));
    expect(screen.queryByText('Enter a name of 1 to 24 characters.')).not.toBeInTheDocument();
    expect(screen.getByText('FTP must be a whole number from 50 to 600.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('FTP (W)'), { target: { value: '220' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add rider' }));
    const chip = await screen.findByRole('button', { name: /Kasia/ });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(db.puts).toHaveLength(1);
    expect(db.puts[0]).toMatchObject({ name: 'Kasia', ftp: 220 });
  });

  it('a double submit saves the rider once', async () => {
    renderSetup(`/setup/${scalable.id}`);
    fireEvent.click(await screen.findByRole('button', { name: /^Add$/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Kasia' } });
    fireEvent.change(screen.getByLabelText('FTP (W)'), { target: { value: '220' } });
    const form = screen.getByTestId('add-player-form');
    fireEvent.submit(form);
    fireEvent.submit(form);
    await screen.findByRole('button', { name: /Kasia/ });
    expect(db.puts).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /Kasia/ })).toHaveLength(1);
  });

  it('after a failed save the form can be submitted again', async () => {
    db.failPut = true;
    renderSetup(`/setup/${scalable.id}`);
    fireEvent.click(await screen.findByRole('button', { name: /^Add$/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Kasia' } });
    fireEvent.change(screen.getByLabelText('FTP (W)'), { target: { value: '220' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add rider' }));
    await screen.findByText('The rider could not be saved. Try again.');
    db.failPut = false;
    fireEvent.click(screen.getByRole('button', { name: 'Add rider' }));
    await screen.findByRole('button', { name: /Kasia/ });
    expect(db.puts).toHaveLength(1);
  });

  it('a failed save shows an error and does not add or select the rider', async () => {
    db.failPut = true;
    renderSetup(`/setup/${scalable.id}`);
    fireEvent.click(await screen.findByRole('button', { name: /^Add$/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Kasia' } });
    fireEvent.change(screen.getByLabelText('FTP (W)'), { target: { value: '220' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add rider' }));
    expect(await screen.findByText('The rider could not be saved. Try again.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Kasia/ })).not.toBeInTheDocument();
  });

  it('allows at most 10 riders in a session', async () => {
    db.players = Array.from({ length: 11 }, (_, i) => ({
      id: `q${i}`,
      name: `Rider${i}`,
      ftp: 200,
    }));
    renderSetup(`/setup/${scalable.id}`);
    await screen.findByRole('heading', { level: 1 });
    for (let i = 0; i < 10; i++) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`Rider${i} `) }));
    }
    expect(screen.getByRole('button', { name: /Rider10 / })).toBeDisabled();
  });

  it('old ride screen: on a phone one rider rides: picking another replaces the first, no group switch', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: q.includes('pointer: coarse'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    localStorage.setItem('hc.flag.tabliczka', '0');
    try {
      db.settings = {
        ...DEFAULT_SETTINGS,
        equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: true },
        // Saved from a group ride on the laptop: the phone keeps only the first.
        lastSession: { background: 'basic', hud: 'players', playerIds: ['p1', 'p2'], music: false },
      };
      renderSetup(`/setup/${scalable.id}`);
      const mirekChip = await screen.findByRole('button', { name: /Mirek/ });
      const aniaChip = screen.getByRole('button', { name: /Ania/ });
      expect(mirekChip).toHaveAttribute('aria-pressed', 'true');
      expect(aniaChip).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByTestId('solo-note')).toHaveAttribute('data-solo', 'phone');
      expect(screen.queryByRole('switch', { name: 'Show riders' })).not.toBeInTheDocument();
      fireEvent.click(aniaChip);
      expect(aniaChip).toHaveAttribute('aria-pressed', 'true');
      expect(mirekChip).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(screen.getByRole('button', { name: 'Start' }));
      expect(await screen.findByTestId('where')).toHaveTextContent('/train');
      expect(useSessionStore.getState().runtime!.players).toEqual([ania]);
      expect(useSessionStore.getState().runtime!.config.playerIds).toEqual(['p2']);
    } finally {
      localStorage.removeItem('hc.flag.tabliczka');
      window.matchMedia = original;
    }
  });

  it('without watts on the bike the riders panel is off, and says why (A2)', async () => {
    db.settings = { ...DEFAULT_SETTINGS };
    renderSetup(`/setup/${scalable.id}`);
    fireEvent.click(await screen.findByRole('button', { name: /Mirek/ }));
    fireEvent.click(screen.getByRole('button', { name: /Ania/ }));
    const riders = screen.getByRole('switch', { name: 'Show riders' });
    expect(riders).toBeDisabled();
    expect(screen.getByTestId('layout-hint')).toHaveTextContent('Without watts on the bike');
  });

  it('an unknown workout goes back home', async () => {
    renderSetup('/setup/nope');
    expect(await screen.findByTestId('where')).toHaveTextContent('/');
  });
});

describe('SetupScreen edit link (H3)', () => {
  it('own workouts offer Edit; built-ins do not', async () => {
    db.workouts = [{ ...scalable, id: 'mine-1', name: 'Mine', source: { kind: 'user' } }];
    renderSetup('/setup/mine-1');
    const edit = await screen.findByRole('link', { name: 'Edit' });
    expect(edit).toHaveAttribute('href', '/editor/mine-1');
  });

  it('a built-in has no Edit link', async () => {
    renderSetup(`/setup/${scalable.id}`);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
  });
});

describe('SetupScreen redesign: who rides, advanced settings, sticky Start', () => {
  const knobSettings = (): Settings => ({
    ...DEFAULT_SETTINGS,
    equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: false },
  });

  it('asks only who rides; the rest waits in a closed, remembered accordion', async () => {
    localStorage.removeItem('hypercycling.setup.advanced');
    renderSetup(`/setup/${scalable.id}`);
    expect(await screen.findByRole('heading', { level: 2, name: 'Who is riding?' })).toBeVisible();
    const toggle = screen.getByTestId('advanced-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('switch', { name: 'Beeps' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Screen layout' })).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    for (const group of ['Music', 'Screen', 'Coach', 'Equipment']) {
      expect(screen.getByRole('heading', { level: 3, name: group })).toBeInTheDocument();
    }
    expect(screen.getByRole('switch', { name: 'Beeps' })).toBeInTheDocument();
    expect(localStorage.getItem('hypercycling.setup.advanced')).toBe('1');
  });

  it('opens by itself when it was left open', async () => {
    renderSetup(`/setup/${scalable.id}`);
    expect(await screen.findByTestId('advanced-toggle')).toHaveAttribute('aria-expanded', 'true');
  });

  it('the sticky bar has Music, layout and More shortcuts next to Start', async () => {
    localStorage.removeItem('hypercycling.setup.advanced');
    if (!withCues) return;
    renderSetup(`/setup/${withCues.id}`);
    const bar = await screen.findByTestId('start-bar');
    const music = within(bar).getByTestId('bar-music');
    expect(music).toHaveTextContent('Music: off');
    fireEvent.click(music);
    const sheet = screen.getByRole('dialog', { name: 'Music' });
    expect(within(sheet).getByRole('radio', { name: 'Off' })).toBeChecked();
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Automatic' }));
    expect(sheet).toHaveTextContent('This workout has its own songs.');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
    expect(music).toHaveTextContent('Music: auto');
    // One way into the ride settings: the closed accordion line is not shown beside the chip.
    expect(screen.getByTestId('advanced')).toHaveAttribute('data-chip-bar', 'true');
    expect(within(bar).getByTestId('bar-more')).toHaveTextContent('Ride settings');

    fireEvent.click(within(bar).getByTestId('bar-layout'));
    const dialog = screen.getByRole('dialog', { name: 'Screen layout' });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Column' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(bar).getByTestId('bar-layout')).toHaveTextContent('Column');

    fireEvent.click(within(bar).getByTestId('bar-more'));
    expect(screen.getByTestId('advanced-toggle')).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(within(bar).getByRole('button', { name: 'Start' }));
    await screen.findByTestId('where');
    const config = useSessionStore.getState().runtime!.config;
    expect(config.music).toBe(true);
  });

  it('Start stays disabled without a YouTube link and the bar says where to fix it', async () => {
    localStorage.removeItem('hypercycling.setup.advanced');
    db.settings = {
      ...DEFAULT_SETTINGS,
      lastSession: { background: 'youtube', hud: 'immersive', playerIds: [], music: false },
    };
    renderSetup(`/setup/${scalable.id}`);
    const bar = await screen.findByTestId('start-bar');
    expect(within(bar).getByRole('button', { name: 'Start' })).toBeDisabled();
    fireEvent.click(within(bar).getByRole('button', { name: 'Fix it' }));
    expect(screen.getByTestId('advanced-toggle')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('YouTube link')).toBeInTheDocument();
  });

  it('an Experience starts with music on and only a status line above Start', async () => {
    localStorage.removeItem('hypercycling.setup.advanced');
    renderSetup('/setup/class-neon-grid-45?exp=neon-grid-45');
    const bar = await screen.findByTestId('start-bar');
    expect(within(bar).getByTestId('start-status')).toHaveTextContent('Music: YouTube · on');
    expect(within(bar).queryByTestId('bar-music')).not.toBeInTheDocument();
    expect(screen.getByTestId('advanced-toggle')).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(within(bar).getByRole('button', { name: 'Start' }));
    await screen.findByTestId('where');
    expect(useSessionStore.getState().runtime!.config.music).toBe(true);
  });

  it('an Experience is lean: its own title, songs instead of blocks, no Class: prefix', async () => {
    renderSetup('/setup/class-neon-grid-45?exp=neon-grid-45');
    expect(await screen.findByRole('heading', { level: 1, name: 'Neon Grid 45' })).toBeVisible();
    expect(screen.getByTestId('setup-experience')).toHaveTextContent('Experience');
    expect(screen.getByTestId('setup-songs')).toHaveTextContent('11');
    expect(screen.queryByTestId('setup-blocks')).not.toBeInTheDocument();
    // one place for the bike (Equipment); no second "Bike: …" line under the riders
    expect(screen.queryByText(/^Bike:/)).not.toBeInTheDocument();
  });

  it('Experience advanced settings: four ordered groups, a layout list, no riders switch', async () => {
    renderSetup('/setup/class-neon-grid-45?exp=neon-grid-45');
    await screen.findByTestId('advanced-toggle');
    const groups = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(groups).toEqual(['Music', 'Screen', 'Coach', 'Equipment']);
    expect(screen.getByRole('combobox', { name: 'Screen layout' })).toHaveValue('cockpit');
    expect(screen.getAllByRole('option')).toHaveLength(
      5 + 3, // Classic, Cockpit, Column, Focus, the bottom bar (H1) and the three music sources
    );
    expect(screen.getByRole('switch', { name: 'Lite (weaker device)' })).not.toBeChecked();
    expect(screen.queryByRole('switch', { name: 'Show riders' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Screen layout' })).not.toBeInTheDocument();
  });

  it('the "?" of a row reveals its explanation in place, and Escape closes it', async () => {
    renderSetup('/setup/class-neon-grid-45?exp=neon-grid-45');
    const help = await screen.findByRole('button', { name: 'Help: Screen layout' });
    expect(help).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/no room for the riders panel/)).not.toBeInTheDocument();
    fireEvent.click(help);
    expect(help).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/no room for the riders panel/)).toBeVisible();
    fireEvent.keyDown(help, { key: 'Escape' });
    expect(help).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/no room for the riders panel/)).not.toBeInTheDocument();
  });

  it('an Experience shows the riders by itself and keeps the chosen layout', async () => {
    renderSetup('/setup/class-neon-grid-45?exp=neon-grid-45');
    const layout = await screen.findByRole('combobox', { name: 'Screen layout' });
    fireEvent.click(screen.getByRole('button', { name: /Mirek/ }));
    fireEvent.change(layout, { target: { value: 'column' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByTestId('where');
    expect(useSessionStore.getState().runtime!.config).toMatchObject({
      background: 'world',
      hud: 'column',
      playerIds: ['p1'],
    });
    expect(useSessionStore.getState().runtime!.config.showRiders).toBeUndefined(); // on
  });

  it('an older saved ride (Basic, Solo, riders off) does not leak into an Experience', async () => {
    db.settings = {
      ...DEFAULT_SETTINGS,
      lastSession: {
        background: 'basic',
        hud: 'solo',
        showRiders: false,
        playerIds: [],
        music: false,
      },
    };
    renderSetup('/setup/class-neon-grid-45?exp=neon-grid-45');
    await screen.findByRole('heading', { level: 1, name: 'Neon Grid 45' });
    expect(screen.getByRole('combobox', { name: 'Screen layout' })).toHaveValue('cockpit');
    expect(screen.getByRole('switch', { name: 'Lite (weaker device)' })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'Music in this ride' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByTestId('where');
    expect(useSessionStore.getState().runtime!.config).toMatchObject({
      background: 'world',
      hud: 'players',
      music: true,
    });
  });

  it('a manual knob never shows or asks for watts', async () => {
    db.settings = knobSettings();
    renderSetup(`/setup/${scalable.id}`);
    const chip = await screen.findByRole('button', { name: /Mirek/ });
    expect(chip).toHaveTextContent('Mirek');
    expect(chip).not.toHaveTextContent('270');
    expect(chip).not.toHaveTextContent(/\bW\b/);

    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    expect(screen.queryByLabelText('FTP (W)')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Kasia' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add rider' }));
    expect(await screen.findByRole('button', { name: /Kasia/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(db.puts[0]).toMatchObject({ name: 'Kasia', ftp: 200 });
  });

  it('a bike with a power meter keeps the watts and the FTP field', async () => {
    renderSetup(`/setup/${scalable.id}`);
    expect(await screen.findByRole('button', { name: /Mirek/ })).toHaveTextContent('270 W');
    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    expect(screen.getByLabelText('FTP (W)')).toBeInTheDocument();
  });
});
