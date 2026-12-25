import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ActiveSession } from '../../domain/session-log';
import { flattenWorkout } from '../../domain/segments';
import type { Workout } from '../../domain/workout';
import { setLang } from '../i18n';
import {
  configureSessionSideEffects,
  resetSessionClock,
  setSessionClock,
  useSessionStore,
} from '../training/session-store';
import { CrashScreen } from './CrashScreen';

const workout = {
  id: 'w1',
  name: 'Test ride',
  blocks: [{ kind: 'steady', id: 'a', durationSec: 600, intensity: { effort: 3 } }],
} as unknown as Workout;

let saved: ActiveSession[] = [];
let now = 0;
const page = { reload: vi.fn(), toStart: vi.fn() };

function Breaks() {
  const [broken, setBroken] = useState(false);
  if (broken) throw new Error('chunk failed');
  return <button onClick={() => setBroken(true)}>break</button>;
}

function crash(): void {
  const router = createMemoryRouter([
    { path: '/', element: <Breaks />, errorElement: <CrashScreen page={page} /> },
  ]);
  render(<RouterProvider router={router} />);
  fireEvent.click(screen.getByText('break'));
}

beforeEach(() => {
  now = 0;
  saved = [];
  page.reload.mockClear();
  page.toStart.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  setSessionClock(() => now);
  configureSessionSideEffects({
    wakeLock: { acquire: async () => undefined, release: async () => undefined },
    save: async (a) => {
      saved.push(a);
    },
    clear: async () => undefined,
  });
});

afterEach(() => {
  act(() => setLang('en'));
  useSessionStore.getState().stop();
  configureSessionSideEffects(null);
  resetSessionClock();
  vi.restoreAllMocks();
});

it('shows a friendly screen in both languages, with refresh and Start', async () => {
  crash();
  expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();
  expect(screen.queryByText(/developer/i)).toBeNull();
  act(() => setLang('pl'));
  expect(screen.getByRole('heading', { name: 'Coś poszło nie tak' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Odśwież' }));
  await waitFor(() => expect(page.reload).toHaveBeenCalledOnce());
  expect(page.toStart).not.toHaveBeenCalled();
});

it('Go to Start leaves the broken address before the reload', async () => {
  crash();
  fireEvent.click(screen.getByRole('button', { name: 'Go to Start' }));
  await waitFor(() => expect(page.reload).toHaveBeenCalledOnce());
  expect(page.toStart).toHaveBeenCalledOnce();
});

it('pauses and stores the ride in progress before the reload', async () => {
  const s = useSessionStore.getState();
  s.load({
    workout,
    segments: flattenWorkout(workout),
    config: { background: 'basic', hud: 'solo', playerIds: [], music: false },
    players: [],
  });
  s.start();
  now = 3000;
  s.tick();
  now = 45_000;
  crash();
  expect(screen.getByText(/Your ride is paused and saved/)).toBeInTheDocument();
  page.reload.mockImplementation(() => {
    expect(saved.at(-1)?.snapshot).toMatchObject({ status: 'paused', workoutElapsedSec: 42 });
  });
  fireEvent.click(screen.getByRole('button', { name: 'Refresh and resume the ride' }));
  await waitFor(() => expect(page.reload).toHaveBeenCalledOnce());
  expect(useSessionStore.getState().state.status).toBe('paused');
});
