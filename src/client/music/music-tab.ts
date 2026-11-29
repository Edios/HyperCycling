import type { TrackEnergy } from '../../domain/soundtrack-catalog';
import type { SoundtrackPrefs } from '../../domain/soundtrack-plan';

/** Energy the planner assumes for an own song without one ("średnia", see OwnTrackForm). */
export const DEFAULT_OWN_ENERGY: TrackEnergy = 3;

/** The ring of an own song in "My music": its energy 1..5 on the 0..10 ring (3 when unset). */
export function ownTrackRing(energy: TrackEnergy | undefined): number {
  return (energy ?? DEFAULT_OWN_ENERGY) * 2;
}

export type MusicTabPatch = Partial<
  Pick<SoundtrackPrefs, 'categories' | 'polish' | 'continuity'>
> & {
  /** The rider's first own song was just added. */
  firstOwnSong?: boolean;
};

/**
 * The prefs after a change made on the Music tab. The first own song turns "use my songs" on, as
 * it does in the wizard (that is why it was added); nothing else changes.
 */
export function musicTabPrefs(prefs: SoundtrackPrefs, patch: MusicTabPatch): SoundtrackPrefs {
  const { firstOwnSong, ...rest } = patch;
  return { ...prefs, ...rest, ...(firstOwnSong ? { includeLibrary: true } : {}) };
}

/**
 * Example rows of the "Search YouTube / Spotify" mock-up (redesign v3). Static on purpose: the
 * card makes no network calls; adding a song today means pasting its link.
 */
export const MOCK_SEARCH_RESULTS: readonly { name: string; len: string; bpm: number }[] = [
  { name: 'Kavinsky – Nightcall', len: '4:18', bpm: 91 },
  { name: 'Kavinsky – Odd Look', len: '4:12', bpm: 108 },
  { name: 'Kavinsky – Roadgame', len: '3:41', bpm: 118 },
];
