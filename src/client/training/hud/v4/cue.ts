import type { CoachCue } from '../../../../domain/coach';

/** How long a coach's cue stays on screen (owner, H09), and the most of its block it may take. */
export const CUE_SEC = 8;
const CUE_BLOCK_SHARE = 1 / 3;
/** "Good. Hold it." asks for nothing new, so it is only a short word (owner, H05). */
const CLOSING_SEC = 2.5;

/** A cue and the moment of the ride it was given at. */
export interface GivenCue {
  cue: CoachCue;
  /** Workout-clock second. */
  atSec: number;
  /** The block it was given in. */
  block: number;
  blockSec: number;
}

/** How long this cue may stay; an announcement never outlives the change it announces. */
export function cueSeconds({ cue, blockSec }: Pick<GivenCue, 'cue' | 'blockSec'>): number {
  if (cue.kind === 'closing') return CLOSING_SEC;
  const lead = 'inSec' in cue ? cue.inSec : CUE_SEC;
  return Math.min(CUE_SEC, blockSec * CUE_BLOCK_SHARE, lead);
}

/**
 * What the cue says at this moment of the ride, null once it is over. It lives on the ride's clock:
 * a pause keeps it, a skip drops it, and "in 10 s" counts down instead of going stale.
 */
export function cueNow(given: GivenCue | null, elapsedSec: number, block: number): CoachCue | null {
  if (!given) return null;
  const { cue } = given;
  const age = elapsedSec - given.atSec;
  if (age < 0 || age >= cueSeconds(given)) return null;
  if (!('inSec' in cue)) return cue;
  if (block !== given.block) return null;
  return { ...cue, inSec: Math.max(1, Math.ceil(cue.inSec - age)) };
}
