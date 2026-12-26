import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeTrainer } from '../../domain/ble/fake-trainer';
import type { Player } from '../../domain/player';
import { DEFAULT_SETTINGS, type Settings } from '../../domain/settings';

const db: { settings: Settings; players: Player[] } = { settings: DEFAULT_SETTINGS, players: [] };

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      workouts: { list: () => Promise.resolve([]) },
      activeSession: { clear: () => Promise.resolve() },
      settings: { get: () => Promise.resolve(db.settings), put: () => Promise.resolve() },
      players: { list: () => Promise.resolve(db.players), put: () => Promise.resolve() },
      planProgress: { get: () => Promise.resolve(undefined) },
    }),
}));

vi.setConfig({ testTimeout: 20_000 });

import { builtinWorkouts } from '../data/builtin';
import { getSettingsSnapshot, resetSettingsForTests } from '../data/useSettings';
import { createDeviceStore, type DeviceStore } from '../devices/device-store';
import { FakeBluetooth } from '../devices/fake-bluetooth';
import { DeviceStoreContext } from '../devices/useDevices';
import { setLang } from '../i18n';
import { requestRideNow, resetRideAgainForTests } from '../training/ride-again';
import { useSessionStore } from '../training/session-store';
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
          <Route path="/settings" element={<div data-testid="settings" />} />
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
  resetRideAgainForTests();
  db.players = [];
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

describe('"Ride" that stops on the setup says why', () => {
  const noBluetooth = (): DeviceStore =>
    createDeviceStore({ support: { supported: false, reason: 'firefox' } });
  const ania: Player = { id: 'p1', name: 'Ania', ftp: 190 };
  const pressRide = async (store: DeviceStore): Promise<HTMLElement> => {
    requestRideNow(builtinWorkouts[0]!.id);
    await renderSetup(store);
    await screen.findByRole('button', { name: 'Start anyway' });
    return screen.getAllByTestId('start-notice')[0]!;
  };

  it('a smart trainer in a browser without Bluetooth: the way to what works instead', async () => {
    db.players = [ania];
    const notice = await pressRide(noBluetooth());
    expect(screen.queryByTestId('train')).toBeNull();
    expect(notice).toHaveTextContent('This browser has no Bluetooth');
    expect(screen.getByTestId('start')).toBeEnabled();
    fireEvent.click(within(notice).getByRole('button', { name: 'What to do' }));
    expect(await screen.findByTestId('settings')).toBeInTheDocument();
  });

  it('a bike with watts and nobody picked: goes to the riders, and picking one is enough', async () => {
    ride('knobPower', true);
    db.players = [ania, { id: 'p2', name: 'Ola', ftp: 170 }];
    const notice = await pressRide(supported());
    expect(notice).toHaveTextContent('Nobody is picked');
    fireEvent.click(within(notice).getByRole('button', { name: 'Pick a rider' }));
    const chip = screen.getByRole('button', { name: /Ania/ });
    expect(chip).toHaveFocus();
    fireEvent.click(chip);
    expect(screen.queryByTestId('start-notice')).toBeNull();
  });

  it('a bike with watts and no riders at all: opens the form for the first one', async () => {
    ride('knobPower', true);
    const notice = await pressRide(supported());
    fireEvent.click(within(notice).getByRole('button', { name: 'Pick a rider' }));
    expect(screen.getByTestId('add-player-form')).toBeInTheDocument();
  });

  it('a bike that was never set: opens the bike question', async () => {
    ride('knob', false);
    db.settings = { ...db.settings, bikeSetupDone: false };
    const notice = await pressRide(supported());
    expect(notice).toHaveTextContent('bike');
    fireEvent.click(within(notice).getByRole('button', { name: 'Change bike' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('a trainer that is not connected: "Start anyway" rides, after saying what is missing', async () => {
    db.players = [ania];
    const notice = await pressRide(supported());
    expect(screen.queryByTestId('train')).toBeNull();
    expect(notice).toHaveTextContent('will not set the resistance until you connect it');
    expect(within(notice).getByRole('button', { name: 'Connect' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start anyway' }));
    expect(await screen.findByTestId('train')).toBeInTheDocument();
  });

  it('says everything that is missing, not only the first thing', async () => {
    await pressRide(supported());
    const texts = screen.getAllByTestId('start-notice').map((n) => n.textContent);
    expect(texts).toHaveLength(2);
    expect(texts[0]).toContain('Trainer not connected');
    expect(texts[1]).toContain('Nobody is picked');
  });

  it('"Start anyway" also without Bluetooth, and plain "Start" once nothing is missing', async () => {
    db.players = [ania];
    const store = supported();
    await pressRide(store);
    await act(async () => void (await store.connect('trainer')));
    expect(screen.queryByTestId('start-notice')).toBeNull();
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
    cleanup();
    await pressRide(noBluetooth());
    fireEvent.click(screen.getByRole('button', { name: 'Start anyway' }));
    expect(await screen.findByTestId('train')).toBeInTheDocument();
  });

  it('a video background without a link: rides on the plain one, and keeps the choice', async () => {
    ride('knob', false);
    db.settings = {
      ...db.settings,
      lastSession: { background: 'youtube', hud: 'solo', playerIds: [], music: false },
    };
    const notice = await pressRide(supported());
    expect(notice).toHaveTextContent('plain background');
    fireEvent.click(screen.getByRole('button', { name: 'Start anyway' }));
    expect(await screen.findByTestId('train')).toBeInTheDocument();
    expect(useSessionStore.getState().runtime?.config.background).toBe('basic');
    expect(getSettingsSnapshot().rideMemory?.knob?.background).toBe('youtube');
  });
});
