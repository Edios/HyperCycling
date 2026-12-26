import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FakeTrainer } from '../../domain/ble/fake-trainer';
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

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      settings: { get: () => Promise.resolve(METERED_SETTINGS), put: () => Promise.resolve() },
      players: { list: () => Promise.resolve([]) },
    }),
}));

vi.setConfig({ testTimeout: 20_000 });

/** The 20-minute test with its rest and measured block cut to a minute. */
const workout = {
  id: 'ftp-test-20',
  name: 'Test',
  blocks: [
    { kind: 'steady', id: 'ft2x-rest', durationSec: 60, intensity: { effort: 2 } },
    { kind: 'steady', id: 'ft2x-main', durationSec: 60, intensity: { ftpPct: 102 } },
    { kind: 'steady', id: 'ft2x-cd', durationSec: 60, intensity: { ftpPct: 50 } },
  ],
} as unknown as Workout;

let bluetooth: FakeBluetooth;

const note = () => screen.queryByText(/no ERG and no power target/);

async function sec(n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    await act(async () => {
      bluetooth.pump(Date.now());
      await vi.advanceTimersByTimeAsync(1000);
      useSessionStore.getState().tick();
    });
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  resetSettingsForTests();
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

const erg = () => screen.getByTestId('erg-controls');

async function ride(): Promise<void> {
  bluetooth = new FakeBluetooth({ trainer: new FakeTrainer({ noiseW: 0 }) });
  const store = createDeviceStore({
    support: { supported: true, bluetooth },
    wakeLock: { acquire: async () => {}, release: async () => {} },
    now: () => Date.now(),
    backoffMs: [500],
  });
  await store.connect('trainer');
  useSessionStore.getState().load({
    workout,
    segments: flattenWorkout(workout),
    config: { background: 'basic', hud: 'solo', playerIds: ['p1'], music: false },
    players: [{ id: 'p1', name: 'Rider', ftp: 200 }],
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
  act(() => void fireEvent.keyDown(window, { code: 'Space', key: ' ' }));
  await sec(10);
}

it('rides the FTP test block without a target, says so, and lets the rider set the load', async () => {
  await ride();
  expect(erg()).toHaveAttribute('data-status', 'erg');

  act(() => useSessionStore.getState().next());
  await sec(3);
  const before = bluetooth.writes.length;
  expect(useSessionStore.getState().state.segmentIndex).toBe(1);
  expect(erg()).toHaveAttribute('data-status', 'free');
  expect(screen.getByTestId('erg-toggle')).toHaveTextContent('Free resistance');
  expect(screen.getByTestId('erg-toggle')).toBeDisabled();
  expect(screen.getByText(/no ERG and no power target/)).toBeInTheDocument();
  expect(screen.queryByText(/204 W/)).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'More resistance' }));
  await sec(20);
  expect(screen.getByTestId('erg-bias')).toHaveTextContent('32%');
  expect(bluetooth.writes.slice(before).map((w) => w.bytes[0])).toEqual([0x04]);
  // The note leaves by itself; the chip keeps saying it.
  expect(screen.queryByText(/no ERG and no power target/)).toBeNull();

  act(() => useSessionStore.getState().next());
  await sec(6);
  expect(erg()).toHaveAttribute('data-status', 'erg');
});

it('tells about it before the block and is out of the way when the block starts', async () => {
  await ride();
  await sec(20);
  expect(note()).toBeNull();
  await sec(20);
  expect(useSessionStore.getState().state.segmentIndex).toBe(0);
  expect(note()).toBeInTheDocument();
  await sec(14);
  expect(erg()).toHaveAttribute('data-status', 'free');
  expect(note()).toBeNull();
});
