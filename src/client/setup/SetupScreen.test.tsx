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
import { closeSheet, openSheet } from './open-sheet';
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

  it('the Tabata finisher is off by default and adds itself to this ride only', async () => {
    lastRideWithoutMusic();
    renderSetup('/setup/demo-mixed');
    const toggle = await screen.findByRole('switch', { name: 'Tabata finisher' });
    expect(toggle).not.toBeChecked();
    expect(screen.getByTestId('setup-time')).toHaveTextContent('9:00');
    expect(screen.getByTestId('setup-blocks')).toHaveTextContent('10');
    fireEvent.click(toggle);
    expect(screen.getByTestId('setup-time')).toHaveTextContent('13:00');
    expect(screen.getByTestId('setup-blocks')).toHaveTextContent('26');
    expect(screen.getByTestId('setup-tabata-note')).toHaveTextContent('+4 min');
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
    await screen.findByTestId('where');
    const runtime = useSessionStore.getState().runtime!;
    expect(totalDurationSec(runtime.workout)).toBe(780);
    expect(runtime.segments).toHaveLength(26);
    expect(JSON.stringify(saved)).not.toMatch(/tabata/i);
    const demo = builtinWorkouts.find((w) => w.id === 'demo-mixed')!;
    expect(totalDurationSec(demo)).toBe(540);
  });

  it('offers no Tabata in a class led by its songs, nor in an FTP test', async () => {
    const first = renderSetup('/setup/class-hiit-30');
    await screen.findByRole('button', { name: 'Ride' });
    expect(screen.queryByRole('switch', { name: 'Tabata finisher' })).toBeNull();
    first.unmount();
    renderSetup('/setup/ftp-test-20');
    await screen.findByRole('button', { name: 'Ride' });
    expect(screen.queryByRole('switch', { name: 'Tabata finisher' })).toBeNull();
  });

  it('the optional easy ride takes the plan length, not its difficulty, and is no plan session', async () => {
    lastRideWithoutMusic();
    db.progress = [progress({ ...DEFAULT_PLAN_SETTINGS, sessionMinutes: 30, difficulty: 5 })];
    renderSetup('/setup/zone2-cadence-60?extra=plan-x');
    fireEvent.click(await screen.findByRole('button', { name: 'Ride' }));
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

    fireEvent.click(await (await openSheet('who')).findByRole('button', { name: /Mirek/ }));
    fireEvent.click((await openSheet('signals')).getByRole('switch', { name: 'Beeps' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));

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
    expect(await (await openSheet('who')).findByRole('button', { name: /Mirek/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect((await openSheet('who')).getByRole('button', { name: /Ania/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    first.unmount();
    resetSettingsForTests();
    db.players = [ania];
    renderSetup(`/setup/${scalable.id}`);
    expect(await (await openSheet('who')).findByRole('button', { name: /Ania/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('says why Show riders is unavailable: no rider (every v3 layout has room)', async () => {
    renderSetup(`/setup/${scalable.id}`);
    expect(await (await openSheet('screen')).findByTestId('layout-hint')).toHaveTextContent(
      /Pick who is riding/,
    );
    expect((await openSheet('screen')).getByRole('switch', { name: 'Show riders' })).toBeDisabled();
    fireEvent.click((await openSheet('screen')).getByRole('button', { name: /^World/ }));
    expect((await openSheet('screen')).getByTestId('layout-hint')).toHaveTextContent(
      /Pick who is riding/,
    );
    fireEvent.click((await openSheet('who')).getByRole('button', { name: /Mirek/ }));
    expect((await openSheet('screen')).queryByTestId('layout-hint')).toBeNull();
    expect((await openSheet('screen')).getByRole('switch', { name: 'Show riders' })).toBeEnabled();
    fireEvent.click((await openSheet('screen')).getByRole('radio', { name: 'Cockpit' }));
    expect((await openSheet('screen')).queryByTestId('layout-hint')).toBeNull();
    expect((await openSheet('screen')).getByRole('switch', { name: 'Show riders' })).toBeEnabled();
  });

  it('says why there is no music to choose (a ride too short to match music)', async () => {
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
    expect((await openSheet('music')).getByTestId('music-hint')).toHaveTextContent(
      /no pinned tracks/i,
    );
    expect(screen.getByTestId('tile-sound')).toHaveTextContent('No tracks');
    expect(screen.queryByRole('radio', { name: 'Automatic' })).not.toBeInTheDocument();
    db.workouts = undefined;
  });

  it('offers music for a long ride without songs', async () => {
    renderSetup(`/setup/${scalable.id}`);
    await screen.findByRole('heading', { level: 1 });
    expect((await openSheet('music')).queryByTestId('music-hint')).not.toBeInTheDocument();
    expect((await openSheet('music')).getByRole('radio', { name: 'Automatic' })).toBeEnabled();
  });

  it('a freestyle start without plan or players is solo and unscaled', async () => {
    lastRideWithoutMusic();
    renderSetup(`/setup/${scalable.id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Ride' }));
    await screen.findByTestId('where');
    const runtime = useSessionStore.getState().runtime!;
    expect(runtime.workout).toEqual(scalable);
    expect(runtime.config.hud).toBe('solo');
    expect(runtime.plan).toBeUndefined();
  });

  it('a preselected rider does not switch the layout away from the Settings default', async () => {
    db.players = [{ ...mirek, isMe: true }, ania];
    renderSetup(`/setup/${scalable.id}`);
    expect(await (await openSheet('who')).findByRole('button', { name: /Mirek/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // No ride yet: the World, in Cockpit, stored as "nothing picked".
    expect((await openSheet('screen')).getByRole('radio', { name: 'Cockpit' })).toBeChecked();
    expect(
      (await openSheet('screen')).getByRole('switch', { name: 'Show riders' }),
    ).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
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
    expect((await openSheet('music')).getByRole('radio', { name: 'Automatic' })).toBeChecked();
  });

  it('prefills players and toggles from the last session', async () => {
    db.settings = {
      ...DEFAULT_SETTINGS,
      coach: false,
      equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: true },
      lastSession: { background: 'basic', hud: 'players', playerIds: ['p2', 'gone'], music: false },
    };
    renderSetup(`/setup/${scalable.id}`);
    expect(await (await openSheet('who')).findByRole('button', { name: /Ania/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect((await openSheet('who')).getByRole('button', { name: /Mirek/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(
      (await openSheet('signals')).getByRole('switch', { name: 'On-screen cues' }),
    ).not.toBeChecked();
    expect((await openSheet('screen')).getByRole('radio', { name: 'Classic' })).toBeChecked();
    expect((await openSheet('screen')).getByRole('switch', { name: 'Show riders' })).toBeChecked();
  });

  it('layout: every layout is offered on Basic; Show riders can be switched off', async () => {
    renderSetup(`/setup/${scalable.id}`);
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click((await openSheet('screen')).getByRole('button', { name: /Basic/ }));
    expect((await openSheet('screen')).getByRole('switch', { name: 'Show riders' })).toBeDisabled();
    for (const name of ['Classic', 'Cockpit', 'Column']) {
      expect((await openSheet('screen')).getByRole('radio', { name })).toBeEnabled();
    }
    expect((await openSheet('screen')).queryByRole('radio', { name: 'Corners' })).toBeNull();
    expect((await openSheet('screen')).queryByRole('radio', { name: 'Minimal' })).toBeNull();
    fireEvent.click((await openSheet('who')).getByRole('button', { name: /Mirek/ }));
    expect((await openSheet('screen')).getByRole('switch', { name: 'Show riders' })).toBeChecked();
    fireEvent.click((await openSheet('screen')).getByRole('switch', { name: 'Show riders' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
    await screen.findByTestId('where');
    expect(useSessionStore.getState().runtime!.config).toMatchObject({
      hud: 'solo',
      playerIds: ['p1'],
    });
  });

  it('World, YouTube and Basic are all selectable', async () => {
    renderSetup(`/setup/${scalable.id}`);
    expect(
      await (await openSheet('screen')).findByRole('button', { name: /^World/ }),
    ).toBeEnabled();
    expect((await openSheet('screen')).getByRole('button', { name: /YouTube/ })).toBeEnabled();
    expect((await openSheet('screen')).getByRole('button', { name: /Basic/ })).toBeEnabled();
  });

  it('offers the world only for World and saves the choice on start', async () => {
    renderSetup(`/setup/${scalable.id}`);
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click((await openSheet('screen')).getByRole('button', { name: /Basic/ }));
    expect((await openSheet('screen')).queryByRole('radio', { name: 'Road' })).toBeNull();
    fireEvent.click((await openSheet('screen')).getByRole('button', { name: /^World/ }));
    expect((await openSheet('screen')).getByRole('radio', { name: 'Neon tunnel' })).toBeChecked();
    fireEvent.click((await openSheet('screen')).getByRole('radio', { name: 'Road' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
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
    fireEvent.click(await (await openSheet('screen')).findByRole('button', { name: /^World/ }));
    expect((await openSheet('screen')).getByRole('radio', { name: 'Cockpit' })).toBeChecked();
    fireEvent.click((await openSheet('who')).getByRole('button', { name: /Mirek/ }));
    for (const name of ['Classic', 'Cockpit', 'Column']) {
      expect((await openSheet('screen')).getByRole('radio', { name })).toBeEnabled();
    }
    fireEvent.click((await openSheet('screen')).getByRole('radio', { name: 'Column' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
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
    fireEvent.click((await openSheet('music')).getByRole('radio', { name: 'Automatic' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
    await screen.findByTestId('where');
    expect(useSessionStore.getState().runtime!.config.music).toBe(true);
  });

  it('adding a player validates name and FTP, saves it and selects it', async () => {
    renderSetup(`/setup/${scalable.id}`);
    fireEvent.click(await (await openSheet('who')).findByRole('button', { name: /^Add$/ }));
    fireEvent.click((await openSheet('who')).getByRole('button', { name: 'Add rider' }));
    expect(
      (await openSheet('who')).getByText('Enter a name of 1 to 24 characters.'),
    ).toBeInTheDocument();
    expect(
      (await openSheet('who')).getByText('FTP must be a whole number from 50 to 600.'),
    ).toBeInTheDocument();
    expect(db.puts).toHaveLength(0);

    fireEvent.change((await openSheet('who')).getByLabelText('Name'), {
      target: { value: 'Kasia' },
    });
    fireEvent.change((await openSheet('who')).getByLabelText('FTP (W)'), {
      target: { value: '700' },
    });
    fireEvent.click((await openSheet('who')).getByRole('button', { name: 'Add rider' }));
    expect(
      (await openSheet('who')).queryByText('Enter a name of 1 to 24 characters.'),
    ).not.toBeInTheDocument();
    expect(
      (await openSheet('who')).getByText('FTP must be a whole number from 50 to 600.'),
    ).toBeInTheDocument();

    fireEvent.change((await openSheet('who')).getByLabelText('FTP (W)'), {
      target: { value: '220' },
    });
    fireEvent.click((await openSheet('who')).getByRole('button', { name: 'Add rider' }));
    const chip = await (await openSheet('who')).findByRole('button', { name: /Kasia/ });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(db.puts).toHaveLength(1);
    expect(db.puts[0]).toMatchObject({ name: 'Kasia', ftp: 220 });
  });

  it('a double submit saves the rider once', async () => {
    renderSetup(`/setup/${scalable.id}`);
    fireEvent.click(await (await openSheet('who')).findByRole('button', { name: /^Add$/ }));
    fireEvent.change((await openSheet('who')).getByLabelText('Name'), {
      target: { value: 'Kasia' },
    });
    fireEvent.change((await openSheet('who')).getByLabelText('FTP (W)'), {
      target: { value: '220' },
    });
    const form = (await openSheet('who')).getByTestId('add-player-form');
    fireEvent.submit(form);
    fireEvent.submit(form);
    await (await openSheet('who')).findByRole('button', { name: /Kasia/ });
    expect(db.puts).toHaveLength(1);
    expect((await openSheet('who')).getAllByRole('button', { name: /Kasia/ })).toHaveLength(1);
  });

  it('after a failed save the form can be submitted again', async () => {
    db.failPut = true;
    renderSetup(`/setup/${scalable.id}`);
    fireEvent.click(await (await openSheet('who')).findByRole('button', { name: /^Add$/ }));
    fireEvent.change((await openSheet('who')).getByLabelText('Name'), {
      target: { value: 'Kasia' },
    });
    fireEvent.change((await openSheet('who')).getByLabelText('FTP (W)'), {
      target: { value: '220' },
    });
    fireEvent.click((await openSheet('who')).getByRole('button', { name: 'Add rider' }));
    await (await openSheet('who')).findByText('The rider could not be saved. Try again.');
    db.failPut = false;
    fireEvent.click((await openSheet('who')).getByRole('button', { name: 'Add rider' }));
    await (await openSheet('who')).findByRole('button', { name: /Kasia/ });
    expect(db.puts).toHaveLength(1);
  });

  it('a failed save shows an error and does not add or select the rider', async () => {
    db.failPut = true;
    renderSetup(`/setup/${scalable.id}`);
    fireEvent.click(await (await openSheet('who')).findByRole('button', { name: /^Add$/ }));
    fireEvent.change((await openSheet('who')).getByLabelText('Name'), {
      target: { value: 'Kasia' },
    });
    fireEvent.change((await openSheet('who')).getByLabelText('FTP (W)'), {
      target: { value: '220' },
    });
    fireEvent.click((await openSheet('who')).getByRole('button', { name: 'Add rider' }));
    expect(
      await (await openSheet('who')).findByText('The rider could not be saved. Try again.'),
    ).toBeInTheDocument();
    expect(
      (await openSheet('who')).queryByRole('button', { name: /Kasia/ }),
    ).not.toBeInTheDocument();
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
      fireEvent.click(
        (await openSheet('who')).getByRole('button', { name: new RegExp(`Rider${i} `) }),
      );
    }
    expect((await openSheet('who')).getByRole('button', { name: /Rider10 / })).toBeDisabled();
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
      const mirekChip = await (await openSheet('who')).findByRole('button', { name: /Mirek/ });
      const aniaChip = (await openSheet('who')).getByRole('button', { name: /Ania/ });
      expect(mirekChip).toHaveAttribute('aria-pressed', 'true');
      expect(aniaChip).toHaveAttribute('aria-pressed', 'false');
      expect((await openSheet('who')).getByTestId('solo-note')).toHaveAttribute(
        'data-solo',
        'phone',
      );
      expect(
        (await openSheet('screen')).queryByRole('switch', { name: 'Show riders' }),
      ).not.toBeInTheDocument();
      const who = await openSheet('who');
      fireEvent.click(who.getByRole('button', { name: /Ania/ }));
      expect(who.getByRole('button', { name: /Ania/ })).toHaveAttribute('aria-pressed', 'true');
      expect(who.getByRole('button', { name: /Mirek/ })).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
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
    fireEvent.click(await (await openSheet('who')).findByRole('button', { name: /Mirek/ }));
    fireEvent.click((await openSheet('who')).getByRole('button', { name: /Ania/ }));
    const riders = (await openSheet('screen')).getByRole('switch', { name: 'Show riders' });
    expect(riders).toBeDisabled();
    expect((await openSheet('screen')).getByTestId('layout-hint')).toHaveTextContent(
      'Without watts on the bike',
    );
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

describe('SetupScreen: three buttons, sheets, sticky Ride', () => {
  const knobSettings = (): Settings => ({
    ...DEFAULT_SETTINGS,
    equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: false },
  });

  it('three big buttons with their value now, the bike in one line, then Ride', async () => {
    localStorage.clear();
    renderSetup(`/setup/${scalable.id}`);
    const tiles = within(await screen.findByTestId('setup-tiles')).getAllByRole('button');
    expect(tiles.map((b) => b.dataset.testid)).toEqual([
      'tile-sound',
      'tile-screen',
      'tile-devices',
    ]);
    expect(screen.getByTestId('tile-screen')).toHaveTextContent('Cockpit · World');
    expect(screen.getByTestId('tile-devices')).toHaveTextContent('Nobody picked');
    expect(screen.getByTestId('setup-bike')).toHaveTextContent('Bike:');
    expect(within(screen.getByTestId('start-bar')).getAllByRole('button')).toHaveLength(1);
    // The one switch on the screen itself; every other one is in a sheet.
    expect(screen.getByRole('switch')).toHaveAccessibleName('Tabata finisher');
  });

  it('the bike is not repeated in a sheet: its line opens the bike question', async () => {
    renderSetup(`/setup/${scalable.id}`);
    const sheet = await openSheet('who');
    expect(sheet.queryByTestId('setup-bike-edit')).not.toBeInTheDocument();
    closeSheet();
    fireEvent.click(screen.getByTestId('setup-bike-edit'));
    expect(screen.getByTestId('bike-wizard')).toBeInTheDocument();
  });

  it('a button follows what is changed in its sheet', async () => {
    renderSetup(`/setup/${scalable.id}`);
    fireEvent.click((await openSheet('who')).getByRole('button', { name: /Mirek/ }));
    expect(screen.getByTestId('tile-devices')).toHaveTextContent('Mirek');
    fireEvent.click((await openSheet('screen')).getByRole('radio', { name: 'Column' }));
    expect(screen.getByTestId('tile-screen')).toHaveTextContent('Column');
    fireEvent.click(screen.getByTestId('sheet-done'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Sound holds the music, the coach voice, the beeps and the on-screen cues', async () => {
    renderSetup(`/setup/${scalable.id}`);
    expect((await openSheet('music')).getByTestId('music-sheet')).toBeInTheDocument();
    const signals = await openSheet('signals');
    expect(signals.getByRole('switch', { name: 'Beeps' })).toBeChecked();
    expect(signals.getByRole('switch', { name: 'On-screen cues' })).toBeChecked();
    // The voice is the setting from Settings: stored at once, said on the button.
    const toggle = async () =>
      fireEvent.click((await openSheet('voice')).getByRole('switch', { name: 'Coach voice' }));
    await toggle(); // on by default
    await vi.waitFor(() => expect(saved.at(-1)?.coachVoice).toMatchObject({ on: false }));
    expect(screen.getByTestId('tile-sound')).not.toHaveTextContent('coach voice');
    await toggle();
    await vi.waitFor(() => expect(saved.at(-1)?.coachVoice).toMatchObject({ on: true }));
    expect(screen.getByTestId('tile-sound')).toHaveTextContent('coach voice');
    fireEvent.click((await openSheet('voice')).getByRole('radio', { name: 'Male' }));
    await vi.waitFor(() => expect(saved.at(-1)?.coachVoice).toMatchObject({ voice: 'male' }));
  });

  it('the block axis is a setting: by the screen until picked, then stored at once', async () => {
    renderSetup(`/setup/${scalable.id}`);
    const sheet = await openSheet('screen');
    expect(sheet.getByRole('radio', { name: 'Whole ride' })).toBeChecked();
    fireEvent.click(sheet.getByRole('radio', { name: 'Follows the ride' }));
    await vi.waitFor(() => expect(saved.at(-1)?.axisMode).toBe('follow'));
    expect(sheet.getByRole('radio', { name: 'Follows the ride' })).toBeChecked();
  });

  it('a phone with one rider in the app has nobody to pick', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: q.includes('pointer: coarse'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    try {
      db.settings = knobSettings();
      db.players = [{ ...mirek, isMe: true }];
      renderSetup(`/setup/${scalable.id}`);
      fireEvent.click(await screen.findByTestId('tile-devices'));
      expect(screen.getByTestId('sheet-devices')).toBeInTheDocument();
      expect(screen.queryByTestId('part-who')).not.toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });

  it('Ride stays disabled without a YouTube link and the bar says where to fix it', async () => {
    db.settings = {
      ...DEFAULT_SETTINGS,
      lastSession: { background: 'youtube', hud: 'immersive', playerIds: [], music: false },
    };
    renderSetup(`/setup/${scalable.id}`);
    const bar = await screen.findByTestId('start-bar');
    expect(within(bar).getByRole('button', { name: 'Ride' })).toBeDisabled();
    fireEvent.click(within(bar).getByRole('button', { name: 'Fix it' }));
    expect(screen.getByRole('dialog', { name: 'Screen' })).toBeInTheDocument();
    expect((await openSheet('screen')).getByLabelText('YouTube link')).toBeInTheDocument();
  });

  it('an Experience starts with music on, said on its button', async () => {
    renderSetup('/setup/class-neon-grid-45?exp=neon-grid-45');
    const bar = await screen.findByTestId('start-bar');
    expect(screen.getByTestId('tile-sound')).toHaveTextContent('YouTube');
    fireEvent.click(within(bar).getByRole('button', { name: 'Ride' }));
    await screen.findByTestId('where');
    expect(useSessionStore.getState().runtime!.config.music).toBe(true);
  });

  it('an Experience is lean: its own title, songs instead of blocks, no Class: prefix', async () => {
    renderSetup('/setup/class-neon-grid-45?exp=neon-grid-45');
    expect(await screen.findByRole('heading', { level: 1, name: 'Neon Grid 45' })).toBeVisible();
    expect(screen.getByTestId('setup-experience')).toHaveTextContent('Experience');
    expect(screen.getByTestId('setup-songs')).toHaveTextContent('11');
    expect(screen.queryByTestId('setup-blocks')).not.toBeInTheDocument();
  });

  it('Experience screen sheet: a layout list, no riders switch', async () => {
    renderSetup('/setup/class-neon-grid-45?exp=neon-grid-45');
    expect(
      (await openSheet('screen')).getByRole('combobox', { name: 'Screen layout' }),
    ).toHaveValue('cockpit');
    expect((await openSheet('screen')).getAllByRole('option')).toHaveLength(
      5, // Classic, Cockpit, Column, Focus and the bottom bar (H1)
    );
    expect(
      (await openSheet('screen')).getByRole('switch', { name: 'Lite (weaker device)' }),
    ).not.toBeChecked();
    expect(
      (await openSheet('screen')).queryByRole('switch', { name: 'Show riders' }),
    ).not.toBeInTheDocument();
    expect(
      (await openSheet('screen')).queryByRole('radiogroup', { name: 'Screen layout' }),
    ).not.toBeInTheDocument();
  });

  it('the "?" of a row reveals its explanation in place, and Escape closes it', async () => {
    renderSetup('/setup/class-neon-grid-45?exp=neon-grid-45');
    const help = await (
      await openSheet('screen')
    ).findByRole('button', { name: 'Help: Screen layout' });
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
    fireEvent.click((await openSheet('who')).getByRole('button', { name: /Mirek/ }));
    const layout = (await openSheet('screen')).getByRole('combobox', { name: 'Screen layout' });
    fireEvent.change(layout, { target: { value: 'column' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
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
    expect(
      (await openSheet('screen')).getByRole('combobox', { name: 'Screen layout' }),
    ).toHaveValue('cockpit');
    expect(
      (await openSheet('screen')).getByRole('switch', { name: 'Lite (weaker device)' }),
    ).not.toBeChecked();
    expect(
      (await openSheet('music')).getByRole('switch', { name: 'Music in this ride' }),
    ).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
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
    const chip = await (await openSheet('who')).findByRole('button', { name: /Mirek/ });
    expect(chip).toHaveTextContent('Mirek');
    expect(chip).not.toHaveTextContent('270');
    expect(chip).not.toHaveTextContent(/\bW\b/);

    fireEvent.click((await openSheet('who')).getByRole('button', { name: /^Add$/ }));
    expect((await openSheet('who')).queryByLabelText('FTP (W)')).not.toBeInTheDocument();
    fireEvent.change((await openSheet('who')).getByLabelText('Name'), {
      target: { value: 'Kasia' },
    });
    fireEvent.click((await openSheet('who')).getByRole('button', { name: 'Add rider' }));
    expect(await (await openSheet('who')).findByRole('button', { name: /Kasia/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // 200 W is a placeholder and marked so: it must not set targets on another bike.
    expect(db.puts[0]).toMatchObject({ name: 'Kasia', ftp: 200, ftpGuess: true });
  });

  it('a bike with a power meter keeps the watts and the FTP field', async () => {
    renderSetup(`/setup/${scalable.id}`);
    expect(
      await (await openSheet('who')).findByRole('button', { name: /Mirek/ }),
    ).toHaveTextContent('270 W');
    fireEvent.click((await openSheet('who')).getByRole('button', { name: /^Add$/ }));
    expect((await openSheet('who')).getByLabelText('FTP (W)')).toBeInTheDocument();
  });
});
