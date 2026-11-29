import { describe, expect, it } from 'vitest';
import { SETTINGS_TABS, tabForSection } from './tabs';

describe('settings tabs', () => {
  it('follow the redesign order', () => {
    expect(SETTINGS_TABS.map((t) => t.id)).toEqual([
      'devices',
      'sound',
      'screen',
      'general',
      'data',
      'about',
    ]);
  });

  it('place every block in exactly one tab', () => {
    const blocks = SETTINGS_TABS.flatMap((t) => t.blocks);
    expect(new Set(blocks).size).toBe(blocks.length);
  });

  it('open the tab of an old single-page section id', () => {
    expect(tabForSection('equipment')).toBe('devices');
    expect(tabForSection('training')).toBe('screen');
    expect(tabForSection('zones')).toBe('screen');
    expect(tabForSection('music')).toBe('sound');
    expect(tabForSection('diagnostics')).toBe('about');
    expect(tabForSection('general')).toBe('general');
    expect(tabForSection('data')).toBe('data');
  });

  it('accept a tab id and ignore unknown values', () => {
    expect(tabForSection('screen')).toBe('screen');
    expect(tabForSection('nope')).toBeUndefined();
    expect(tabForSection(null)).toBeUndefined();
  });
});
