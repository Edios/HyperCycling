import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '../../domain/settings';
import type { CinemaPick } from '../world/cinema';

const db: { settings: Settings } = { settings: DEFAULT_SETTINGS };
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
      players: { list: () => Promise.resolve([]) },
    }),
}));

interface Run {
  known: CinemaPick | undefined;
  end(pick: CinemaPick | undefined): void;
  stop: ReturnType<typeof vi.fn>;
}
const bench = vi.hoisted(() => ({ runs: [] as unknown[] }));
const runs = bench.runs as Run[];
vi.mock('../world/cinema-benchmark', () => ({
  pickCinema: (known: CinemaPick | undefined) => {
    let end: Run['end'] = () => undefined;
    const done = new Promise<CinemaPick | undefined>((r) => (end = r));
    const stop = vi.fn();
    bench.runs.push({ known, end, stop });
    return { done, stop };
  },
}));

import { resetSettingsForTests } from '../data/useSettings';
import { useSessionStore } from '../training/session-store';
import { cinemaMode } from '../world/cinema';
import { openSheet } from './open-sheet';
import { SetupScreen } from './SetupScreen';

vi.setConfig({ testTimeout: 20_000 });

async function open(experience: string): Promise<void> {
  render(
    <MemoryRouter initialEntries={[`/setup/class-${experience}?exp=${experience}`]}>
      <Routes>
        <Route path="/setup/:workoutId" element={<SetupScreen />} />
        <Route path="*" element={<div data-testid="riding" />} />
      </Routes>
    </MemoryRouter>,
  );
  await openSheet('screen');
}
const measuring = (n = 1) => vi.waitFor(() => expect(runs).toHaveLength(n), { timeout: 5000 });
const row = () => screen.queryByTestId('setup-experience-quality');

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('hc.flag.pustynia', '1');
  db.settings = { ...DEFAULT_SETTINGS, bikeSetupDone: true };
  runs.length = 0;
  resetSettingsForTests();
  useSessionStore.setState({ runtime: undefined });
});
afterEach(cleanup);

describe('Experience quality on the setup screen', () => {
  it('Auto measures once and says what it found; the next visit knows', async () => {
    await open('pustynia-30');
    expect(row()).toHaveTextContent('checking this device');
    await measuring();
    await act(async () => runs[0]!.end({ cinema: true, gpu: 'A' }));
    expect(row()).toHaveTextContent('Auto: Cinematic on this device');
    expect(cinemaMode(db.settings)).toBe('auto');
    cleanup();
    await open('pustynia-30');
    expect(row()).toHaveTextContent('Auto: Cinematic on this device');
    await measuring(2);
    expect(runs[1]!.known).toEqual({ cinema: true, gpu: 'A' });
  });

  it('stops saying it is checking when the measurement gives no answer', async () => {
    await open('pustynia-30');
    await measuring();
    await act(async () => runs[0]!.end(undefined));
    expect(row()).toHaveTextContent('could not check this device');
    expect(row()).not.toHaveTextContent('checking this device');
    expect(cinemaMode(db.settings)).toBeUndefined();
  });

  it('Start never waits: it stops the measurement and the ride is Light', async () => {
    await open('pustynia-30');
    await measuring();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByTestId('riding');
    expect(runs[0]!.stop).toHaveBeenCalled();
    await act(async () => runs[0]!.end({ cinema: true, gpu: 'A' }));
    expect(cinemaMode(db.settings)).toBeUndefined();
  });

  it('a choice by hand is saved and needs no measurement; Auto again measures anew', async () => {
    await open('pustynia-30');
    await measuring();
    await act(async () => runs[0]!.end({ cinema: false, gpu: 'A' }));
    expect(row()).toHaveTextContent('Auto: Light on this device');
    fireEvent.click((await openSheet('screen')).getByRole('radio', { name: 'Cinematic' }));
    await vi.waitFor(() => expect(db.settings.experienceQuality).toBe('cinema'));
    expect(cinemaMode(db.settings)).toBe('hold');
    expect(row()).not.toHaveTextContent('on this device.');
    fireEvent.click((await openSheet('screen')).getByRole('radio', { name: 'Auto' }));
    await measuring(2);
    expect(runs[1]!.known).toBeUndefined();
  });

  it('Neon Grid has the same choice and the same measurement', async () => {
    await open('neon-grid-30');
    await measuring();
    await act(async () => runs[0]!.end({ cinema: true, gpu: 'A' }));
    expect(row()).toHaveTextContent('Auto: Cinematic on this device');
  });
});
