import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '../../domain/settings';

const saved: Settings[] = [];
vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      settings: {
        put: (s: Settings) => {
          saved.push(s);
          return Promise.resolve();
        },
      },
    }),
}));

import { getSettingsSnapshot, updateSettings } from '../data/useSettings';
import { editMemories, rememberInRide } from './ride-memory';

const ride = { background: 'basic', hud: 'solo', playerIds: [], music: true } as const;
const memory = () => ({ ...ride, playerIds: [] as string[] });

describe('rememberInRide', () => {
  it('updates only the bike ridden, and only when it has a memory', async () => {
    await updateSettings({ ...DEFAULT_SETTINGS, rideMemory: { knob: memory() } });
    rememberInRide('knob', { coach: false });
    rememberInRide('smart', { coach: false });
    rememberInRide(undefined, { sounds: false });
    await vi.waitFor(() => expect(saved).toHaveLength(2));
    expect(getSettingsSnapshot().rideMemory).toEqual({ knob: { ...ride, coach: false } });
  });
});

describe('editMemories', () => {
  it('changes a copy of every memory', () => {
    const before = { knob: { ...memory(), sounds: false }, smart: memory() };
    expect(editMemories(before, (r) => delete r.sounds)).toEqual({ knob: ride, smart: ride });
    expect(before.knob.sounds).toBe(false);
    expect(editMemories(undefined, () => undefined)).toBeUndefined();
  });
});
