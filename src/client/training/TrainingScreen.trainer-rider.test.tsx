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
import { useLastResult } from './last-result';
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

async function ride(players: Player[] = [], start = true): Promise<void> {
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
  if (!start) return;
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

describe('TrainingScreen: whose FTP the trainer follows', () => {
  const me: Player = { id: 'me', name: 'Tester', ftp: 250, isMe: true };
  const watts = (ftp: number) => Math.round(ftp * 0.78);
  const targets = () =>
    bluetooth.writes.filter((w) => w.bytes[0] === 0x05).map((w) => w.bytes[1]! + w.bytes[2]! * 256);
  const riders = () => useSessionStore.getState().runtime?.players.map((p) => p.id);

  it('solo: the rider picked for the ride, never "me", also in the ride record', async () => {
    stored = [me, ania];
    await ride([ania]);
    await sec(15);
    expect(bluetooth.trainer.targetPowerW).toBe(watts(190));
    expect(Math.max(...targets())).toBe(watts(190));
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    fireEvent.click(await vi.waitFor(() => screen.getByRole('button', { name: /see summary/i })));
    const result = useLastResult.getState().result;
    expect(result?.ride?.ftp).toBe(190);
    expect(Math.max(...result!.ride!.samples.targetW.map((w) => w ?? 0))).toBe(watts(190));
  });

  it('nobody picked: "me"', async () => {
    stored = [ania, me];
    await ride();
    await sec(15);
    expect(bluetooth.trainer.targetPowerW).toBe(watts(250));
  });

  it('uses an FTP saved since the ride was loaded ("Ride again" after a test)', async () => {
    stored = [{ ...ania, ftp: 210 }];
    await ride([ania]);
    await sec(15);
    expect(bluetooth.trainer.targetPowerW).toBe(watts(210));
  });

  it('group: the first rider, named before the start, and another one with a tap', async () => {
    stored = [me, ania, tomek];
    await ride([ania, me, tomek], false);
    expect(screen.getByText(/trainer is set for Ania \(FTP 190 W\)/)).toBeInTheDocument();
    fireEvent.click(pick('Tomek')!);
    expect(riders()).toEqual(['t', 'a', 'me']);
    space();
    await sec(20);
    expect(bluetooth.trainer.targetPowerW).toBe(watts(300));
  });

  it('group: a change in the ride ramps, drops the nudge and keeps control', async () => {
    const strong = { ...tomek, ftp: 350 };
    stored = [me, ania, strong];
    await ride([ania, strong]);
    await sec(15);
    fireEvent.click(screen.getByRole('button', { name: 'Harder by 5%' }));
    await sec(5);
    expect(bluetooth.trainer.targetPowerW).toBeGreaterThan(watts(190));
    const before = bluetooth.writes.length;
    fireEvent.click(pick('Tomek')!);
    await sec(20);
    const since = bluetooth.writes.slice(before);
    expect(since.every((w) => w.bytes[0] === 0x05)).toBe(true);
    expect(since.length).toBeGreaterThan(1);
    expect(bluetooth.trainer.targetPowerW).toBe(watts(350));
    expect(status()).toBe('running');
  });
});
