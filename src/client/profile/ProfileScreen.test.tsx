import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Player } from '../../domain/player';
import { DEFAULT_PLAN_SETTINGS, type PlanProgress } from '../../domain/plan';
import type { SessionLog } from '../../domain/session-log';
import type { Settings } from '../../domain/settings';

const db = vi.hoisted(() => ({
  settings: undefined as Settings | undefined,
  players: [] as Player[],
  logs: [] as SessionLog[],
  progress: [] as PlanProgress[],
  recordings: [] as string[],
  failRemove: false,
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
      sessionLogs: {
        list: () => Promise.resolve(db.logs),
        remove: (id: string) => {
          if (db.failRemove) return Promise.reject(new Error('disk'));
          db.logs = db.logs.filter((l) => l.id !== id);
          return Promise.resolve();
        },
      },
      rides: {
        get: () => Promise.resolve(undefined),
        remove: (id: string) => {
          db.recordings = db.recordings.filter((r) => r !== id);
          return Promise.resolve();
        },
      },
      planProgress: {
        list: () => Promise.resolve(db.progress),
        get: (id: string) => Promise.resolve(db.progress.find((p) => p.id === id)),
        put: (p: PlanProgress) => {
          db.progress = db.progress.map((x) => (x.id === p.id ? p : x));
          return Promise.resolve();
        },
      },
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
  db.progress = [];
  db.recordings = [];
  db.failRemove = false;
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

  it('a placeholder FTP is not shown as theirs, and saving the weight does not make it real', async () => {
    db.players = [{ id: 'b', name: 'Marek', ftp: 200, isMe: true, ftpGuess: true }];
    renderScreen();
    const form = await screen.findByTestId('my-data');
    expect(within(form).getByLabelText('FTP (W)')).toHaveValue('');
    fireEvent.change(within(form).getByLabelText(/Weight \(kg\)/), { target: { value: '80' } });
    expect(screen.queryByTestId('profile-wkg')).not.toBeInTheDocument();
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(db.players[0]).toMatchObject({ weightKg: 80, ftpGuess: true }));

    // Given by the rider, even the same number is theirs.
    fireEvent.change(within(form).getByLabelText('FTP (W)'), { target: { value: '200' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(db.players[0]).not.toHaveProperty('ftpGuess'));
    expect(db.players[0]?.ftp).toBe(200);
  });

  it('the people list shows no watts for a placeholder FTP', async () => {
    db.players = [
      { id: 'b', name: 'Marek', ftp: 200, isMe: true, ftpGuess: true },
      { id: 'c', name: 'Ola', ftp: 200, ftpGuess: true },
    ];
    renderScreen();
    const people = await screen.findByTestId('profile-people');
    await waitFor(() => expect(within(people).getAllByText('no FTP')).toHaveLength(2));
    expect(people).not.toHaveTextContent('200');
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

  const w = builtinWorkouts[0]!;
  const twoRides = (): void => {
    db.logs = [
      log('a', '2026-11-03T18:00:00.000Z', 2700, w.id),
      log('b', '2026-11-10T18:00:00.000Z', 1200, 'gone'),
    ];
    db.recordings = ['a', 'b'];
  };
  const openRide = async (name: RegExp) => {
    const card = await screen.findByTestId('profile-history');
    fireEvent.click(await within(card).findByRole('button', { name }));
    return screen.findByRole('dialog');
  };

  it('opens a ride and deletes it only after the confirmation, with its plan entry', async () => {
    twoRides();
    db.progress = [
      {
        id: 'plan',
        planId: 'plan',
        startedAt: '2026-11-01T00:00:00.000Z',
        settings: DEFAULT_PLAN_SETTINGS,
        entries: [
          {
            week: 1,
            slot: 'progres',
            workoutId: w.id,
            status: 'done',
            at: '2026-11-03T18:00:00.200Z',
            logId: 'a',
          },
        ],
      },
    ];
    renderScreen();
    const details = await openRide(new RegExp(w.name));
    expect(details).toHaveTextContent('45 min · Completed');
    expect(await within(details).findByText('counts toward your plan')).toBeInTheDocument();
    fireEvent.click(within(details).getByRole('button', { name: 'Delete ride' }));

    // The safe choice has the focus, and it leads back without deleting.
    const keep = screen.getByRole('button', { name: 'Keep the ride' });
    expect(keep).toHaveFocus();
    expect(screen.getByRole('dialog')).toHaveTextContent('will be open again');
    fireEvent.click(keep);
    expect(db.logs).toHaveLength(2);

    fireEvent.click(await screen.findByRole('button', { name: 'Delete ride' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete ride' }));
    expect(await screen.findByText('Ride deleted.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(db.logs.map((l) => l.id)).toEqual(['b']);
    expect(db.recordings).toEqual(['b']);
    expect(db.progress[0]?.entries).toEqual([]);
    expect(within(screen.getByTestId('profile-history')).getAllByRole('listitem')).toHaveLength(1);
  });

  it('does not say the plan session opens again when another ride covers it', async () => {
    db.logs = [
      log('a', '2026-11-03T18:00:00.000Z', 2700, w.id),
      log('b', '2026-11-05T18:00:00.000Z', 2700, w.id),
    ];
    const at = '2026-11-05T18:00:00.200Z';
    db.progress = [
      {
        id: 'plan',
        planId: 'plan',
        startedAt: '2026-11-01T00:00:00.000Z',
        settings: DEFAULT_PLAN_SETTINGS,
        entries: [{ week: 1, slot: 'progres', workoutId: w.id, status: 'done', at, logId: 'b' }],
      },
    ];
    renderScreen();
    const card = await screen.findByTestId('profile-history');
    // The newest ride is listed first.
    fireEvent.click((await within(card).findAllByRole('button', { name: new RegExp(w.name) }))[0]!);
    const details = await screen.findByRole('dialog');
    expect(await within(details).findByText('counts toward your plan')).toBeInTheDocument();
    fireEvent.click(within(details).getByRole('button', { name: 'Delete ride' }));
    expect(screen.getByRole('dialog')).not.toHaveTextContent('will be open again');
    fireEvent.click(screen.getByRole('button', { name: 'Delete ride' }));
    expect(await screen.findByText('Ride deleted.')).toBeInTheDocument();
    expect(db.progress[0]?.entries).toMatchObject([{ status: 'done', logId: 'a' }]);
  });

  it('keeps the ride listed and says so when deleting fails', async () => {
    twoRides();
    db.failRemove = true;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    renderScreen();
    const details = await openRide(/Deleted workout/);
    const button = within(details).getByRole('button', { name: 'Delete ride' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('button', { name: 'Delete ride' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete the whole ride');
    expect(db.logs).toHaveLength(2);
  });

  it('shows ten rides first and all of them on request', async () => {
    db.logs = Array.from({ length: 12 }, (_, i) =>
      log(`r${i}`, `2026-11-${String(i + 1).padStart(2, '0')}T18:00:00.000Z`, 1200, w.id),
    );
    renderScreen();
    const card = await screen.findByTestId('profile-history');
    const more = await within(card).findByRole('button', { name: 'Show all rides (12)' });
    expect(within(card).getAllByRole('listitem')).toHaveLength(10);
    fireEvent.click(more);
    expect(within(card).getAllByRole('listitem')).toHaveLength(12);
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
