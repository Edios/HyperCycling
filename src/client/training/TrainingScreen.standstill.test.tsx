import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeTrainer } from '../../domain/ble/fake-trainer';
import { flattenWorkout } from '../../domain/segments';
import type { Workout } from '../../domain/workout';
import { resetSettingsForTests } from '../data/useSettings';
import { createDeviceStore } from '../devices/device-store';
import { FakeBluetooth } from '../devices/fake-bluetooth';
import { DeviceStoreContext } from '../devices/useDevices';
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

const steady = { kind: 'steady', id: 'a', durationSec: 900, intensity: { effort: 5 }, rpm: 85 };
const sprint = { kind: 'steady', id: 's', durationSec: 25, intensity: { effort: 10 } };
const RIDER = { id: 'p1', name: 'Rider', ftp: 200 };

let bluetooth: FakeBluetooth;
let rpm: number;
/** The cadence sensor fails: 0 rpm in every packet, with the watts still there. */
let dropout: boolean;

class DropoutTrainer extends FakeTrainer {
  override tick(nowMs: number): Uint8Array[] {
    const packets = super.tick(nowMs);
    if (dropout) for (const p of packets) p.set([0, 0], 4); // flags, speed, then cadence
    return packets;
  }
}

async function sec(n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    await act(async () => {
      bluetooth.pump(Date.now());
      await vi.advanceTimersByTimeAsync(1000);
      useSessionStore.getState().tick();
    });
  }
}

const status = () => useSessionStore.getState().state.status;
const space = () => act(() => void fireEvent.keyDown(window, { code: 'Space', key: ' ' }));
const card = () => screen.queryByTestId('standstill-pause');

async function open({
  blocks = [steady] as unknown[],
  players = [RIDER],
  trainer = true,
} = {}): Promise<void> {
  bluetooth = new FakeBluetooth({
    trainer: new DropoutTrainer({ noiseW: 0, powerTimeConstantMs: 300, cadenceRpm: () => rpm }),
  });
  const store = createDeviceStore({
    support: { supported: true, bluetooth },
    wakeLock: { acquire: async () => {}, release: async () => {} },
    now: () => Date.now(),
  });
  if (trainer) await store.connect('trainer');
  const workout = { id: 'w1', name: 'Test ride', blocks } as unknown as Workout;
  useSessionStore.getState().load({
    workout,
    segments: flattenWorkout(workout),
    config: { background: 'basic', hud: 'solo', playerIds: ['p1'], music: false },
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
}

async function ride(options?: Parameters<typeof open>[0]): Promise<void> {
  await open(options);
  space();
  await sec(5);
  expect(status()).toBe('running');
}

beforeEach(() => {
  rpm = 85;
  dropout = false;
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

describe('TrainingScreen: the rider stops pedalling', () => {
  it('pauses after about 10 s with a card and goes on when they pedal again', async () => {
    await ride();
    rpm = 0;
    await sec(8);
    expect(status()).toBe('running');
    await sec(4);
    expect(status()).toBe('paused');
    expect(card()).toHaveTextContent('Paused: you stopped pedalling');
    await sec(30);
    expect(status()).toBe('paused');
    rpm = 60;
    await sec(2);
    expect(status()).toBe('running');
    expect(card()).toBeNull();
    // It works again the next time.
    rpm = 0;
    await sec(15);
    expect(status()).toBe('paused');
  });

  it('a short stop or slow pedalling does not pause', async () => {
    await ride();
    rpm = 0;
    await sec(7);
    rpm = 20;
    await sec(20);
    expect(status()).toBe('running');
  });

  it("the rider's own pause is not ended by pedalling", async () => {
    await ride();
    space();
    await sec(5);
    expect(status()).toBe('paused');
    expect(card()).toBeNull();
  });

  it('Resume at a standstill keeps riding until they pedal and stop again', async () => {
    await ride();
    rpm = 0;
    await sec(15);
    expect(status()).toBe('paused');
    fireEvent.click(screen.getByTestId('standstill-pause').querySelector('button')!);
    await sec(30);
    expect(status()).toBe('running');
    rpm = 80;
    await sec(3);
    rpm = 0;
    await sec(15);
    expect(status()).toBe('paused');
  });

  it.each([
    ['Stop', [0x02, 0x01]],
    ['the safety key', [0x03]],
  ])('%s on the trainer during the pause: only a tap resumes', async (_name, status_) => {
    await ride();
    rpm = 0;
    await sec(15);
    expect(card()).toBeInTheDocument();
    await act(async () => {
      bluetooth.devices.trainer.gatt.emit(0x2ada, Uint8Array.from(status_));
    });
    expect(card()).toBeNull();
    const before = bluetooth.writes.length;
    rpm = 80;
    await sec(15);
    expect(status()).toBe('paused');
    // No Start and no target: the load stays off.
    const codes = () => bluetooth.writes.slice(before).map((w) => w.bytes[0]);
    expect(codes().filter((c) => c === 0x05 || c === 0x07)).toEqual([]);
    space();
    await sec(4);
    expect(status()).toBe('running');
    expect(codes()).toContain(0x05);
  });

  it('a cadence dropout with power still coming does not pause; a real stop then does', async () => {
    await ride();
    dropout = true;
    await sec(30);
    expect(status()).toBe('running');
    rpm = 0;
    await sec(17);
    expect(status()).toBe('paused');
  });

  it('does not start again behind the exit question', async () => {
    await ride();
    rpm = 0;
    await sec(15);
    act(() => void fireEvent.keyDown(window, { code: 'Escape', key: 'Escape' }));
    rpm = 80;
    await sec(5);
    expect(status()).toBe('paused');
    fireEvent.click(screen.getByRole('button', { name: 'Back to workout' }));
    await sec(1);
    expect(status()).toBe('running');
  });

  it('not in the countdown', async () => {
    await open();
    rpm = 0;
    act(() => useSessionStore.getState().start(15));
    await sec(13);
    expect(status()).toBe('countdown');
    await sec(4);
    expect(status()).toBe('running');
  });

  it('not during a sprint; the 10 s count from its end', async () => {
    await ride({ blocks: [sprint, steady] });
    rpm = 0;
    await sec(24);
    expect(status()).toBe('running');
    await sec(12);
    expect(status()).toBe('paused');
  });

  it('not when the trainer never reported a turn of the cranks', async () => {
    rpm = 0;
    await ride();
    await sec(30);
    expect(status()).toBe('running');
  });

  it('not without a cadence source', async () => {
    await ride({ trainer: false });
    rpm = 0;
    await sec(30);
    expect(status()).toBe('running');
  });

  it('not in a group: the others are still riding', async () => {
    await ride({ players: [RIDER, { ...RIDER, id: 'p2', name: 'Other' }] });
    rpm = 0;
    await sec(30);
    expect(status()).toBe('running');
  });
});
