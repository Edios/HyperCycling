import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Player } from '../../domain/player';
import type { SessionLog } from '../../domain/session-log';
import type { Settings } from '../../domain/settings';

const db = vi.hoisted(() => ({
  settings: undefined as Settings | undefined,
  players: [] as Player[],
  logs: [] as SessionLog[],
}));

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      workouts: { list: () => Promise.resolve([]) },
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
      sessionLogs: { list: () => Promise.resolve(db.logs) },
    }),
}));

vi.setConfig({ testTimeout: 20_000 });

import { builtinWorkouts } from '../data/builtin';
import { resetSettingsForTests } from '../data/useSettings';
import { setLang } from '../i18n';
import { ProfileScreen } from './ProfileScreen';

function renderScreen() {
  return render(
    <MemoryRouter>
      <ProfileScreen />
    </MemoryRouter>,
  );
}

function log(id: string, endedAt: string, riddenSec: number, workoutId: string): SessionLog {
  return {
    id,
    workoutId,
    startedAt: endedAt,
    endedAt,
    riddenSec,
    completed: true,
    playerIds: [],
    config: { background: 'basic', hud: 'solo', playerIds: [], music: false },
  };
}

beforeEach(() => {
  db.settings = undefined;
  db.players = [];
  db.logs = [];
  resetSettingsForTests();
  setLang('en');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Profile: my data', () => {
  it('points to Players when nobody is marked as me', async () => {
    db.players = [{ id: 'a', name: 'Ola', ftp: 200 }];
    renderScreen();
    const card = await screen.findByTestId('profile-no-me');
    expect(within(card).getByRole('link', { name: 'Players' })).toHaveAttribute('href', '/players');
  });

  it('edits FTP, weight and max heart rate of the me player and shows W/kg', async () => {
    db.players = [
      { id: 'a', name: 'Ola', ftp: 200 },
      { id: 'b', name: 'Marek', ftp: 250, isMe: true },
    ];
    renderScreen();
    expect(await screen.findByRole('heading', { level: 1, name: 'Marek' })).toBeInTheDocument();
    const form = await screen.findByTestId('my-data');
    expect(within(form).getByLabelText('FTP (W)')).toHaveValue('250');
    expect(screen.queryByTestId('profile-wkg')).not.toBeInTheDocument();

    fireEvent.change(within(form).getByLabelText('FTP (W)'), { target: { value: '260' } });
    fireEvent.change(within(form).getByLabelText(/Weight \(kg\)/), { target: { value: '80' } });
    fireEvent.change(within(form).getByLabelText(/Max heart rate/), { target: { value: '185' } });
    expect(screen.getByTestId('profile-wkg')).toHaveTextContent('3.3 W/kg');
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(db.players.find((p) => p.id === 'b')).toEqual({
        id: 'b',
        name: 'Marek',
        ftp: 260,
        isMe: true,
        weightKg: 80,
        hrMax: 185,
      }),
    );
    expect(db.players.find((p) => p.id === 'a')).toEqual({ id: 'a', name: 'Ola', ftp: 200 });
    expect(await within(form).findByText('Saved.')).toBeInTheDocument();
  });

  it('rejects values out of range and saves nothing', async () => {
    db.players = [{ id: 'b', name: 'Marek', ftp: 250, isMe: true }];
    renderScreen();
    const form = await screen.findByTestId('my-data');
    fireEvent.change(within(form).getByLabelText('FTP (W)'), { target: { value: '20' } });
    fireEvent.change(within(form).getByLabelText(/Weight \(kg\)/), { target: { value: '5' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    expect(await within(form).findAllByText(/Check the values/)).toHaveLength(2);
    expect(db.players[0]?.ftp).toBe(250);
    expect(db.players[0]?.weightKg).toBeUndefined();
  });

  it('clearing an optional field removes it', async () => {
    db.players = [{ id: 'b', name: 'Marek', ftp: 250, isMe: true, hrMax: 180, weightKg: 75 }];
    renderScreen();
    const form = await screen.findByTestId('my-data');
    fireEvent.change(within(form).getByLabelText(/Max heart rate/), { target: { value: '' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(db.players[0]).not.toHaveProperty('hrMax'));
    expect(db.players[0]?.weightKg).toBe(75);
  });
});

describe('Profile: FTP test guide', () => {
  async function openGuide() {
    renderScreen();
    const guide = await screen.findByTestId('ftp-guide');
    fireEvent.click(within(guide).getByRole('button', { name: /FTP test guide/ }));
    return guide;
  }

  it('is collapsed until opened', async () => {
    db.players = [{ id: 'b', name: 'Marek', ftp: 250, isMe: true }];
    renderScreen();
    const guide = await screen.findByTestId('ftp-guide');
    const toggle = within(guide).getByRole('button', { name: /FTP test guide/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('explains each test with its formula and links the ramp test to its workout', async () => {
    db.players = [{ id: 'b', name: 'Marek', ftp: 250, isMe: true }];
    const guide = await openGuide();
    const radios = within(guide).getAllByRole('radio');
    expect(radios[0]).toHaveAccessibleName('20-minute test');
    expect(radios[0]).toBeChecked();
    expect(within(guide).getByText('FTP = 95% of the 20-minute average power')).toBeVisible();
    expect(within(guide).getByTestId('ftp-test-start')).toHaveAttribute(
      'href',
      '/setup/ftp-test-20',
    );
    fireEvent.click(within(guide).getByRole('radio', { name: 'Ramp test' }));
    expect(within(guide).getByText('FTP = 75% of best 1-minute power')).toBeVisible();
    expect(within(guide).getByTestId('ftp-test-start')).toHaveAttribute('href', '/setup/ramp-test');
  });

  it('computes the FTP and saves it to the me player, updating the form', async () => {
    db.players = [{ id: 'b', name: 'Marek', ftp: 250, isMe: true }];
    const guide = await openGuide();
    fireEvent.click(within(guide).getByRole('radio', { name: 'Ramp test' }));
    fireEvent.change(within(guide).getByLabelText('Best 1-minute power (W)'), {
      target: { value: '320' },
    });
    expect(within(guide).getByTestId('ftp-result')).toHaveTextContent('Your FTP: 240 W');
    fireEvent.click(within(guide).getByRole('button', { name: 'Save as my FTP' }));
    await waitFor(() => expect(db.players[0]?.ftp).toBe(240));
    expect(within(screen.getByTestId('my-data')).getByLabelText('FTP (W)')).toHaveValue('240');
  });

  it('averages the two 8-minute efforts', async () => {
    const guide = await openGuide();
    fireEvent.click(within(guide).getByRole('radio', { name: '2 × 8-minute test' }));
    fireEvent.change(within(guide).getByLabelText('Effort 1 average power (W)'), {
      target: { value: '270' },
    });
    fireEvent.change(within(guide).getByLabelText('Effort 2 average power (W)'), {
      target: { value: '260' },
    });
    expect(within(guide).getByTestId('ftp-result')).toHaveTextContent('Your FTP: 239 W');
  });

  it('cannot save without a me player', async () => {
    const guide = await openGuide();
    await screen.findByTestId('profile-no-me');
    fireEvent.click(within(guide).getByRole('radio', { name: 'Ramp test' }));
    fireEvent.change(within(guide).getByLabelText('Best 1-minute power (W)'), {
      target: { value: '320' },
    });
    expect(within(guide).getByRole('button', { name: 'Save as my FTP' })).toBeDisabled();
  });
});

describe('Profile: devices, history, month and people', () => {
  it('opens Settings, Devices from the bike and devices card', async () => {
    renderScreen();
    expect(await screen.findByTestId('profile-devices')).toHaveAttribute(
      'href',
      '/settings?section=devices',
    );
  });

  it('lists rides newest first and sums this month', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0));
    const w = builtinWorkouts[0];
    if (!w) throw new Error('no workouts');
    db.logs = [
      log('old', new Date(2026, 9, 30, 18).toISOString(), 1800, w.id),
      log('a', new Date(2026, 10, 3, 18).toISOString(), 2700, w.id),
      log('b', new Date(2026, 10, 10, 18).toISOString(), 3600 + 720, 'gone'),
    ];
    renderScreen();
    const month = await screen.findByTestId('profile-month');
    await waitFor(() => expect(month).toHaveTextContent('2 rides · 1 h 57 min'));
    expect(month).toHaveTextContent(/November/);
    const rows = within(screen.getByTestId('profile-history')).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Deleted workout'),
      expect.stringContaining(w.name),
      expect.stringContaining(w.name),
    ]);
    expect(rows[0]).toHaveTextContent('72 min');
  });

  it('says so when there are no rides yet', async () => {
    renderScreen();
    expect(
      await within(await screen.findByTestId('profile-history')).findByText(/No rides yet/),
    ).toBeInTheDocument();
  });

  it('lists the people for group rides with their FTP, me first', async () => {
    db.players = [
      { id: 'a', name: 'Ola', ftp: 200 },
      { id: 'b', name: 'Marek', ftp: 250, isMe: true },
    ];
    renderScreen();
    const people = await screen.findByTestId('profile-people');
    await waitFor(() => expect(within(people).getAllByRole('listitem')).toHaveLength(2));
    const rows = within(people).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Marek (me)FTP 250 W');
    expect(rows[1]).toHaveTextContent('OlaFTP 200 W');
    expect(within(people).getByRole('link', { name: /Manage players/ })).toHaveAttribute(
      'href',
      '/players',
    );
  });
});
