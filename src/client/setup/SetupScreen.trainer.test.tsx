import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeTrainer } from '../../domain/ble/fake-trainer';
import { DEFAULT_SETTINGS, type Settings } from '../../domain/settings';

const db: { settings: Settings } = { settings: DEFAULT_SETTINGS };

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      workouts: { list: () => Promise.resolve([]) },
      activeSession: { clear: () => Promise.resolve() },
      settings: { get: () => Promise.resolve(db.settings), put: () => Promise.resolve() },
      players: { list: () => Promise.resolve([]), put: () => Promise.resolve() },
      planProgress: { get: () => Promise.resolve(undefined) },
    }),
}));

vi.setConfig({ testTimeout: 20_000 });

import { builtinWorkouts } from '../data/builtin';
import { resetSettingsForTests } from '../data/useSettings';
import { createDeviceStore, type DeviceStore } from '../devices/device-store';
import { FakeBluetooth } from '../devices/fake-bluetooth';
import { DeviceStoreContext } from '../devices/useDevices';
import { setLang } from '../i18n';
import { SetupScreen } from './SetupScreen';

const supported = (): DeviceStore =>
  createDeviceStore({
    support: { supported: true, bluetooth: new FakeBluetooth({ trainer: new FakeTrainer() }) },
    wakeLock: { acquire: () => Promise.resolve(), release: () => Promise.resolve() },
  });

async function renderSetup(store: DeviceStore): Promise<void> {
  render(
    <DeviceStoreContext.Provider value={store}>
      <MemoryRouter initialEntries={[`/setup/${builtinWorkouts[0]!.id}`]}>
        <Routes>
          <Route path="/setup/:workoutId" element={<SetupScreen />} />
          <Route path="/train" element={<div data-testid="train" />} />
        </Routes>
      </MemoryRouter>
    </DeviceStoreContext.Provider>,
  );
  await screen.findByTestId('start');
}

const ride = (resistanceMode: 'smart' | 'knob' | 'knobPower', showsWatts: boolean): void => {
  db.settings = {
    ...DEFAULT_SETTINGS,
    bikeSetupDone: true,
    resistanceMode,
    equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts },
  };
};

beforeEach(() => {
  setLang('en');
  resetSettingsForTests();
  ride('smart', true);
});

describe('a smart trainer that is not connected', () => {
  it('is named above Start, and Start still rides', async () => {
    await renderSetup(supported());
    expect(screen.getByTestId('start-notice')).toHaveTextContent('Trainer not connected');
    expect(screen.getByTestId('start')).toBeEnabled();
    fireEvent.click(screen.getByTestId('start'));
    expect(await screen.findByTestId('train')).toBeInTheDocument();
  });

  it('"Connect" connects it and the notice goes away', async () => {
    const store = supported();
    await renderSetup(store);
    const connect = within(screen.getByTestId('start-notice')).getByRole('button', {
      name: 'Connect',
    });
    fireEvent.click(connect);
    await vi.waitFor(() => expect(store.getState().trainer.status).toBe('connected'));
    expect(screen.queryByTestId('start-notice')).toBeNull();
    act(() => store.disconnect('trainer'));
    expect(screen.getByTestId('start-notice')).toBeInTheDocument();
  });

  it('retries a lost trainer without the device chooser', async () => {
    const store = supported();
    const lost = {
      ...store.getState(),
      trainer: { status: 'disconnected' as const, reason: 'lost' as const },
    };
    const reconnect = vi.fn(() => Promise.resolve());
    const connect = vi.fn(() => Promise.resolve('connected' as const));
    await renderSetup({ ...store, getState: () => lost, reconnect, connect });
    fireEvent.click(within(screen.getByTestId('start-notice')).getByRole('button'));
    expect(reconnect).toHaveBeenCalledWith('trainer');
    expect(connect).not.toHaveBeenCalled();
  });

  it('offers nothing to press while it is connecting', async () => {
    const store = supported();
    const busy = { ...store.getState(), trainer: { status: 'reconnecting' as const } };
    await renderSetup({ ...store, getState: () => busy });
    expect(within(screen.getByTestId('start-notice')).queryByRole('button')).toBeNull();
  });

  it('is not mentioned in a browser without Bluetooth', async () => {
    await renderSetup(createDeviceStore({ support: { supported: false, reason: 'firefox' } }));
    expect(screen.queryByTestId('start-notice')).toBeNull();
  });

  it.each([
    ['knob', false],
    ['knobPower', true],
  ] as const)('is not mentioned on a %s bike', async (mode, watts) => {
    ride(mode, watts);
    await renderSetup(supported());
    expect(screen.queryByTestId('start-notice')).toBeNull();
  });
});
