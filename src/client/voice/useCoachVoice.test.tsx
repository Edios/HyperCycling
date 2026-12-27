import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Player } from '../../domain/player';
import { VOICE_LINES } from '../../domain/coach-voice';
import { flattenWorkout } from '../../domain/segments';
import { COACH_VOICE_DEFAULTS, DEFAULT_SETTINGS, type Settings } from '../../domain/settings';
import type { Workout } from '../../domain/workout';
import { resetSettingsForTests } from '../data/useSettings';
import type { ErgStatus } from '../devices/erg-driver';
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
  loadPack: vi.fn(
    async (
      _pack: string,
      onLine: ((id: string, data: string) => unknown) | undefined,
      _cancelled: unknown,
      ids: string[],
    ) => {
      for (const id of ids) await onLine?.(id, id);
    },
  ),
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

async function open(
  on: boolean,
  players = 1,
  level: 'commands' | 'tips' = 'commands',
  ergStatus?: ErgStatus,
  rideId = 'w',
) {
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
  const runtime = { ...store().runtime!, rideId }; // it picks the wordings
  const hook = renderHook(
    ({ active, status }) =>
      useCoachVoice({
        runtime,
        active,
        trainerMode: ergStatus !== undefined,
        ergStatus: status,
        musicHeard: false,
        music,
      }),
    { initialProps: { active: true, status: ergStatus } },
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
  const call = spoken().at(-1)!; // the wording differs from ride to ride
  expect(call).toMatch(/^pre-add(-2)?$/);
  const said = spoken().length;
  vi.mocked(stopVoice).mockClear();
  act(() => store().prev());
  ride(1);
  expect(stopVoice).toHaveBeenCalled();
  ride(391);
  expect(spoken().slice(said)).toEqual([call]);
});

it('loads the lines of the ride first, the others after them', async () => {
  await open(true);
  const [first, rest] = vi.mocked(loadPack).mock.calls.map((c) => c[3]!);
  expect(first![0]).toMatch(/^start-/);
  expect(first).toContain('finish-1');
  expect(first!.length).toBeLessThan(10);
  expect([...first!, ...rest!].sort()).toEqual([...VOICE_LINES].sort());
});

it('off: loads and says nothing; not active (muted, live instructor): says nothing', async () => {
  await open(false);
  ride(420);
  expect(loadPack).not.toHaveBeenCalled();
  expect(spoken()).toEqual([]);
  store().stop();
  const hook = await open(true);
  hook.rerender({ active: false, status: undefined });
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
  expect(spoken().some((id) => /^pre-add(-2)?$/.test(id))).toBe(true);
  expect(spoken().some((id) => id.startsWith('form-'))).toBe(false);
});

it('on a trainer it speaks of the trainer, never of a knob', async () => {
  await open(true, 1, 'commands', 'erg');
  ride(420);
  expect(spoken().length).toBeGreaterThan(1);
  expect(spoken().filter((id) => /^(pre-)?(add|ease)(-\d)?$|^start-1$/.test(id))).toEqual([]);
  expect(spoken().some((id) => id.includes('-trainer'))).toBe(true);
});

it.each<ErgStatus>(['manual', 'blocked', 'starting', 'resistance', 'free', 'paused', 'idle'])(
  'a connected trainer that does not hold the target (%s) is never named',
  async (status) => {
    // Four ride ids: each starts with another wording.
    for (const id of ['a', 'b', 'c', 'd']) {
      await open(true, 1, 'commands', status, id);
      ride(3);
      store().stop();
    }
    expect(spoken()).toHaveLength(4);
    expect(spoken()).not.toContain('start-trainer-2');
  },
);

it('the trainer is named while it holds the target, asked when the line is due', async () => {
  const heard = new Set<string>();
  for (const id of ['a', 'b', 'c', 'd']) {
    const hook = await open(true, 1, 'commands', 'starting', id);
    const loads = vi.mocked(loadPack).mock.calls.length;
    hook.rerender({ active: true, status: 'erg' });
    expect(vi.mocked(loadPack).mock.calls.length).toBe(loads); // no new plan
    ride(3);
    spoken().forEach((x) => heard.add(x));
    store().stop();
  }
  expect([...heard]).toContain('start-trainer-2');
});

it('the tap that resumes a ride unlocks the voice too', () => {
  createSound().unlock();
  expect(primeVoice).toHaveBeenCalled();
});
