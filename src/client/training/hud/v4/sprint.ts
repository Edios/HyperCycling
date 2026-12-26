import type { Segment } from '../../../../domain/segments';
import type { TrainingView } from '../../view';

/** A longer hard block is not a sprint: a glow on every effort would stop meaning anything. */
const SPRINT_MAX_SEC = 60;
/** The tile charges over the last seconds before the sprint. */
const CHARGE_SEC = 10;

/**
 * A short attack (owner, H11): a block written as a sprint, or one at full effort. Climbs do not
 * glow, however hard, nor do the steps of a test.
 */
export function isShortAttack(
  s: Pick<Segment, 'durationSec' | 'effortStart' | 'effortEnd' | 'label'>,
): boolean {
  if (s.durationSec > SPRINT_MAX_SEC) return false;
  if (s.label === '@sprint') return true;
  if (s.label === '@climb' || s.label === '@test') return false;
  return Math.max(s.effortStart, s.effortEnd) >= 10;
}

export interface Charge {
  /** `soon`: the tile fills up before the sprint; `on`: it empties while the sprint lasts. */
  state: 'soon' | 'on';
  /** How full the tile is, 0..1. */
  fill: number;
  color: string;
}

/** The sprint's light in the Duet tile now, like an armed power-up; null = no sprint near. */
export function sprintCharge(
  view: Pick<
    TrainingView,
    'segment' | 'next' | 'color' | 'nextColor' | 'remainingSec' | 'durationSec'
  >,
): Charge | null {
  const { segment, next, remainingSec, durationSec } = view;
  const share = (n: number): number => Math.min(1, Math.max(0, n));
  if (isShortAttack(segment)) {
    const fill = durationSec > 0 ? share(remainingSec / durationSec) : 0;
    return { state: 'on', fill, color: view.color };
  }
  const lead = Math.min(CHARGE_SEC, durationSec);
  if (!next || !isShortAttack(next) || remainingSec >= lead) return null;
  return { state: 'soon', fill: share(1 - remainingSec / lead), color: view.nextColor };
}
