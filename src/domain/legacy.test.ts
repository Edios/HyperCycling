import { describe, expect, it } from 'vitest';
import {
  oldActiveSession,
  oldFileText,
  oldLog,
  oldSettings,
  upgradedSettings,
} from '../storage/old-data';
import { parseExportBundle } from './export-bundle';
import { upgradeSettings } from './legacy';
import { activeSessionSchema, sessionLogSchema } from './session-log';
import { settingsSchema } from './settings';

describe('data from before the renames', () => {
  it('imports an old export file with its preferences', () => {
    const r = parseExportBundle(oldFileText);
    if (!r.ok) throw new Error(`${r.reason} ${r.details ?? ''}`);
    expect(r.bundle.players).toHaveLength(1);
    expect(r.bundle.sessionLogs[0]?.config.background).toBe('world');
    expect(r.bundle.settings).toMatchObject(upgradedSettings);
    expect(JSON.stringify(r.bundle)).not.toContain('hyperride');
  });

  it('parses old settings, session logs and saved rides', () => {
    expect(settingsSchema.parse(oldSettings)).toMatchObject(upgradedSettings);
    expect(sessionLogSchema.parse(oldLog).config.background).toBe('world');
    expect(activeSessionSchema.parse(oldActiveSession).config.background).toBe('world');
  });

  it('keeps the newer value when both names are present', () => {
    expect(upgradeSettings({ hyperrideQuality: 'low', worldQuality: 'auto' })).toEqual({
      worldQuality: 'auto',
    });
  });

  it('leaves values it does not know alone', () => {
    expect(upgradeSettings(null)).toBeNull();
    expect(upgradeSettings({ lastSession: 'x', rideMemory: 'y' })).toEqual({
      lastSession: 'x',
      rideMemory: 'y',
    });
  });
});
