import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanProgress } from '../../domain/plan';
import type { Player } from '../../domain/player';
import { DEFAULT_SETTINGS, type Settings } from '../../domain/settings';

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

import { cleanup } from '@testing-library/react';
import { builtinWorkouts } from '../data/builtin';
import { resetSettingsForTests } from '../data/useSettings';
import { useSessionStore } from '../training/session-store';
import { PHONE_QUERY } from '../training/solo';
import { openSheet } from './open-sheet';
import { SetupScreen } from './SetupScreen';

// No built-in workout pins songs: a copy of one with a song.
const base = builtinWorkouts.find((w) => w.scaling)!;
const withCues = {
  ...base,
  id: 'with-song',
  source: { kind: 'user' as const },
  musicCues: [
    {
      blockId: base.blocks[0]!.id,
      rep: 1,
      track: { provider: 'youtube' as const, id: 'abcdefghijk', title: 'Song', startAtSec: 0 },
    },
  ],
};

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

beforeEach(() => {
  db.settings = {
    ...DEFAULT_SETTINGS,
    equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: true },
    resistanceMode: 'knobPower',
  };
  db.players = [mirek, ania];
  db.workouts = [withCues];
  saved.length = 0;
  resetSettingsForTests();
  useSessionStore.setState({ runtime: undefined });
});

/** Starts a ride and comes back to a freshly loaded app holding what was stored. */
async function rideAndReturn(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
  await screen.findByTestId('where');
  await vi.waitFor(() => expect(saved.at(-1)?.rideMemory).toBeDefined());
  db.settings = saved.at(-1);
  cleanup();
  resetSettingsForTests();
}

const musicRow = () => screen.findByTestId('tile-sound');
const musicOff = async () =>
  fireEvent.click((await openSheet('music')).getByRole('radio', { name: 'Off' }));

describe('the ride memory', () => {
  it('a fresh profile has music on when the workout has music', async () => {
    renderSetup(`/setup/${withCues.id}`);
    expect(await musicRow()).toHaveTextContent('Automatic');
  });

  it('the second ride opens with the same choices', async () => {
    renderSetup(`/setup/${withCues.id}`);
    fireEvent.click(await (await openSheet('who')).findByRole('button', { name: /Ania/ }));
    await musicOff();
    fireEvent.click((await openSheet('signals')).getByRole('switch', { name: 'Beeps' }));
    fireEvent.click((await openSheet('screen')).getByRole('radio', { name: 'Top bar' }));
    await rideAndReturn();

    renderSetup(`/setup/${withCues.id}`);
    expect(await musicRow()).toHaveTextContent('No music');
    expect((await openSheet('signals')).getByRole('switch', { name: 'Beeps' })).not.toBeChecked();
    expect((await openSheet('screen')).getByRole('radio', { name: 'Top bar' })).toBeChecked();
    expect((await openSheet('who')).getByRole('button', { name: /Ania/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('a solo ride keeps the group and puts the rider picked first', async () => {
    db.settings = {
      ...db.settings!,
      rideMemory: {
        knobPower: { background: 'basic', hud: 'solo', playerIds: ['p2', 'p1'], music: true },
      },
    };
    // A phone: one rider.
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === PHONE_QUERY,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    try {
      renderSetup(`/setup/${withCues.id}`);
      // The group of the big screen does not open one here: the first rider only.
      const who = await openSheet('who');
      expect(await who.findByRole('button', { name: /Ania/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(who.getByRole('button', { name: /Mirek/ })).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(who.getByRole('button', { name: /Ania/ }));
      fireEvent.click(who.getByRole('button', { name: /Mirek/ }));
      await rideAndReturn();
      expect(db.settings.rideMemory?.knobPower?.playerIds).toEqual(['p1', 'p2']);

      renderSetup(`/setup/${withCues.id}`);
      expect(
        await (await openSheet('who')).findByRole('button', { name: /Mirek/ }),
      ).toHaveAttribute('aria-pressed', 'true');
      expect((await openSheet('who')).getByRole('button', { name: /Ania/ })).toHaveAttribute(
        'aria-pressed',
        'false',
      );

      // A group ridden on this phone is offered again.
      fireEvent.click((await openSheet('who')).getByRole('button', { name: /Ania/ }));
      await rideAndReturn();
      renderSetup(`/setup/${withCues.id}`);
      const again = await openSheet('who');
      expect(await again.findByRole('button', { name: /Ania/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(again.getByRole('button', { name: /Mirek/ })).toHaveAttribute('aria-pressed', 'true');
    } finally {
      localStorage.removeItem('hc.phoneGroup');
      window.matchMedia = original;
    }
  });

  it('each bike type keeps its own memory', async () => {
    renderSetup(`/setup/${withCues.id}`);
    await musicOff();
    await rideAndReturn();
    db.settings = { ...db.settings!, resistanceMode: 'smart' };

    renderSetup(`/setup/${withCues.id}`);
    expect(await musicRow()).toHaveTextContent('Automatic');
    await rideAndReturn();
    expect(db.settings.rideMemory?.knobPower?.music).toBe(false);
    expect(db.settings.rideMemory?.smart?.music).toBe(true);
  });

  it('a remembered YouTube ride without its link opens on Basic, so Start works', async () => {
    db.settings = {
      ...db.settings!,
      rideMemory: {
        knobPower: { background: 'youtube', hud: 'column', playerIds: ['p1'], music: true },
      },
    };
    renderSetup(`/setup/${withCues.id}`);
    expect(await screen.findByRole('button', { name: 'Ride' })).toBeEnabled();
  });
});

describe('a group that last rode on Basic (H28)', () => {
  const lastRide = (hud: 'players' | 'solo' | 'classic', playerIds: string[]) => {
    const ride = { background: 'basic' as const, hud, playerIds, music: false };
    db.settings = { ...db.settings!, lastSession: ride, rideMemory: { knobPower: ride } };
  };
  const layout = async () => (await screen.findByTestId('tile-screen')).textContent;
  afterEach(() => localStorage.removeItem('hc.flag.tabliczka'));

  it('opens in Cockpit with the new HUD, on the same background', async () => {
    localStorage.setItem('hc.flag.tabliczka', '1');
    lastRide('players', ['p1', 'p2']);
    renderSetup('/setup/with-song');
    expect(await layout()).toContain('Cockpit');
    fireEvent.click(screen.getByRole('button', { name: 'Ride' }));
    await screen.findByTestId('where');
    expect(useSessionStore.getState().runtime?.config).toMatchObject({
      background: 'basic',
      hud: 'cockpit',
    });
  });

  it('keeps Classic when the group chose it with the new HUD', async () => {
    localStorage.setItem('hc.flag.tabliczka', '1');
    lastRide('classic', ['p1', 'p2']);
    renderSetup('/setup/with-song');
    expect(await layout()).toContain('Classic');
  });

  it('changes nothing for one rider, or without the flag', async () => {
    localStorage.setItem('hc.flag.tabliczka', '0');
    lastRide('players', ['p1', 'p2']);
    renderSetup('/setup/with-song');
    expect(await layout()).toContain('Classic');
    cleanup();
    resetSettingsForTests();
    localStorage.setItem('hc.flag.tabliczka', '1');
    lastRide('solo', ['p1']);
    renderSetup('/setup/with-song');
    expect(await layout()).toContain('Classic');
  });
});
