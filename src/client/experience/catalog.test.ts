import { describe, expect, it } from 'vitest';
import type { Experience } from '../../domain/experience';
import type { Workout } from '../../domain/workout';
import { builtinExperiences, builtinWorkouts } from '../data/builtin';
import { visibleExperiences } from './visible';
import { COMING_SOON } from './coming-soon';
import {
  catalogFilters,
  catalogItems,
  itemId,
  matchesFilter,
  slotCue,
  type CatalogItem,
  type SoonScenario,
} from './model';

const ng = (id: string): Experience => builtinExperiences.find((e) => e.id === id)!;
const abstract: Experience = {
  ...ng('neon-grid-30'),
  id: 'calm',
  lengthMin: 60,
  level: 'easy',
  worldTheme: { ...ng('neon-grid-30').worldTheme, theme: 'abstract' },
};
const soon: SoonScenario = { id: 'storm', lengthMin: 35, peak: 8, art: 'storm' };

describe('catalogItems', () => {
  it('lists rides series by series, then the scenarios coming soon', () => {
    const items = catalogItems(visibleExperiences(), COMING_SOON);
    expect(items.map(itemId)).toEqual([
      'neon-grid-30',
      'neon-grid-45-light',
      'neon-grid-45',
      'dawn',
      'storm',
      'city',
    ]);
    expect(items.map((i) => i.kind)).toEqual(['ride', 'ride', 'ride', 'soon', 'soon', 'soon']);
  });

  it('scales to a larger catalogue: every ride is its own tile', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ ...abstract, id: `r${i}` }));
    expect(catalogItems(many, [])).toHaveLength(40);
  });
});

describe('matchesFilter', () => {
  const ride = (e: Experience): CatalogItem => ({ kind: 'ride', experience: e });
  const later: CatalogItem = { kind: 'soon', scenario: soon };

  it('all keeps everything; soon keeps only the coming ones', () => {
    expect(matchesFilter(ride(ng('neon-grid-45')), 'all')).toBe(true);
    expect(matchesFilter(later, 'all')).toBe(true);
    expect(matchesFilter(later, 'soon')).toBe(true);
    expect(matchesFilter(ride(ng('neon-grid-45')), 'soon')).toBe(false);
  });

  it('short is up to 30 minutes, for rides and coming ones alike', () => {
    expect(matchesFilter(ride(ng('neon-grid-30')), 'short')).toBe(true);
    expect(matchesFilter(ride(ng('neon-grid-45')), 'short')).toBe(false);
    expect(matchesFilter(later, 'short')).toBe(false);
    expect(matchesFilter({ kind: 'soon', scenario: { ...soon, lengthMin: 30 } }, 'short')).toBe(
      true,
    );
  });

  it('lighter leaves out the hard rides and anything not ridable yet', () => {
    expect(matchesFilter(ride(ng('neon-grid-45-light')), 'lighter')).toBe(true);
    expect(matchesFilter(ride(ng('neon-grid-45')), 'lighter')).toBe(false);
    expect(matchesFilter(later, 'lighter')).toBe(false);
  });

  it('a world chip keeps that world only', () => {
    expect(matchesFilter(ride(ng('neon-grid-30')), 'theme:neon-grid')).toBe(true);
    expect(matchesFilter(ride(abstract), 'theme:neon-grid')).toBe(false);
    expect(matchesFilter(later, 'theme:neon-grid')).toBe(false);
  });
});

describe('catalogFilters', () => {
  it('offers All, each world with a series, then length, lighter and coming soon', () => {
    expect(catalogFilters(catalogItems(visibleExperiences(), COMING_SOON))).toEqual([
      'all',
      'theme:neon-grid',
      'short',
      'lighter',
      'soon',
    ]);
  });

  it('leaves out chips that would show nothing', () => {
    expect(catalogFilters(catalogItems([ng('neon-grid-45')], []))).toEqual(['all']);
  });
});

describe('slotCue', () => {
  const w = builtinWorkouts.find((x) => x.id === 'class-neon-grid-30') as Workout;

  it('is the first coach cue of the song slot', () => {
    expect(slotCue(w, w.songs![0]!)).toBe('@ngWelcome');
  });

  it('is undefined for a slot whose blocks are gone', () => {
    expect(slotCue(w, { ...w.songs![0]!, firstBlockId: 'nope' })).toBeUndefined();
  });
});
