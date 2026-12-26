import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionLog } from '../../domain/session-log';
import { METERED_SETTINGS } from '../test-settings';

const db = {
  logs: new Map<string, SessionLog>(),
  failLogs: false,
  /** When set, history writes wait for it. */
  slow: undefined as Promise<void> | undefined,
};

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      workouts: { list: () => Promise.resolve([]) },
      settings: { get: () => Promise.resolve(METERED_SETTINGS), put: () => Promise.resolve() },
      players: { list: () => Promise.resolve([]) },
      sessionLogs: {
        get: (id: string) => Promise.resolve(db.logs.get(id)),
        put: async (l: SessionLog) => {
          const fail = db.failLogs;
          await db.slow;
          if (fail) throw new Error('QuotaExceededError');
          db.logs.set(l.id, l);
        },
      },
      activeSession: { get: () => Promise.resolve(undefined), clear: () => Promise.resolve() },
      rides: { put: () => Promise.resolve() },
      planProgress: { get: () => Promise.resolve(undefined), put: () => Promise.resolve() },
    }),
}));

vi.setConfig({ testTimeout: 20_000 });

import { builtinWorkouts } from '../data/builtin';
import { resetSettingsForTests } from '../data/useSettings';
import { useLastResult, type LastResult } from '../training/last-result';
import { SummaryScreen } from './SummaryScreen';
import { clearUnsavedRides, unsavedRides } from './unsaved-rides';

const result = (over: Partial<LastResult> = {}): LastResult => ({
  workout: builtinWorkouts[0]!,
  riddenSec: 1800,
  completed: true,
  config: { background: 'basic', hud: 'solo', playerIds: [], music: false },
  players: [],
  startedAt: '2026-12-20T10:00:00.000Z',
  logId: 'r1',
  ...over,
});
const show = (r: LastResult) => {
  useLastResult.setState({ result: r });
  return render(
    <MemoryRouter>
      <SummaryScreen />
    </MemoryRouter>,
  );
};
const answer = (name: RegExp) => screen.findByRole('button', { name });
const card = () => screen.getByTestId('summary-felt');

beforeEach(() => {
  db.logs.clear();
  db.failLogs = false;
  db.slow = undefined;
  clearUnsavedRides();
  resetSettingsForTests();
});

describe('"How hard was it?" after a ride', () => {
  it('is optional: the ride is saved without an answer', async () => {
    show(result());
    expect(await screen.findByRole('group', { name: 'How hard was it?' })).toBeInTheDocument();
    expect(card()).toHaveTextContent('you can skip this');
    await waitFor(() => expect(db.logs.size).toBe(1));
    expect(db.logs.get('r1')).not.toHaveProperty('feltEffort');
  });

  it('stores the answer with the ride, changes it and takes it back', async () => {
    show(result());
    fireEvent.click(await answer(/Hard/));
    await waitFor(() => expect(db.logs.get('r1')?.feltEffort).toBe(4));
    expect(await answer(/Hard/)).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(card()).toHaveTextContent('saved'));
    const before = db.logs.get('r1')!;

    fireEvent.click(await answer(/Very easy/));
    await waitFor(() => expect(db.logs.get('r1')).toEqual({ ...before, feltEffort: 1 }));
    fireEvent.click(await answer(/Very easy/));
    await waitFor(() => expect(db.logs.get('r1')).not.toHaveProperty('feltEffort'));
    expect(card()).toHaveTextContent('you can skip this');
  });

  it('an answer given while the ride is still being saved is not lost, and the last wins', async () => {
    let go = (): void => undefined;
    db.slow = new Promise((resolve) => (go = resolve));
    show(result());
    fireEvent.click(await answer(/Very easy/));
    fireEvent.click(await answer(/All out/));
    await act(async () => go());
    await waitFor(() => expect(db.logs.get('r1')?.feltEffort).toBe(5));
  });

  it('after a reload shows the stored answer and changes only that', async () => {
    const { config, startedAt } = result();
    const log: SessionLog = {
      id: 'r1',
      workoutId: builtinWorkouts[0]!.id,
      startedAt,
      endedAt: '2026-12-20T10:30:00.000Z',
      riddenSec: 1800,
      completed: true,
      playerIds: [],
      config,
      feltEffort: 2,
    };
    db.logs.set('r1', log);
    show(result({ restored: true }));
    await waitFor(async () =>
      expect(await answer(/2 ?Easy/)).toHaveAttribute('aria-pressed', 'true'),
    );
    fireEvent.click(await answer(/Just right/));
    await waitFor(() => expect(db.logs.get('r1')).toEqual({ ...log, feltEffort: 3 }));
  });

  it('is kept with a ride that could not be saved, and saved with it later', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    db.failLogs = true;
    show(result());
    expect(await screen.findByTestId('summary-unsaved')).toBeInTheDocument();
    fireEvent.click(await answer(/Hard/));
    expect(await screen.findByText(/Your answer could not be saved/)).toBeInTheDocument();
    expect(unsavedRides()[0]?.log.feltEffort).toBe(4);

    db.failLogs = false;
    fireEvent.click(await answer(/Hard/)); // the same answer again is another try
    await waitFor(() => expect(db.logs.get('r1')?.feltEffort).toBe(4));
    await waitFor(() => expect(screen.queryByTestId('summary-unsaved')).toBeNull());
    expect(unsavedRides()).toEqual([]);
  });
});
