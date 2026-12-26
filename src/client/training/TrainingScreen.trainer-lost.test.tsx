import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
const without = () => screen.queryByRole('button', { name: 'Ride without the trainer' });
const reconnect = () => screen.queryByRole('button', { name: 'Reconnect' });
const erg = () => screen.queryByTestId('erg-controls');

async function ride(): Promise<void> {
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
  space();
  await sec(5);
  expect(status()).toBe('running');
  expect(erg()).toBeInTheDocument();
}

/** The trainer is switched off: the app gives up reconnecting and the ride pauses by itself. */
async function die(): Promise<void> {
  bluetooth.dropLink('trainer', { stayAway: true });
  await sec(12);
  expect(status()).toBe('paused');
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

describe('TrainingScreen: the trainer dies during a ride', () => {
  it('Resume after the auto-pause keeps riding: it does not pause again', async () => {
    await ride();
    await die();
    space();
    await sec(30);
    expect(status()).toBe('running');
    expect(erg()).toBeNull();
  });

  it('"Ride without the trainer" resumes the ride on effort, with Reconnect while paused', async () => {
    await ride();
    await die();
    expect(reconnect()).toBeInTheDocument();
    fireEvent.click(without()!);
    await sec(1);
    expect(status()).toBe('running');
    expect(screen.getByText(/Riding without the trainer/)).toBeInTheDocument();
    await sec(20);
    expect(status()).toBe('running');
    expect(reconnect()).toBeNull(); // the note does not cover the ride for good
    space();
    await sec(1);
    expect(status()).toBe('paused');

    // Reconnected in the rider's own pause: the trainer is back, the pause stays the rider's.
    bluetooth.restoreLink('trainer');
    fireEvent.click(reconnect()!);
    await sec(4);
    expect(status()).toBe('paused');
    space();
    await sec(4);
    expect(status()).toBe('running');
    expect(erg()).toHaveAttribute('data-status', 'erg');
  });

  it('a connected trainer that stopped sending can be left behind too, and takes over when back', async () => {
    await ride();
    sending = false;
    await sec(13);
    expect(status()).toBe('paused');
    const before = bluetooth.writes.length;
    fireEvent.click(without()!);
    await sec(30);
    expect(status()).toBe('running');
    expect(erg()).toBeNull();
    // The load is released (Stop, Reset) and nothing sets a new one: no Start, watts, resistance.
    const codes = bluetooth.writes.slice(before).map((w) => w.bytes[0]);
    expect(codes).toContain(0x08);
    expect(codes).toContain(0x01);
    expect(codes.filter((c) => [0x04, 0x05, 0x07, 0x11].includes(c!))).toEqual([]);

    sending = true;
    await sec(8);
    expect(bluetooth.writes.slice(before).map((w) => w.bytes[0])).toContain(0x05);
    expect(status()).toBe('running');
    expect(erg()).toBeInTheDocument();

    // The next failure is a new one: it pauses again.
    sending = false;
    await sec(13);
    expect(status()).toBe('paused');
  });

  it('a trainer away longer than the retry window takes over by itself while riding', async () => {
    await ride();
    await die();
    fireEvent.click(without()!);
    await sec(40); // long after the app gave up the first time (two retries of 0.5 s here)
    expect(status()).toBe('running');
    expect(erg()).toBeNull();
    bluetooth.restoreLink('trainer');
    await sec(20);
    expect(status()).toBe('running');
    expect(erg()).toHaveAttribute('data-status', 'erg');
  });

  it('a pause keeps the Reconnect note still: no retries take it away', async () => {
    await ride();
    await die();
    fireEvent.click(without()!);
    await sec(1);
    space();
    await sec(3);
    for (let i = 0; i < 20; i++) {
      expect(reconnect()).toBeInTheDocument();
      await sec(1);
    }
    expect(status()).toBe('paused');
  });

  it('a signal back behind the "End workout?" question does not start the ride', async () => {
    await ride();
    sending = false;
    await sec(13);
    expect(status()).toBe('paused');
    act(() => void fireEvent.keyDown(window, { code: 'Escape', key: 'Escape' }));
    sending = true;
    await sec(5);
    expect(status()).toBe('paused');
    // "Back to workout": the signal is back, so the ride goes on as the note promised.
    fireEvent.click(screen.getByRole('button', { name: 'Back to workout' }));
    await sec(1);
    expect(status()).toBe('running');
    expect(erg()).toBeInTheDocument();
  });

  it('a signal that came and went behind the question still says why the ride is paused', async () => {
    await ride();
    sending = false;
    await sec(13);
    act(() => void fireEvent.keyDown(window, { code: 'Escape', key: 'Escape' }));
    sending = true;
    await sec(2);
    sending = false;
    await sec(5);
    fireEvent.click(screen.getByRole('button', { name: 'Back to workout' }));
    await sec(1);
    expect(status()).toBe('paused');
    expect(without()).toBeInTheDocument();
    sending = true;
    await sec(2);
    expect(status()).toBe('running');
  });

  it('without a choice the ride still goes on by itself when the signal is back', async () => {
    await ride();
    sending = false;
    await sec(13);
    expect(status()).toBe('paused');
    sending = true;
    await sec(2);
    expect(status()).toBe('running');
    expect(erg()).toBeInTheDocument();
    expect(without()).toBeNull();
  });
});
