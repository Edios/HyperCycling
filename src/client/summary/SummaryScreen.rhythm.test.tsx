import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flattenWorkout } from '../../domain/segments';
import type { RideRecord } from '../../domain/ride';
import { METERED_SETTINGS } from '../test-settings';

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      workouts: { list: () => Promise.resolve([]) },
      settings: { get: () => Promise.resolve(METERED_SETTINGS), put: () => Promise.resolve() },
      players: { list: () => Promise.resolve([]), put: () => Promise.resolve() },
      planProgress: { get: () => Promise.resolve(undefined), put: () => Promise.resolve() },
      sessionLogs: { get: () => Promise.resolve(undefined), put: () => Promise.resolve() },
      rides: { put: () => Promise.resolve() },
      activeSession: { get: () => Promise.resolve(undefined), clear: () => Promise.resolve() },
    }),
}));

vi.setConfig({ testTimeout: 20_000 });

import { builtinWorkouts } from '../data/builtin';
import { resetSettingsForTests } from '../data/useSettings';
import { useLastResult, type LastResult } from '../training/last-result';
import { buildRideRecord, createRideRecorder } from '../training/ride-recorder';
import { useSessionStore } from '../training/session-store';
import { SummaryScreen } from './SummaryScreen';

const coach = builtinWorkouts.find((w) => w.id === 'cadence-hold-the-beat')!;
const plain = builtinWorkouts.find((w) => w.id === 'ramp-test')!;
const segments = flattenWorkout(coach);

/** A recorded ride of `sec` seconds on the first block's target, `readings` = cadence per second. */
function rideOf(readings: (second: number) => number | null, sec: number): RideRecord {
  let clock = 0;
  const r = createRideRecorder(undefined, () => clock);
  r.run();
  for (let i = 0; i < sec; i++) {
    clock += 1000;
    r.catchUp({
      powerW: 150,
      cadenceRpm: readings(i),
      hrBpm: null,
      targetW: 150,
      segmentIndex: 0,
    });
  }
  return buildRideRecord(r.data(), {
    id: 'log-rhythm',
    workoutId: coach.id,
    startedAt: '2026-03-01T10:00:00.000Z',
    endedAt: '2026-03-01T10:10:00.000Z',
    ftp: 250,
    hrMax: null,
    blocks: [],
  })!;
}

function result(over: Partial<LastResult> = {}): LastResult {
  return {
    workout: coach,
    riddenSec: 60,
    completed: false,
    config: { background: 'basic', hud: 'solo', playerIds: [], music: false },
    players: [],
    startedAt: '2026-03-01T10:00:00.000Z',
    ...over,
  };
}

function renderSummary() {
  return render(
    <MemoryRouter initialEntries={['/summary']}>
      <Routes>
        <Route path="/summary" element={<SummaryScreen />} />
        <Route path="*" element={<div />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetSettingsForTests();
  useLastResult.getState().clear();
  useSessionStore.getState().stop();
});

describe('SummaryScreen rhythm card', () => {
  it('scores a cadence-coach ride: share in the band and the best streak', async () => {
    const target = segments[0]?.rpm ?? 0;
    expect(target).toBeGreaterThan(0);
    // 60 s: the last 10 s are 10 rpm off the beat, the rest right on it.
    const ride = rideOf((i) => (i < 50 ? target : target + 10), 60);
    useLastResult.getState().set(result({ logId: 'log-rhythm', ride }));
    renderSummary();
    expect(await screen.findByTestId('summary-rhythm')).toBeInTheDocument();
    expect(screen.getByTestId('rhythm-pct')).toHaveTextContent('83 %');
    expect(screen.getByTestId('rhythm-best')).toHaveTextContent('0:50');
    expect(screen.getByTestId('rhythm-chart')).toBeInTheDocument();
  });

  it('without a cadence reading it says so and gives no score', async () => {
    const ride = rideOf(() => null, 30);
    useLastResult.getState().set(result({ logId: 'log-rhythm', ride }));
    renderSummary();
    expect(await screen.findByTestId('rhythm-no-sensor')).toHaveTextContent('no rhythm score');
    expect(screen.queryByTestId('rhythm-pct')).not.toBeInTheDocument();
  });

  it('without any ride record it also says so', async () => {
    useLastResult.getState().set(result());
    renderSummary();
    expect(await screen.findByTestId('rhythm-no-sensor')).toBeInTheDocument();
  });

  it('is not shown after an ordinary workout', async () => {
    useLastResult.getState().set(result({ workout: plain }));
    renderSummary();
    expect(await screen.findByTestId('summary-name')).toBeInTheDocument();
    expect(screen.queryByTestId('summary-rhythm')).not.toBeInTheDocument();
  });
});
