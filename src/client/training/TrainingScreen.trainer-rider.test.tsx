import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeTrainer } from '../../domain/ble/fake-trainer';
import type { Player } from '../../domain/player';
import { flattenWorkout } from '../../domain/segments';
import type { Workout } from '../../domain/workout';
import { createDeviceStore } from '../devices/device-store';
import { FakeBluetooth } from '../devices/fake-bluetooth';
import { DeviceStoreContext } from '../devices/useDevices';
import { resetSettingsForTests } from '../data/useSettings';
import { METERED_SETTINGS } from '../test-settings';
import {
  configureSessionSideEffects,
  resetSessionClock,
  setSessionClock,
  useSessionStore,
} from './session-store';
import { TrainingScreen } from './TrainingScreen';

let stored: Player[] = [];
let failPut = false;

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      settings: { get: () => Promise.resolve(METERED_SETTINGS), put: () => Promise.resolve() },
      players: {
        list: () => Promise.resolve([...stored]),
        put: (p: Player) => {
          if (failPut) return Promise.reject(new Error('disk'));
          stored.push(p);
          return Promise.resolve();
        },
      },
    }),
}));

vi.setConfig({ testTimeout: 20_000 });

const workout = {
  id: 'w1',
  name: 'Test ride',
  blocks: [{ kind: 'steady', id: 'a', durationSec: 900, intensity: { effort: 5 }, rpm: 85 }],
} as unknown as Workout;

let bluetooth: FakeBluetooth;
let sending: boolean;

/** Seconds of real life: the trainer sends (unless silent), timers run, the engine ticks. */
async function sec(n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    await act(async () => {
      if (sending) bluetooth.pump(Date.now());
      await vi.advanceTimersByTimeAsync(1000);
      useSessionStore.getState().tick();
    });
  }
}

const status = () => useSessionStore.getState().state.status;
const space = () => act(() => void fireEvent.keyDown(window, { code: 'Space', key: ' ' }));
const pick = (name: string) => screen.queryByRole('button', { name });
const erg = () => screen.queryByTestId('erg-controls');

async function ride(players: Player[] = []): Promise<void> {
  bluetooth = new FakeBluetooth({ trainer: new FakeTrainer({ noiseW: 0 }) });
  sending = true;
  const store = createDeviceStore({
    support: { supported: true, bluetooth },
    wakeLock: { acquire: async () => {}, release: async () => {} },
    now: () => Date.now(),
    backoffMs: [500, 500],
  });
  await store.connect('trainer');
  useSessionStore.getState().load({
    workout,
    segments: flattenWorkout(workout),
    config: { background: 'basic', hud: 'solo', playerIds: players.map((p) => p.id), music: false },
    players,
  });
  render(
    <DeviceStoreContext.Provider value={store}>
      <MemoryRouter initialEntries={['/train']}>
        <Routes>
          <Route path="/train" element={<TrainingScreen />} />
          <Route path="*" element={null} />
        </Routes>
      </MemoryRouter>
    </DeviceStoreContext.Provider>,
  );
  await sec(1);
  space();
  await sec(5);
  expect(status()).toBe('running');
}

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  resetSettingsForTests();
  stored = [];
  failPut = false;
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  setSessionClock(() => Date.now());
  configureSessionSideEffects({
    wakeLock: { acquire: async () => undefined, release: async () => undefined },
    save: async () => undefined,
    clear: async () => undefined,
  });
});

afterEach(() => {
  act(() => useSessionStore.getState().stop());
  configureSessionSideEffects(null);
  resetSessionClock();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ania: Player = { id: 'a', name: 'Ania', ftp: 190 };
const tomek: Player = { id: 't', name: 'Tomek', ftp: 300 };

describe('TrainingScreen: a trainer and nobody picked', () => {
  it('says why there is no ERG; picking the rider turns it on without stopping the ride', async () => {
    stored = [ania, tomek];
    await ride();
    expect(erg()).toBeNull();
    expect(bluetooth.trainer.targetPowerW).toBeNull();
    expect(screen.getByText(/Nobody is picked/)).toBeInTheDocument();
    const before = useSessionStore.getState().state.workoutElapsedSec;

    fireEvent.click(pick('Ania')!);
    await sec(15);
    expect(screen.queryByText(/Nobody is picked/)).toBeNull();
    expect(erg()).toBeInTheDocument();
    expect(bluetooth.trainer.targetPowerW).toBe(Math.round(190 * 0.78));
    const { runtime, state } = useSessionStore.getState();
    expect(state.status).toBe('running');
    expect(state.workoutElapsedSec).toBeGreaterThan(before);
    expect(runtime?.players).toEqual([ania]);
    expect(runtime?.config.playerIds).toEqual(['a']);
  });

  it('without any riders it offers an FTP to start with and stores it as "me"', async () => {
    await ride();
    expect(screen.getByText(/Without your FTP/)).toBeInTheDocument();
    fireEvent.click(pick('150 W')!);
    await sec(15);
    expect(stored).toMatchObject([{ ftp: 150, isMe: true }]);
    expect(erg()).toBeInTheDocument();
    expect(bluetooth.trainer.targetPowerW).toBe(Math.round(150 * 0.78));
  });

  it('rides with the chosen FTP even when it cannot be stored', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    failPut = true;
    await ride();
    fireEvent.click(pick('100 W')!);
    await sec(3);
    expect(erg()).toBeInTheDocument();
  });

  it('leaves the ride after a while and is back on a pause', async () => {
    stored = [ania];
    await ride();
    await sec(31);
    expect(pick('Ania')).toBeNull();
    space();
    await sec(1);
    expect(status()).toBe('paused');
    expect(pick('Ania')).toBeInTheDocument();
  });

  it('says nothing when a rider is picked', async () => {
    await ride([tomek]);
    expect(screen.queryByText(/there is no FTP|Without your FTP/)).toBeNull();
    expect(erg()).toBeInTheDocument();
  });
});
