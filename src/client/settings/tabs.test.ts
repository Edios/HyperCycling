import { describe, expect, it } from 'vitest';
import { SETTINGS_TABS, tabForSection } from './tabs';

describe('settings tabs', () => {
  it('follow the redesign order', () => {
    expect(SETTINGS_TABS.map((t) => t.id)).toEqual([
      'profile',
      'devices',
      'sound',
      'screen',
      'app',
    ]);
  });

  it('place every block in exactly one group', () => {
    const blocks = SETTINGS_TABS.flatMap((t) => t.columns.flat());
    expect(new Set(blocks).size).toBe(blocks.length);
  });

  it('open the group of every section id that links used before', () => {
    expect(
      Object.fromEntries(
        [
          'devices',
          'equipment',
          'sound',
          'music',
          'screen',
          'training',
          'zones',
          'general',
          'data',
          'about',
          'diagnostics',
          'testMode',
        ].map((id) => [id, tabForSection(id)]),
      ),
    ).toEqual({
      devices: 'devices',
      equipment: 'devices',
      sound: 'sound',
      music: 'sound',
      screen: 'screen',
      training: 'screen',
      zones: 'profile',
      general: 'app',
      data: 'app',
      about: 'app',
      diagnostics: 'app',
      testMode: 'app',
    });
  });

  it('ignore unknown values', () => {
    expect(tabForSection('nope')).toBeUndefined();
    expect(tabForSection(null)).toBeUndefined();
  });
});
