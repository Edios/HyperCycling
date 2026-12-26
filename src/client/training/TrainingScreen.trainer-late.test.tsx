import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeTrainer } from '../../domain/ble/fake-trainer';
import { flattenWorkout } from '../../domain/segments';
import type { Player } from '../../domain/player';
import type { Workout } from '../../domain/workout';
import { createDeviceStore, type DeviceStore } from '../devices/device-store';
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

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      settings: { get: () => Promise.resolve(METERED_SETTINGS), put: () => Promise.resolve() },
      players: { list: () => Promise.resolve([]) },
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
let store: DeviceStore;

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
const erg = () => screen.queryByTestId('erg-controls');
const connect = () => screen.queryByRole('button', { name: 'Connect' });

function makeStore(supported = true): DeviceStore {
  return createDeviceStore({
    support: supported ? { supported, bluetooth } : { supported, reason: 'firefox' },
    wakeLock: { acquire: async () => {}, release: async () => {} },
    now: () => Date.now(),
    backoffMs: [500, 500],
  });
}

/** "Start anyway": a smart bike, no trainer connected, riding. */
async function ride(players: Player[] = [{ id: 'p1', name: 'Rider', ftp: 200 }]): Promise<void> {
  useSessionStore.getState().load({
    workout,
    segments: flattenWorkout(workout),
    config: { background: 'basic', hud: 'solo', playerIds: players.map((p) => p.id), music: false },
    players,
    options: { bike: 'smart' },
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
  bluetooth = new FakeBluetooth({ trainer: new FakeTrainer({ noiseW: 0 }) });
  sending = true;
  store = makeStore();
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

describe('TrainingScreen: a ride started without the trainer', () => {
  it('"Connect" on the ride connects it: ERG takes over and the ride never stops', async () => {
    await ride();
    expect(screen.getByText(/Trainer not connected/)).toBeInTheDocument();
    expect(erg()).toBeNull();
    fireEvent.click(connect()!);
    await sec(5);
    expect(status()).toBe('running');
    expect(erg()).toHaveAttribute('data-status', 'erg');
    expect(screen.queryByText(/Trainer not connected/)).toBeNull();
  });

  it('the note leaves the ride, is back on a pause, and quick settings connect too', async () => {
    await ride();
    await sec(10);
    expect(connect()).toBeNull();
    space();
    await sec(1);
    expect(connect()).toBeInTheDocument();
    space();
    fireEvent.click(screen.getByRole('button', { name: 'Quick settings' }));
    fireEvent.click(screen.getByTestId('connect-trainer'));
    await sec(5);
    expect(status()).toBe('running');
    expect(erg()).toBeInTheDocument();
    // A ride offers no "Disconnect".
    expect(screen.getByTestId('device-trainer')).toHaveAttribute('data-status', 'connected');
    expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull();
  });

  it('a trainer that connects but does not send yet does not pause the ride', async () => {
    sending = false;
    await ride();
    fireEvent.click(connect()!);
    await sec(11); // longer than the auto-pause takes
    expect(status()).toBe('running');
    expect(erg()).toBeNull();
    // Nothing is sent to it either: no control taken, no target.
    expect(bluetooth.writes).toEqual([]);
    sending = true;
    await sec(4);
    expect(erg()).toBeInTheDocument();
    expect(bluetooth.writes.map((w) => w.bytes[0])).toContain(0x05);
    // From now on it is this ride's trainer: its silence pauses as before.
    sending = false;
    await sec(13);
    expect(status()).toBe('paused');
  });

  it('a trainer disconnected in the auto-pause leaves the ride paused', async () => {
    await ride();
    fireEvent.click(connect()!);
    await sec(5);
    sending = false;
    await sec(13);
    expect(status()).toBe('paused');
    act(() => store.disconnect('trainer'));
    await sec(5);
    expect(status()).toBe('paused');
  });

  it('a trainer lost before the start does not pause the ride; Connect retries it', async () => {
    await store.connect('trainer');
    bluetooth.dropLink('trainer', { stayAway: true });
    await sec(5);
    expect(store.getState().trainer.reason).toBe('lost');
    await ride();
    bluetooth.restoreLink('trainer');
    fireEvent.click(connect()!);
    await sec(15);
    expect(status()).toBe('running');
    expect(erg()).toBeInTheDocument();
  });

  it('says that without an FTP a connected trainer gets no resistance', async () => {
    await ride([]);
    fireEvent.click(connect()!);
    await sec(3);
    expect(screen.getByText(/without your FTP/)).toBeInTheDocument();
  });

  it('a browser without Bluetooth: nothing to press, the quick settings say why', async () => {
    store = makeStore(false);
    await ride();
    expect(connect()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Quick settings' }));
    expect(screen.getByTestId('quick-no-bluetooth')).toHaveTextContent('no Bluetooth');
  });
});
