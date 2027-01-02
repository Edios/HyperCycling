import { resistanceCommand, type ResistanceCommand } from '../../domain/coach';
import { effortRow, type EffortLabelKey, type EffortTable } from '../../domain/effort';
import type { Segment } from '../../domain/segments';
import { intensityAt, positionOf, stepAt } from '../../domain/segments';
import type { Hands, Position } from '../../domain/workout';
import type { EngineState } from '../../domain/session-engine';

/** Everything the Basic layouts display, derived from the engine state. */
export interface TrainingView {
  segment: Segment;
  next?: Segment;
  /** Zone color of the next block's starting effort. */
  nextColor: string;
  /** Zero-based. */
  index: number;
  total: number;
  effort: number;
  ftpPct: number;
  labelKey: EffortLabelKey;
  /** Zone color of the current effort. */
  color: string;
  remainingSec: number;
  durationSec: number;
  elapsedSec: number;
  /** Resolved position of the current block (seated unless the block says otherwise). */
  position: Position;
  /** Zero-based step inside a stepped ramp; stepCount 1 = not stepped. */
  stepIndex: number;
  stepCount: number;
  /** Seconds until the next step, null on the last step or outside a stepped ramp. */
  nextStepInSec: number | null;
  /** Relative knob command now; null in the first block. Shown only on knob bikes. */
  resistanceCommand: ResistanceCommand | null;
  /** Last seconds of a running block. */
  pulse: boolean;
  /** Position the next block switches to, set only in the last seconds before the change. */
  upcomingPosition?: Position;
  /** Whole seconds until that change (the badge counts them down). */
  upcomingInSec?: number;
  /** Where the hands go; set only when the ride shows it (a stationary bike, see `hands` below). */
  hands?: HandsView;
}

export interface HandsView {
  now: Hands;
  /** The next block's, in the last seconds before it changes. */
  upcoming?: Hands;
  /** Just changed: called for a moment after the change too, for riders who missed it coming. */
  changed: boolean;
}

const PULSE_SEC = 3;
/** How long before a seated/standing change the position badge starts to call it. */
export const POSITION_WARN_SEC = 8;
/** How long a new hand position stays highlighted. */
const HANDS_NEW_SEC = 6;

export function buildTrainingView(
  segments: readonly Segment[],
  state: EngineState,
  table: EffortTable,
  /** Show the hands: only on a bike with a knob, and while the rider wants the hint. */
  hands = false,
): TrainingView | undefined {
  const segment = segments[state.segmentIndex];
  if (!segment) return undefined;
  const { effort, ftpPct } = intensityAt(segment, state.segmentElapsedSec, table);
  const row = effortRow(effort, table);
  const fresh = state.status === 'idle' && state.segmentRemainingSec <= 0;
  const remainingSec = fresh ? segment.durationSec : Math.max(0, state.segmentRemainingSec);
  const next = segments[state.segmentIndex + 1];
  const step = stepAt(segment, state.segmentElapsedSec);
  const view: TrainingView = {
    nextColor: next ? effortRow(next.effortStart, table).color : row.color,
    segment,
    index: segment.index,
    total: segments.length,
    effort,
    ftpPct,
    labelKey: row.labelKey,
    color: row.color,
    position: positionOf(segment),
    stepIndex: step.index,
    stepCount: step.count,
    nextStepInSec: step.nextInSec,
    resistanceCommand: resistanceCommand(
      segments[state.segmentIndex - 1],
      segment,
      state.segmentElapsedSec,
    ),
    remainingSec,
    durationSec: segment.durationSec,
    elapsedSec: state.workoutElapsedSec,
    pulse: state.status === 'running' && remainingSec > 0 && remainingSec <= PULSE_SEC,
  };
  if (next) view.next = next;
  const nextPosition = next ? positionOf(next) : undefined;
  if (nextPosition && nextPosition !== view.position && remainingSec <= POSITION_WARN_SEC) {
    view.upcomingPosition = nextPosition;
    view.upcomingInSec = Math.ceil(remainingSec);
  }
  if (hands && segment.hands !== undefined) {
    const before = segments[state.segmentIndex - 1]?.hands;
    view.hands = {
      now: segment.hands,
      changed:
        before !== undefined &&
        before !== segment.hands &&
        state.segmentElapsedSec < HANDS_NEW_SEC &&
        remainingSec > 0,
    };
    // A very short block shows its own hands for the first half at least.
    const warnSec = Math.min(POSITION_WARN_SEC, segment.durationSec / 2);
    if (next?.hands && next.hands !== segment.hands && remainingSec <= warnSec) {
      view.hands.upcoming = next.hands;
    }
  }
  return view;
}
