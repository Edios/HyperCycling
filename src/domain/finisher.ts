import { isCadenceCoach } from './cadence-coach';
import type { EffortTable } from './effort';
import { ftpTestKindOf } from './ftp-test';
import { flattenWorkout, intensityAt, segmentAt, type Segment } from './segments';
import { cooldownBlockOf, type Block, type Workout } from './workout';

/**
 * The Tabata finisher: 8 × (20 s hard + 10 s easy) added to one ride, picked before it. It goes in
 * before the cool-down, after a minute of easy riding when the part before it is hard. The result
 * is a plain workout, so the chart, the resume, the summary and the FIT file read it like any other.
 */
export type Finisher = 'tabata';

const REST_ID = 'finisher-rest';
const REPEAT_ID = 'finisher-tabata';
const ON_ID = 'finisher-tabata-on';
const OFF_ID = 'finisher-tabata-off';
const FINISHER_IDS: ReadonlySet<string> = new Set([REST_ID, REPEAT_ID, ON_ID, OFF_ID]);

const REST_SEC = 60;
/** Effort from which riding is hard, and up to which a last block can be a cool-down. */
const HARD_EFFORT = 7;
const COOLDOWN_EFFORT = 4;

const lengthOf = (segments: readonly Segment[]): number =>
  segments.reduce((sum, s) => sum + s.durationSec, 0);

/** Which finisher starts with this segment, if one does. */
export function finisherStart(seg: Pick<Segment, 'blockId' | 'rep'>): Finisher | undefined {
  return seg.blockId === ON_ID && seg.rep === 1 ? 'tabata' : undefined;
}

/** The minute of easy riding added before a finisher. */
export const isFinisherRest = (seg: Pick<Segment, 'blockId'>): boolean => seg.blockId === REST_ID;

/** A work or rest part of a finisher's rounds. */
export const isFinisherRound = (seg: Pick<Segment, 'blockId'>): boolean =>
  seg.blockId === ON_ID || seg.blockId === OFF_ID;

export function hasFinisher(w: Pick<Workout, 'blocks'>): boolean {
  return w.blocks.some((b) => b.id === REPEAT_ID);
}

/** Seconds a finisher (its rest included) adds to these segments; 0 without one. */
export function finisherSec(segments: readonly Segment[]): number {
  return lengthOf(segments.filter((s) => FINISHER_IDS.has(s.blockId)));
}

/**
 * Not for classes led by their music (song slots, a closing silence counted from the end) nor for
 * FTP tests. Experiences are ruled out by the caller: the workout does not know about them.
 */
export function canAddTabata(w: Workout): boolean {
  return (
    w.blocks.length > 0 &&
    w.format !== 'songs' &&
    !w.songs?.length &&
    !w.silenceLastSec &&
    ftpTestKindOf(w.id) === undefined &&
    !hasFinisher(w)
  );
}

/** Where the cool-down begins among the top-level blocks; their count when there is none. */
function insertionIndex(w: Workout, table?: EffortTable): number {
  const end = w.blocks.length;
  // The cool-down the workout names, or the block its cool-down music belongs to.
  if (w.scaling || w.cooldownTrack) {
    const named = cooldownBlockOf(w);
    const i = named ? w.blocks.indexOf(named) : -1;
    if (i > 0) return i;
  }
  const last = w.blocks[end - 1];
  if (end < 2 || !last || last.kind === 'repeat') return end;
  const segments = flattenWorkout(w, table);
  const seg = segments[segments.length - 1]!;
  if (seg.effortEnd > COOLDOWN_EFFORT) return end;
  if (seg.ftpPctEnd < seg.ftpPctStart) return end - 1;
  // An easy last block closes the ride only when something before it was harder.
  const before = Math.max(
    ...segments.slice(0, -1).map((s) => Math.max(s.effortStart, s.effortEnd)),
  );
  return seg.effortStart <= COOLDOWN_EFFORT && before > seg.effortStart ? end - 1 : end;
}

/** Whether any of the last minute of these blocks is hard (so is a series that ends on a short rest). */
function endsHard(w: Workout, blocks: Block[], table?: EffortTable): boolean {
  const segments = flattenWorkout({ ...w, blocks }, table);
  const total = lengthOf(segments);
  for (let t = Math.max(0, total - REST_SEC); t < total; t++) {
    const seg = segments[segmentAt(segments, t)]!;
    if (intensityAt(seg, t - seg.startSec, table).effort >= HARD_EFFORT) return true;
  }
  return false;
}

/** The workout with the Tabata in it; the same workout where it does not fit. Never mutates. */
export function withTabata(w: Workout, table?: EffortTable): Workout {
  if (!canAddTabata(w)) return w;
  const at = insertionIndex(w, table);
  const before = w.blocks.slice(0, at);
  // A cadence workout is scored on its target cadence: the Tabata is not part of that.
  const rpm = (value: number): { rpm?: number } => (isCadenceCoach(w) ? {} : { rpm: value });
  const added: Block[] = [
    {
      kind: 'repeat',
      id: REPEAT_ID,
      times: 8,
      blocks: [
        {
          kind: 'steady',
          id: ON_ID,
          durationSec: 20,
          intensity: { ftpPct: 130 },
          ...rpm(105),
          position: 'seated',
          label: 'Tabata',
        },
        {
          kind: 'steady',
          id: OFF_ID,
          durationSec: 10,
          intensity: { effort: 2 },
          ...rpm(85),
          position: 'seated',
          label: '@recovery',
        },
      ],
    },
  ];
  if (endsHard(w, before, table)) {
    added.unshift({
      kind: 'steady',
      id: REST_ID,
      durationSec: REST_SEC,
      intensity: { effort: 2 },
      ...rpm(85),
      position: 'seated',
      label: '@recovery',
    });
  }
  return { ...w, blocks: [...before, ...added, ...w.blocks.slice(at)] };
}
