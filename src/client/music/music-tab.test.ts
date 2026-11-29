import { describe, expect, it } from 'vitest';
import { FIRST_VISIT_PREFS } from '../../domain/soundtrack-wizard';
import { MOCK_SEARCH_RESULTS, musicTabPrefs, ownTrackRing } from './music-tab';

describe('ownTrackRing', () => {
  it('puts the energy 1..5 on the 0..10 ring', () => {
    expect(ownTrackRing(1)).toBe(2);
    expect(ownTrackRing(5)).toBe(10);
  });

  it('reads a song without energy as the average one', () => {
    expect(ownTrackRing(undefined)).toBe(6);
  });
});

describe('musicTabPrefs', () => {
  const base = { ...FIRST_VISIT_PREFS, includeLibrary: false };

  it('changes only what the patch names', () => {
    const next = musicTabPrefs(base, { categories: ['rock'], continuity: 'gapsOk' });
    expect(next).toEqual({ ...base, categories: ['rock'], continuity: 'gapsOk' });
    expect(base.categories).toEqual(['electronic', 'pop']);
  });

  it('turns "use my songs" on with the first own song, like the wizard', () => {
    expect(musicTabPrefs(base, { firstOwnSong: true }).includeLibrary).toBe(true);
    expect(musicTabPrefs(base, { firstOwnSong: false }).includeLibrary).toBe(false);
    expect(musicTabPrefs(base, { firstOwnSong: true })).not.toHaveProperty('firstOwnSong');
  });
});

describe('MOCK_SEARCH_RESULTS', () => {
  it('is a short static list (the mock-up makes no calls)', () => {
    expect(MOCK_SEARCH_RESULTS.length).toBeGreaterThan(0);
    for (const r of MOCK_SEARCH_RESULTS) expect(r.bpm).toBeGreaterThan(0);
  });
});
