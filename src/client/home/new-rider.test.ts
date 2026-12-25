import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '../../domain/settings';
import { settingsShowUse } from './new-rider';

describe('settingsShowUse (who is asked about the bike)', () => {
  it('a profile with nothing but defaults is new', () => {
    expect(settingsShowUse(DEFAULT_SETTINGS)).toBe(false);
    expect(settingsShowUse({ ...DEFAULT_SETTINGS, lang: 'pl' })).toBe(false);
  });

  const beforeTheQuestion: Settings = { ...DEFAULT_SETTINGS };
  delete beforeTheQuestion.resistanceMode;

  it.each<[string, Settings]>([
    ['the bike was answered', { ...DEFAULT_SETTINGS, bikeSetupDone: true }],
    ['a plan was chosen', { ...DEFAULT_SETTINGS, activePlanId: 'build-form' }],
    ['a ride was remembered', { ...DEFAULT_SETTINGS, rideMemory: {} }],
    ['another bike was chosen', { ...DEFAULT_SETTINGS, resistanceMode: 'smart' }],
    ['stored before bikes existed', beforeTheQuestion],
    [
      'the bike shows watts',
      { ...DEFAULT_SETTINGS, equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: true } },
    ],
  ])('%s: not asked', (_, settings) => {
    expect(settingsShowUse(settings)).toBe(true);
  });
});
