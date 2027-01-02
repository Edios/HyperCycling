import type { BlockRole } from './block-role';
import type { Hands, Position } from './workout';

/** What the suggestion is read from. */
export interface HandsInput {
  position?: Position | undefined;
  /** The hardest effort (1-10) of the block. */
  effort: number;
  rpm?: number | undefined;
  durationSec: number;
  role?: BlockRole;
}

/** Standing this hard and this slow is a climb: the hands go to the ends of the handlebar. */
const CLIMB_EFFORT = 7;
const CLIMB_BELOW_RPM = 80;
/** A standing sprint: very hard and this short at most. */
const SPRINT_EFFORT = 9;
const SPRINT_SEC = 30;

/**
 * The hand position of a block that has none of its own. Worked out every time, never stored, so
 * every workout has one and a better rule later reaches all of them.
 */
export function suggestHands({ position, effort, rpm, durationSec, role }: HandsInput): Hands {
  if (role) return 1;
  if (position !== 'standing') return 2;
  const climb = effort >= CLIMB_EFFORT && rpm !== undefined && rpm < CLIMB_BELOW_RPM;
  const sprint = effort >= SPRINT_EFFORT && durationSec <= SPRINT_SEC;
  return climb || sprint ? 3 : 2;
}
