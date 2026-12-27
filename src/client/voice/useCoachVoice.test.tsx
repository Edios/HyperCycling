import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Player } from '../../domain/player';
import { flattenWorkout } from '../../domain/segments';
import { COACH_VOICE_DEFAULTS, DEFAULT_SETTINGS, type Settings } from '../../domain/settings';
import type { Workout } from '../../domain/workout';
import { resetSettingsForTests } from '../data/useSettings';
import { setLang } from '../i18n';
import {
  configureSessionSideEffects,
  resetSessionClock,
  setSessionClock,
  useSessionStore,
} from '../training/session-store';
import { createSound } from '../training/sound';
import { loadPack } from './files';
import { playVoice, primeVoice, stopVoice } from './player';
import { useCoachVoice } from './useCoachVoice';

let stored: Settings = DEFAULT_SETTINGS;
vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      settings: { get: () => Promise.resolve(stored), put: () => Promise.resolve() },
    }),
}));
vi.mock('./files', async (original) => ({
  ...(await original<typeof import('./files')>()),
  loadPack: vi.fn(async (_pack: string, onLine: (id: string, data: string) => unknown) => {
    const { VOICE_LINES } = await import('../../domain/coach-voice');
    for (const id of VOICE_LINES) await onLine(id, id);
  }),
}));
vi.mock('./player', () => ({
  decodeVoice: (id: string) => Promise.resolve(id),
  playVoice: vi.fn(() => true),
  stopVoice: vi.fn(),
  primeVoice: vi.fn(),
}));

const spoken = () => vi.mocked(playVoice).mock.calls.map(([id]) => id as unknown as string);
const store = () => useSessionStore.getState();
let nowMs = 0;

/** Rides on, four states a second. */
function ride(sec: number): void {
  act(() => {
    for (let i = 0; i < sec * 4; i++) {
      nowMs += 250;
      store().tick();
    }
  });
}

async function open(on: boolean, players = 1, level: 'commands' | 'tips' = 'commands') {
  cleanup(); // a ride opened earlier in the test
  resetSettingsForTests();
  stored = { ...DEFAULT_SETTINGS, coachVoice: { ...COACH_VOICE_DEFAULTS, on, level } };
  const workout = {
    id: 'w',
    name: 'Ride',
    blocks: [
      { kind: 'steady', id: 'a', durationSec: 400, intensity: { effort: 3 } },
      { kind: 'steady', id: 'b', durationSec: 60, intensity: { effort: 5 } },
    ],
  } as unknown as Workout;
  store().load({
    workout,
    segments: flattenWorkout(workout),
    config: { background: 'basic', hud: 'solo', playerIds: [], music: false },
    players: Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: 'R' }) as Player),
  });
  const music = { duck: vi.fn(), songPosition: () => null };
  const runtime = store().runtime!;
  const hook = renderHook(
    ({ active }) =>
      useCoachVoice({ runtime, active, trainerMode: false, musicHeard: false, music }),
    { initialProps: { active: true } },
  );
  await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
  act(() => store().start(0));
  return hook;
}

beforeEach(() => {
  nowMs = 1000;
  setLang('en');
  setSessionClock(() => nowMs);
  configureSessionSideEffects({
    wakeLock: { acquire: async () => {}, release: async () => {} },
    save: async () => {},
    clear: async () => {},
  });
  vi.clearAllMocks();
});
afterEach(() => {
  store().stop();
  configureSessionSideEffects(null);
  resetSessionClock();
});

it('restarting the block cuts the line and announces the change again', async () => {
  await open(true);
  ride(391);
  expect(spoken().at(-1)).toBe('pre-add');
  const said = spoken().length;
  vi.mocked(stopVoice).mockClear();
  act(() => store().prev());
  ride(1);
  expect(stopVoice).toHaveBeenCalled();
  ride(391);
  expect(spoken().slice(said)).toEqual(['pre-add']);
});

it('off: loads and says nothing; not active (muted, live instructor): says nothing', async () => {
  await open(false);
  ride(420);
  expect(loadPack).not.toHaveBeenCalled();
  expect(spoken()).toEqual([]);
  store().stop();
  const hook = await open(true);
  hook.rerender({ active: false });
  ride(420);
  expect(spoken()).toEqual([]);
});

it('a group hears commands, never tips', async () => {
  await open(true, 1, 'tips');
  ride(395);
  expect(spoken().some((id) => id.startsWith('form-'))).toBe(true);
  store().stop();
  vi.mocked(playVoice).mockClear();
  await open(true, 3, 'tips');
  ride(395);
  expect(spoken()).toContain('pre-add');
  expect(spoken().some((id) => id.startsWith('form-'))).toBe(false);
});

it('the tap that resumes a ride unlocks the voice too', () => {
  createSound().unlock();
  expect(primeVoice).toHaveBeenCalled();
});
