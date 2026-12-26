import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flattenWorkout } from '../../domain/segments';
import { getWorkout } from '../data/builtin';
import { resetSettingsForTests } from '../data/useSettings';
import { readCinemaPick, saveCinemaPick } from '../world/cinema';
import type { FrameInput } from '../world/world';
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
      settings: { get: () => Promise.resolve(undefined), put: () => Promise.resolve() },
    }),
}));
const canvas = vi.hoisted(() => ({ input: undefined as unknown, props: {} as unknown }));
vi.mock('../world/WorldCanvas', () => ({
  WorldCanvas: (props: { getFrameInput(): unknown }) => {
    canvas.input = props.getFrameInput;
    canvas.props = props;
    return <canvas data-testid="world-canvas" />;
  },
}));

let clock = 0;
async function ride(experienceId: string, workoutId: string): Promise<void> {
  const workout = getWorkout(workoutId)!;
  useSessionStore.getState().load({
    workout,
    segments: flattenWorkout(workout),
    config: { background: 'world', hud: 'cockpit', playerIds: [], music: false },
    players: [],
    options: { experienceId, coach: true, world: 'scenes' },
  } as unknown as Parameters<ReturnType<typeof useSessionStore.getState>['load']>[0]);
  render(
    <MemoryRouter initialEntries={['/train']}>
      <Routes>
        <Route path="/train" element={<TrainingScreen />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByTestId('training-screen');
}
/** Starts the ride and brings it to a ride second. */
function rideTo(sec: number): void {
  act(() => useSessionStore.getState().start());
  for (let t = 1; t <= 3 + sec; t++) {
    clock = t * 1000;
    act(() => void useSessionStore.getState().tick());
  }
}
const frameInput = (): FrameInput => (canvas.input as () => FrameInput)();

beforeEach(() => {
  clock = 0;
  localStorage.clear();
  resetSettingsForTests();
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  setSessionClock(() => clock);
  configureSessionSideEffects({
    wakeLock: { acquire: async () => undefined, release: async () => undefined },
    save: async () => undefined,
    clear: async () => undefined,
  });
});
afterEach(() => {
  useSessionStore.getState().stop();
  configureSessionSideEffects(null);
  resetSessionClock();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('director script in a ride', () => {
  it('Desert 30 is directed and its coach texts are said', async () => {
    await ride('pustynia-30', 'class-pustynia-30');
    expect(frameInput().director?.scenes).toHaveLength(7);
    // the same plan every frame
    expect(frameInput().director).toBe(frameInput().director);
    rideTo(6);
    expect(screen.getByTestId('coach-overlay')).toHaveTextContent('Easy now, find the rhythm');
  });

  it('Neon Grid 30 is directed too', async () => {
    await ride('neon-grid-30', 'class-neon-grid-30');
    expect(frameInput().director?.scenes).toHaveLength(7);
    rideTo(6);
    expect(screen.getByTestId('coach-overlay')).toHaveTextContent('The light sleeps. Start easy');
  });

  it.each([
    ['pustynia-52', 12, 'Day is breaking, start easy'],
    ['neon-grid-45', 11, 'Dark and quiet. Start easy'],
    ['neon-grid-45-light', 11, 'You glide high, no hurry'],
  ])('%s is directed too', async (id, scenes, text) => {
    await ride(id, `class-${id}`);
    expect(frameInput().director?.scenes).toHaveLength(scenes);
    rideTo(6);
    expect(screen.getByTestId('coach-overlay')).toHaveTextContent(text);
  });

  it('a ride without a script is as before', async () => {
    await ride('no-such-experience', 'class-neon-grid-45');
    expect(frameInput()).not.toHaveProperty('director');
  });
});

describe('Cinematic picture in a ride', () => {
  const props = () => canvas.props as { cinema?: string; quality: string; onCinemaLost(): void };

  it('Desert on a device that was measured as fast enough; a slow ride ends it for good', async () => {
    saveCinemaPick({ cinema: true, gpu: 'A' });
    await ride('pustynia-30', 'class-pustynia-30');
    expect(props()).toMatchObject({ cinema: 'auto', quality: 'high' });
    act(() => props().onCinemaLost());
    expect(props().cinema).toBeUndefined();
    expect(screen.getByText('Lowered quality for smoothness')).toBeInTheDocument();
    expect(readCinemaPick()).toEqual({ cinema: false, gpu: 'A' });
  });

  it('Neon Grid is measured and drawn the same way', async () => {
    saveCinemaPick({ cinema: true, gpu: 'A' });
    await ride('neon-grid-45', 'class-neon-grid-45');
    expect(props()).toMatchObject({ cinema: 'auto', world: 'scenes' });
  });

  it('a device not measured yet rides as before', async () => {
    await ride('pustynia-30', 'class-pustynia-30');
    expect(props().cinema).toBeUndefined();
    cleanup();
    await ride('neon-grid-30', 'class-neon-grid-30');
    expect(props().cinema).toBeUndefined();
  });
});
