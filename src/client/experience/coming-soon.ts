import type { SoonScenario } from './model';

/**
 * Scenarios announced in the catalogue before they can be ridden (redesign v3: the grid shows
 * them dimmed). Titles and descriptions live in the dictionaries under `experience.soon.<id>`.
 * Remove an entry when its ride ships.
 */
export const COMING_SOON: readonly SoonScenario[] = [
  { id: 'dawn', lengthMin: 40, peak: 5, art: 'dawn' },
  { id: 'storm', lengthMin: 35, peak: 8, art: 'storm' },
  { id: 'city', lengthMin: 30, peak: 6, art: 'city' },
];
