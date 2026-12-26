import { describe, expect, it } from 'vitest';
import { parseExportBundle } from './export-bundle';
import { acceptNewSettings } from './forward-compat';
import { activeSessionSchema, sessionLogSchema } from './session-log';
import { DEFAULT_SETTINGS, settingsSchema } from './settings';

const ride = { background: 'world', hud: 'solo', playerIds: [], music: true };
const shared: Record<string, unknown> = { ...DEFAULT_SETTINGS };
delete shared['hyperrideQuality'];
delete shared['hyperrideWorld'];
/** Settings as the next version stores them. */
const newSettings = {
  ...shared,
  worldQuality: 'low',
  worldScene: 'road',
  lastSession: ride,
  rideMemory: { knob: { ...ride, world: 'scenes' } },
};
const log = {
  id: 's1',
  workoutId: 'w1',
  startedAt: '2026-05-01T09:00:00.000Z',
  endedAt: '2026-05-01T09:30:00.000Z',
  riddenSec: 1800,
  completed: true,
  playerIds: [],
  config: ride,
};
const mapped = {
  hyperrideQuality: 'low',
  hyperrideWorld: 'road',
  lastSession: { background: 'hyperride' },
  rideMemory: { knob: { background: 'hyperride', world: 'scenes' } },
};

describe('data written by the next version', () => {
  it('settings are accepted under the current names, so they can be saved', () => {
    const s = settingsSchema.parse(newSettings);
    expect(s).toMatchObject(mapped);
    expect(s).not.toHaveProperty('worldQuality');
    expect(s).not.toHaveProperty('worldScene');
  });

  it('session logs and the saved ride are accepted', () => {
    expect(sessionLogSchema.parse(log).config.background).toBe('hyperride');
    const active = activeSessionSchema.parse({
      workoutId: 'w1',
      config: ride,
      snapshot: { segmentIndex: 0, workoutElapsedSec: 10, status: 'paused' },
      savedAt: '2026-05-01T09:10:00.000Z',
    });
    expect(active.config.background).toBe('hyperride');
  });

  it('an export file is imported', () => {
    const r = parseExportBundle(
      JSON.stringify({
        app: 'hypercycling',
        schemaVersion: 1,
        exportedAt: '2026-05-01T10:00:00.000Z',
        workouts: [],
        players: [],
        planProgress: [],
        sessionLogs: [log],
        settings: newSettings,
      }),
    );
    if (!r.ok) throw new Error(`${r.reason} ${r.details ?? ''}`);
    expect(r.bundle.settings).toMatchObject(mapped);
    expect(r.bundle.sessionLogs[0]?.config.background).toBe('hyperride');
  });

  it('current and unknown values are left alone', () => {
    expect(acceptNewSettings(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
    expect(acceptNewSettings(undefined)).toBeUndefined();
    expect(acceptNewSettings(null)).toBeNull();
    const odd = { lastSession: 'x', rideMemory: 'y' };
    expect(acceptNewSettings(odd)).toEqual(odd);
  });
});

it('a damaged lastSession is dropped and the rest of the settings is kept', () => {
  const s = settingsSchema.parse({
    ...DEFAULT_SETTINGS,
    sounds: false,
    lastSession: { ...ride, background: 'hologram' },
  });
  expect(s.lastSession).toBeUndefined();
  expect(s.sounds).toBe(false);
});
