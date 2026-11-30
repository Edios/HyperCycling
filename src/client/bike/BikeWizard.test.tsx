import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../../domain/settings';
import type { Player } from '../../domain/player';

const db = vi.hoisted(() => ({
  settings: undefined as Settings | undefined,
  players: [] as Player[],
}));

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      settings: {
        get: () => Promise.resolve(db.settings),
        put: (s: Settings) => {
          db.settings = s;
          return Promise.resolve();
        },
      },
      players: {
        list: () => Promise.resolve(db.players),
        put: (p: Player) => {
          db.players = db.players.map((x) => (x.id === p.id ? p : x));
          return Promise.resolve();
        },
      },
    }),
}));

import { DEFAULT_SETTINGS } from '../../domain/settings';
import { loadSettings, resetSettingsForTests } from '../data/useSettings';
import { setLang } from '../i18n';
import { BikeWizard } from './BikeWizard';

beforeEach(() => {
  setLang('en');
  resetSettingsForTests();
  db.players = [{ id: 'me', name: 'Me', ftp: 150, isMe: true }];
});
afterEach(() => {
  db.settings = undefined;
});

describe('BikeWizard', () => {
  it('wizard: smart trainer takes two screens and saves mode, watts and FTP', async () => {
    await loadSettings();
    render(<BikeWizard onClose={() => undefined} />);
    fireEvent.click(screen.getByTestId('bike-kind-smart'));
    fireEvent.click(screen.getByTestId('bike-next'));
    await waitFor(() => expect(screen.getByTestId('bike-ftp')).toHaveValue('150'));
    fireEvent.change(screen.getByTestId('bike-ftp'), { target: { value: '210' } });
    expect(screen.getByText('Step 2 of 2')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('bike-next'));
    await waitFor(() => expect(db.settings?.bikeSetupDone).toBe(true));
    expect(db.settings?.resistanceMode).toBe('smart');
    expect(db.settings?.equipment.showsWatts).toBe(true);
    expect(db.players[0]?.ftp).toBe(210);
  });

  it('wizard: manual knob asks only about cadence, never FTP, and saves no watts', async () => {
    await loadSettings();
    render(<BikeWizard onClose={() => undefined} />);
    fireEvent.click(screen.getByTestId('bike-kind-knob'));
    fireEvent.click(screen.getByTestId('bike-next'));
    expect(screen.getByText('Step 2 of 2')).toBeInTheDocument();
    expect(screen.getByTestId('bike-ride-note')).toHaveTextContent('effort 1–10');
    expect(screen.queryByTestId('bike-ftp')).toBeNull();
    expect(screen.queryByTestId('bike-ftp-unknown')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'No' }));
    fireEvent.click(screen.getByTestId('bike-next'));
    await waitFor(() => expect(db.settings?.bikeSetupDone).toBe(true));
    expect(db.settings?.resistanceMode).toBe('knob');
    expect(db.settings?.equipment.showsWatts).toBe(false);
    expect(db.settings?.equipment.showsCadence).toBe(false);
    expect(db.players[0]?.ftp).toBe(150);
  });

  it('wizard: a smart trainer is never asked about cadence (it reports it)', async () => {
    await loadSettings();
    render(<BikeWizard onClose={() => undefined} />);
    fireEvent.click(screen.getByTestId('bike-kind-smart'));
    fireEvent.click(screen.getByTestId('bike-next'));
    expect(screen.queryByTestId('bike-cadence')).toBeNull();
    fireEvent.click(screen.getByTestId('bike-ftp-unknown'));
    await waitFor(() => expect(db.settings?.equipment.showsCadence).toBe(true));
  });

  it('wizard: knob + power meter still asks for FTP', async () => {
    await loadSettings();
    render(<BikeWizard onClose={() => undefined} />);
    fireEvent.click(screen.getByTestId('bike-kind-knobPower'));
    fireEvent.click(screen.getByTestId('bike-next'));
    expect(await screen.findByTestId('bike-ftp')).toBeInTheDocument();
    expect(screen.getByText('Step 2 of 2')).toBeInTheDocument();
  });

  it('settings saved with the old knob steps still load; the next save drops only that field', async () => {
    db.settings = {
      ...DEFAULT_SETTINGS,
      resistanceMode: 'knob',
      coach: false,
      knobSteps: [2, 4, 6, 8, 10],
    } as Settings;
    await loadSettings();
    render(<BikeWizard onClose={() => undefined} />);
    fireEvent.click(screen.getByTestId('bike-next'));
    fireEvent.click(screen.getByTestId('bike-next'));
    await waitFor(() => expect(db.settings?.bikeSetupDone).toBe(true));
    expect(db.settings).not.toHaveProperty('knobSteps');
    expect(db.settings?.resistanceMode).toBe('knob');
    expect(db.settings?.coach).toBe(false);
  });

  it('wizard: Skip marks it done without changing the bike', async () => {
    await loadSettings();
    render(<BikeWizard onClose={() => undefined} />);
    fireEvent.click(screen.getByTestId('bike-skip'));
    await waitFor(() => expect(db.settings?.bikeSetupDone).toBe(true));
  });
});
