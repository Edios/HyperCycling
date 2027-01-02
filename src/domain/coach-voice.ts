import {
  buildCuePlan,
  cueForTransition,
  PRE_CUE_SEC,
  PRE_LEAD_SEC,
  resistanceCommand,
  stepPreCue,
  type CoachCue,
} from './coach';
import { finisherStart, isFinisherRest, type Finisher } from './finisher';
import type { EngineState } from './session-engine';
import { intensityAt, positionOf, type Segment } from './segments';

/**
 * The spoken coach: which recorded line is said when. The moments and directions come from the
 * rules of coach.ts that also drive the screen, so the voice never says something else than the
 * HUD. It says less than the screen shows: at most one line per change, resistance only when it
 * changes a lot, room between lines, and the same line not again soon. A moment has several
 * wordings, which take turns. Longer lines come only with the tips, in calm stretches.
 */

export const VOICE_LINES = [
  'start-1',
  'start-2',
  'start-3',
  'start-trainer-1',
  'start-trainer-2',
  'pre-attack-1',
  'pre-attack-2',
  'pre-attack-3',
  'pre-attack-4',
  'pre-stand',
  'pre-stand-2',
  'pre-sit',
  'pre-sit-2',
  'pre-cad-up',
  'pre-cad-down',
  'pre-add',
  'pre-add-2',
  'pre-add-trainer',
  'pre-add-trainer-2',
  'pre-ease',
  'pre-ease-2',
  'pre-ease-trainer',
  'attack-1',
  'attack-2',
  'attack-3',
  'attack-4',
  'stand',
  'stand-2',
  'sit',
  'sit-2',
  'cad-up',
  'cad-up-2',
  'cad-down',
  'cad-down-2',
  'add-1',
  'add-2',
  'add-3',
  'add-4',
  'ease',
  'ease-2',
  'add-trainer',
  'add-trainer-2',
  'add-trainer-3',
  'add-trainer-4',
  'ease-trainer',
  'ease-trainer-2',
  'ease-trainer-3',
  'hold-1',
  'hold-2',
  'hold-3',
  'hold-4',
  'push-1',
  'push-2',
  'push-3',
  'push-4',
  'push-5',
  'push-6',
  'push-7',
  'recover-1',
  'recover-2',
  'recover-3',
  'recover-4',
  'form-1',
  'form-2',
  'form-3',
  'form-4',
  'form-5',
  'form-6',
  'half',
  'half-2',
  'last',
  'last-2',
  'silence',
  'finish-1',
  'finish-2',
  'finish-3',
  'long-warm-1',
  'long-warm-2',
  'long-warm-3',
  'long-steady-1',
  'long-steady-2',
  'long-steady-3',
  'long-steady-4',
  'long-steady-5',
  'long-rest-1',
  'long-rest-2',
  'long-rest-3',
  'long-after-1',
  'long-after-2',
  'long-cool-1',
  'long-cool-2',
  'long-cool-3',
  'tabata-next-1',
  'tabata-next-2',
  'tabata-rest-1',
  'tabata-rest-2',
  'tabata-how-1',
  'tabata-go-1',
  'tabata-go-2',
  'tabata-go-3',
  'tabata-off-1',
  'tabata-off-2',
  'tabata-half-1',
  'tabata-last-1',
  'tabata-done-1',
] as const;

/**
 * Where the hands go, alone or together with standing up and sitting down. They may have no
 * recording yet: then nothing is planned for them and the icon on the screen says it alone.
 */
export const HAND_LINES = [
  'hands-1',
  'hands-2',
  'hands-3',
  'pre-stand-hands-2',
  'pre-stand-hands-3',
  'pre-sit-hands-1',
  'pre-sit-hands-2',
] as const;
export type HandLineId = (typeof HAND_LINES)[number];

export type VoiceLineId = (typeof VOICE_LINES)[number] | HandLineId;

/** The length of every recording. */
export type VoiceSeconds = Readonly<
  Record<(typeof VOICE_LINES)[number], number> & Partial<Record<HandLineId, number>>
>;

export type VoiceLevel = 'commands' | 'tips';

/** Silence between the end of one line and the start of the next. */
export const VOICE_GAP_SEC = 20;
/** At most this many lines in any 45 minutes of riding, the closing line included. */
export const VOICE_MAX_LINES = 15;
export const VOICE_WINDOW_SEC = 45 * 60;
/** The same line again: this long after it at the earliest, and this often in the window. */
export const VOICE_SAME_GAP_SEC = 5 * 60;
export const VOICE_SAME_MAX = 3;
/** Long lines ("long-*"): this many in a ride at most, each once, and this far apart. */
export const VOICE_LONG_MAX = 4;
export const VOICE_LONG_GAP_SEC = 5 * 60;
/**
 * More wordings make the voice less repetitive, not more talkative: one kind of change is called
 * as often as one line may be, whatever the words, and hard efforts twice as often.
 */
const callsOf = (change: Change): number => (change === 'attack' ? 2 : 1);
/** After a pause or a skip the voice stays quiet this long; lines due by then are dropped. */
export const VOICE_QUIET_SEC = 3;
/** The 3-2-1 beeps begin 3 s before a block ends: a line is over by then. */
export const BEEPS_SEC = 3.2;
/** A line at a block change waits for the sound of the change (the longest lasts 0.66 s). */
export const TONE_SEC = 0.7;
/** A line is said this long after its time at the latest, then it is stale. */
const LINE_WINDOW_SEC = 1.5;
/** The ride's clock this far ahead of the time ridden: a part was skipped. */
const SKIPPED_SEC = 5;

/** Effort from which a block is hard work, and up to which it is a recovery. */
const HARD_EFFORT = 7;
const EASY_EFFORT = 3;
const START_EASY_EFFORT = 4;
/** A change of resistance of this many levels of effort is worth saying. */
const BIG_STEP = 2;
const RECOVER_MIN_SEC = 45;
/** Hands are called only for a block this long: never in quick changes of seated and standing. */
const HANDS_MIN_SEC = 45;
/** Leaves the gap after an announcement 10 s before the block. */
const RECOVER_AFTER_SEC = 14;
const HALF_MIN_RIDE_SEC = 600;
const PUSH_MIN_SEC = 120;
const FORM_MIN_SEC = 300;
const WORK_EFFORT = 5;
/** "More work soon": the rest is no longer than this. */
const SOON_SEC = 180;
/** A long line leaves this much of its block free: the next change is announced in it. */
const LONG_TAIL_SEC = 15;
/** ... and is over this long before the ride is, so the closing line is still said. */
const LONG_END_SEC = 25;
const LONG_WARM_SEC = 180;
const LONG_STEADY_SEC = 240;
const LONG_REST_SEC = 60;
/** Lines this far apart are spread enough. */
const SPREAD_SEC = 240;

export interface VoiceLine {
  /** Workout-clock second at which the line starts. */
  atSec: number;
  key: string;
  id: VoiceLineId;
}

export interface VoicePlanOptions {
  /** Length of every recording. */
  seconds: VoiceSeconds;
  level: VoiceLevel;
  /** The rider turns a knob. Otherwise (a smart trainer) the load changes by itself. */
  knob: boolean;
  /** Rides on a connected trainer. Whether it holds the load is asked when a line is due. */
  trainer?: boolean;
  /** Say where the hands go (a stationary bike, and the hints are on). */
  hands?: boolean;
  /** Songs play in this ride: only then may a line speak of the beat. */
  music?: boolean;
  /** Closing silence of the music that plays in this ride; 0 or absent = none. */
  silenceLastSec?: number;
  /** Which wording comes first; differs from ride to ride. */
  seed?: number;
}

/** One time for a line, with the wordings that are true then. */
interface Option {
  ids: readonly VoiceLineId[];
  atSec: number;
}
interface Candidate {
  /** 0 = always first (start, last repetition, closing silence), 1 = change, 2 = long, 3 = extra, 4 = tip. */
  priority: 0 | 1 | 2 | 3 | 4;
  /** How much the change matters, in steps of effort. */
  weight: number;
  key: string;
  /** The kind of change, for the limit of calls per kind. */
  change?: Change;
  options: Option[];
}
type Change = CoachCue['kind'] | 'hands' | 'add' | 'ease' | 'last' | 'recover';

const top = (s: Segment): number => Math.max(s.effortStart, s.effortEnd);
const isLong = (id: VoiceLineId): boolean => id.startsWith('long-');
/** Lines that are said once in a ride, whatever the rider replays. */
const saidOnce = (id: VoiceLineId): boolean =>
  /^(start|half|silence|hold|push|form|long)/.test(id) || id === 'recover-2';

/** What a tip is about. The wordings of one tip share its one place in a ride. */
function tipOf(id: VoiceLineId): string {
  if (isLong(id)) return id;
  if (/^hold-[13]$/.test(id)) return 'hold';
  if (/^hold-[24]$/.test(id)) return 'rhythm';
  if (/^push-[257]$/.test(id)) return 'push-end';
  if (/^push-[36]$/.test(id)) return 'push-middle';
  return /^(start|half|form)/.exec(id)?.[0] ?? id;
}

/** Lines that say what the trainer does: true only while it holds the target. */
const NAMES_TRAINER: ReadonlySet<VoiceLineId> = new Set<VoiceLineId>([
  'start-trainer-2',
  'pre-ease-trainer',
  'ease-trainer-3',
]);
export const namesTrainer = (id: VoiceLineId): boolean => NAMES_TRAINER.has(id);
/** The wording for a line that is not true right now; without one its moment stays silent. */
export const NEUTRAL: Partial<Record<VoiceLineId, VoiceLineId>> = {
  'start-trainer-2': 'start-2',
  'ease-trainer-3': 'ease-trainer',
};
/** Lines about the work done: not for a rider who skipped a part. */
const PRAISE: ReadonlySet<VoiceLineId> = new Set<VoiceLineId>([
  'long-after-1',
  'long-after-2',
  'long-cool-2',
  'tabata-done-1',
]);

type FinisherMoment = 'next' | 'rest' | 'how' | 'go' | 'off' | 'half' | 'last' | 'done';
/** The recordings of each finisher, by moment. They keep to a script of their own (finisherLines). */
const FINISHER_LINES: Readonly<
  Record<Finisher, Readonly<Record<FinisherMoment, readonly VoiceLineId[]>>>
> = {
  tabata: {
    next: ['tabata-next-1', 'tabata-next-2'],
    rest: ['tabata-rest-1', 'tabata-rest-2'],
    how: ['tabata-how-1'],
    go: ['tabata-go-1', 'tabata-go-2', 'tabata-go-3'],
    off: ['tabata-off-1', 'tabata-off-2'],
    half: ['tabata-half-1'],
    last: ['tabata-last-1'],
    done: ['tabata-done-1'],
  },
};
const FINISHER_IDS: ReadonlySet<VoiceLineId> = new Set(
  Object.values(FINISHER_LINES).flatMap((moments) => Object.values(moments).flat()),
);
/** The announcement and "how it goes" before a finisher: far enough apart, and clear of the beeps. */
const FINISHER_NEXT_SEC = 16;
const FINISHER_HOW_SEC = 8;

/** A well mixed whole number for the n-th choice of a ride (the finalizer of MurmurHash3). */
function mixed(seed: number, n: number): number {
  let h = Math.imul(seed + 1, 0x9e3779b1) + n;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * What is said around and in a finisher, outside the limits of the other lines: its rounds are too
 * short for the 20 s between lines. One line at most in each block of it, between the sound of the
 * change and the beeps: "go" and "off" give way to "last one", "halfway" and "done".
 */
function finisherLines(
  segments: Segment[],
  seconds: VoicePlanOptions['seconds'],
  seed: number,
): VoiceLine[] {
  const first = segments.findIndex((s) => finisherStart(s) !== undefined);
  const start = segments[first];
  const finisher = start && finisherStart(start);
  if (!start || !finisher) return [];
  const moments = FINISHER_LINES[finisher];
  const out: VoiceLine[] = [];
  const before = new Map<FinisherMoment, VoiceLineId>();
  /** Says one wording of the moment, not the one said last; false when it has no room there. */
  const say = (moment: FinisherMoment, seg: Segment, atSec: number): boolean => {
    const ids = moments[moment].filter((id, _, all) => all.length < 2 || id !== before.get(moment));
    // Mixed from the ride's seed: another order each ride, the same one after a reload.
    const id = ids[mixed(seed, out.length) % ids.length]!;
    if (atSec < seg.startSec + TONE_SEC - 1e-6) return false;
    if (atSec + (seconds[id] ?? 0) > seg.startSec + seg.durationSec - BEEPS_SEC) return false;
    before.set(moment, id);
    out.push({ atSec, key: `finisher:${moment}:${seg.index}`, id });
    return true;
  };

  const prev = segments[first - 1];
  if (prev) {
    const at = start.startSec;
    const early = isFinisherRest(prev)
      ? say('rest', prev, prev.startSec + TONE_SEC)
      : say('next', prev, at - FINISHER_NEXT_SEC);
    if (early) say('how', prev, at - FINISHER_HOW_SEC);
    else say('next', prev, at - PRE_LEAD_SEC); // a short block: the announcement alone
  }
  for (const seg of segments.slice(first, first + start.reps * 2)) {
    const work = seg.blockId === start.blockId;
    const moment: FinisherMoment = work
      ? seg.rep === seg.reps
        ? 'last'
        : 'go'
      : seg.rep === seg.reps
        ? 'done'
        : seg.rep * 2 === seg.reps
          ? 'half'
          : 'off';
    say(moment, seg, seg.startSec + TONE_SEC);
  }
  return out;
}

/** The announcement and the command of a change the coach calls on screen. */
function linesFor(
  cue: CoachCue,
  prev: Segment,
  seg: Segment,
): { pre: VoiceLineId[]; now: VoiceLineId[] } | null {
  switch (cue.kind) {
    case 'attack':
      return {
        pre: [
          'pre-attack-1',
          'pre-attack-2',
          'pre-attack-3',
          // "A moment more" of rest.
          ...(prev.effortEnd <= EASY_EFFORT ? (['pre-attack-4'] as const) : []),
        ],
        now: ['attack-1', 'attack-2', 'attack-3', 'attack-4'],
      };
    case 'standUp':
      return { pre: ['pre-stand', 'pre-stand-2'], now: ['stand', 'stand-2'] };
    case 'sitDown':
      return { pre: ['pre-sit', 'pre-sit-2'], now: ['sit', 'sit-2'] };
    case 'cadenceUp':
      return { pre: ['pre-cad-up'], now: ['cad-up', 'cad-up-2'] };
    case 'cadenceDown': {
      // "Slow down and press" is for slower legs under a load, not for a rest.
      const press = seg.effortStart >= WORK_EFFORT && seg.effortStart >= prev.effortEnd;
      return { pre: ['pre-cad-down'], now: press ? ['cad-down', 'cad-down-2'] : ['cad-down'] };
    }
    default:
      return null;
  }
}

/** The line for the hands of a block: with the change of position it comes with, or alone. */
function handLine(
  kind: CoachCue['kind'] | undefined,
  hands: Segment['hands'],
): HandLineId | undefined {
  if (hands === undefined) return undefined;
  const id =
    kind === undefined
      ? `hands-${hands}`
      : `pre-${kind === 'standUp' ? 'stand' : kind === 'sitDown' ? 'sit' : kind}-hands-${hands}`;
  return HAND_LINES.find((line) => line === id);
}

/** Smaller changes of resistance are only shown, except into hard work and out of it to easy. */
function isBigChange(from: number, to: number): boolean {
  return (
    Math.abs(to - from) >= BIG_STEP ||
    (from < HARD_EFFORT && to >= HARD_EFFORT) ||
    (from >= HARD_EFFORT && to <= EASY_EFFORT)
  );
}

/** More than `max` of these seconds within the window of the limits. */
function tooMany(secs: number[], max: number, windowSec = VOICE_WINDOW_SEC): boolean {
  const sorted = [...secs].sort((a, b) => a - b);
  return sorted.some((t, n) => (sorted[n + max] ?? Infinity) < t + windowSec);
}

/**
 * Gives every place its wording, in the order of the ride: the one not heard for the longest time.
 * Null when the limits of the single lines leave some place without one.
 */
function wordings(places: Option[], seed: number): Map<Option, VoiceLineId> | null {
  const said = new Map<VoiceLineId, number[]>();
  const justSaid = new Set<VoiceLineId>();
  const out = new Map<Option, VoiceLineId>();
  for (const place of [...places].sort((a, b) => a.atSec - b.atSec)) {
    const { ids, atSec } = place;
    let best: VoiceLineId | undefined;
    let bestAt = Infinity;
    for (let k = 0; k < ids.length; k++) {
      const id = ids[(k + seed) % ids.length]!;
      const times = said.get(id) ?? [];
      const lastAt = times.at(-1) ?? -Infinity;
      if (saidOnce(id) && times.length > 0) continue;
      if (atSec - lastAt < VOICE_SAME_GAP_SEC) continue;
      if (atSec - (times.at(-VOICE_SAME_MAX) ?? -Infinity) < VOICE_WINDOW_SEC) continue;
      if (ids.length > 1 && justSaid.has(id)) continue;
      if (best === undefined || lastAt < bestAt) [best, bestAt] = [id, lastAt];
    }
    if (best === undefined) return null;
    ids.forEach((id) => justSaid.delete(id));
    justSaid.add(best);
    said.set(best, [...(said.get(best) ?? []), atSec]);
    out.set(place, best);
  }
  return out;
}

const LONG_KINDS = ['warm', 'steady', 'rest', 'after', 'cool'];
/** A long line and the span of the ride in which it is true and may begin. */
type LongSpan = [id: VoiceLineId, from: number, to: number];

/** The calm moments of a ride and the long lines that are true in them. */
function longMoments(
  segments: Segment[],
  opts: VoicePlanOptions,
): { key: string; spans: LongSpan[] }[] {
  const last = segments[segments.length - 1]!;
  const total = last.startSec + last.durationSec;
  if (total < HALF_MIN_RIDE_SEC) return [];
  const out: { key: string; spans: LongSpan[] }[] = [];

  // Warm-up: the first minutes, as long as they are easy.
  let easyUntil = 0;
  while (easyUntil < LONG_WARM_SEC) {
    const seg = segments.findLast((s) => s.startSec <= easyUntil)!;
    const { effort } = intensityAt(seg, easyUntil - seg.startSec);
    if (seg.freeTest || positionOf(seg) !== 'seated' || effort > START_EASY_EFFORT) break;
    easyUntil += 5;
  }
  const firstHard = segments.find((s) => top(s) >= HARD_EFFORT);
  out.push({
    key: 'long:warm',
    spans: [
      // "The hard work comes later": there is some, and not in a moment.
      ...(firstHard
        ? [['long-warm-1', 20, Math.min(easyUntil, firstHard.startSec - 60)] satisfies LongSpan]
        : []),
      ['long-warm-2', 20, easyUntil],
      ['long-warm-3', 20, Math.min(easyUntil, total / 4)],
    ],
  });

  // Cool-down: the easy end of a ride that had work in it.
  let coolFrom = segments.length;
  while (coolFrom > 0 && top(segments[coolFrom - 1]!) <= START_EASY_EFFORT) coolFrom--;
  const cool = coolFrom > 0 ? segments[coolFrom] : undefined;
  if (cool) {
    const from = cool.startSec + RECOVER_AFTER_SEC;
    out.push({
      key: 'long:cool',
      spans: [
        ['long-cool-1', Math.max(from, total - 600), total - 180],
        ['long-cool-2', Math.max(from, total - 240), total],
        ['long-cool-3', Math.max(from, total - 120), total],
      ],
    });
  }

  const peak = Math.max(...segments.map(top));
  const lastPeak = segments.findLastIndex((s) => top(s) === peak);
  segments.forEach((seg, i) => {
    const prev = segments[i - 1];
    const next = segments[i + 1];
    const start = seg.startSec;
    const end = start + seg.durationSec;
    if (seg.freeTest || (seg.rep > 1 && seg.rep < seg.reps)) return;
    const from = start + RECOVER_AFTER_SEC;
    const isRest = seg.durationSec >= LONG_REST_SEC && top(seg) <= EASY_EFFORT;

    if (isRest && peak >= HARD_EFFORT && i === lastPeak + 1) {
      out.push({
        key: `long:after:${i}`,
        spans: [
          ['long-after-1', from, Math.min(from + 60, end)],
          ...(prev!.reps > 1
            ? [['long-after-2', from, Math.min(from + 60, end)] satisfies LongSpan]
            : []),
        ],
      });
    }
    if (isRest && prev && prev.effortEnd >= WORK_EFFORT) {
      if (!next || next.effortStart < WORK_EFFORT) return;
      out.push({
        key: `long:rest:${i}`,
        spans: [
          // "Back to work soon".
          ['long-rest-1', Math.max(from, end - SOON_SEC), Math.min(from + 60, end)],
          ['long-rest-2', from, Math.min(from + 60, end)],
          ...(opts.knob ? [['long-rest-3', from, from + 30] satisfies LongSpan] : []),
        ],
      });
      return;
    }
    const closing = cool !== undefined && i >= coolFrom && end > total - 600;
    const even = seg.kind === 'steady' && positionOf(seg) === 'seated';
    if (!even || seg.durationSec < LONG_STEADY_SEC || top(seg) >= HARD_EFFORT || closing) {
      return;
    }
    for (let t = Math.max(start + 60, LONG_WARM_SEC + 60), n = 0; t < end - 60; t += 600, n++) {
      const to = Math.min(t + 300, end - 60);
      out.push({
        key: `long:steady:${i}:${n}`,
        spans: [
          // "Find a pace": early in the block, and only where the screen does not set one.
          ...(n === 0 && seg.rpm === undefined && seg.effortStart > EASY_EFFORT
            ? [['long-steady-1', t, to] satisfies LongSpan]
            : []),
          ['long-steady-2', t, to],
          ...(opts.music ? [['long-steady-3', t, to] satisfies LongSpan] : []),
          ...(seg.effortStart >= WORK_EFFORT ? [['long-steady-4', t, to] satisfies LongSpan] : []),
          ['long-steady-5', t, to],
        ],
      });
    }
  });
  return out;
}

/**
 * The same moments with one wording each (two in turn for a hard effort, and for the end of one on a
 * trainer) and without the limit per kind of change: the measure of how much the voice may say.
 */
function plainly(all: Candidate[], seed: number): Candidate[] {
  let efforts = seed;
  let ends = seed;
  return all
    .filter((c) => c.priority !== 2)
    .map(({ priority, weight, key, options, change }) => {
      const hard = change === 'attack' ? efforts++ % 2 : 0;
      return {
        priority,
        weight,
        key,
        options: options
          .filter(({ ids }) => !/^pre-(add|ease)-trainer/.test(ids[0]!))
          .map(({ atSec, ids }) => {
            const end = ids[0] === 'ease-trainer' && ids.includes('recover-1') ? ends++ % 2 : 0;
            // Recovery lines counted at 12 s, where fewer of them have room.
            const at = priority === 3 ? atSec - 2 : atSec;
            return { atSec: at, ids: [end ? 'recover-1' : ids[hard]!] };
          }),
      };
    })
    .filter((c) => c.options.length > 0);
}

/** The whole spoken script of a ride: ascending, never over the beeps, within the limits. */
export function buildVoicePlan(source: Segment[], opts: VoicePlanOptions): VoiceLine[] {
  // An authored text has no recording: the voice says what the block itself changes.
  const segments = source.map((s): Segment => {
    const copy = { ...s };
    delete copy.cue;
    return copy;
  });
  const last = segments[segments.length - 1];
  if (!last) return [];
  const total = last.startSec + last.durationSec;
  const tips = opts.level === 'tips';
  const cues = { numericCadence: false };
  const screen = buildCuePlan(segments, {
    ...cues,
    ...(opts.silenceLastSec ? { silenceLastSec: opts.silenceLastSec } : {}),
  });
  const announced = new Map(screen.map((c) => [c.key, c.atSec]));

  const seed = opts.seed ?? 0;
  /** Changes of load so far; a trainer rider hears of them before and at the change in turn. */
  let loads = seed;
  const isHard = (s: Segment | undefined): s is Segment =>
    s !== undefined && s.effortStart >= HARD_EFFORT && s.effortEnd >= HARD_EFFORT;

  const all: Candidate[] = [];
  const add = (
    priority: Candidate['priority'],
    key: string,
    options: Option[],
    weight = 1,
    change?: Change,
  ): void => {
    if (options.length > 0)
      all.push({ priority, key, options, weight, ...(change ? { change } : {}) });
  };

  segments.forEach((seg, i) => {
    const prev = segments[i - 1];
    const next = segments[i + 1];
    const start = seg.startSec;
    const end = start + seg.durationSec;
    const now = start + TONE_SEC;
    // A series: the first and the last repetition are spoken, the ones between have their beeps.
    const repeated = seg.reps > 1 && seg.rep > 1;
    const middle = repeated && seg.rep < seg.reps;

    if (!prev && !seg.freeTest && seg.effortStart <= START_EASY_EFFORT) {
      const light = seg.effortStart <= EASY_EFFORT;
      const ids: VoiceLineId[] = ['start-2', 'start-3'];
      if (opts.knob) {
        if (light) ids.unshift('start-1');
      } else {
        if (light) ids.push('start-trainer-1');
        if (opts.trainer) ids.push('start-trainer-2');
      }
      add(0, 'start', [{ atSec: 1, ids }]);
    }

    if (repeated && seg.rep === seg.reps && prev && prev.rep !== seg.rep) {
      // Of a pair, "last one" is said only when there is room.
      // "This is the last one" of the ride's hard work, not just of one series.
      const series = segments.findIndex((s, k) => k > i && s.rep !== seg.rep);
      const more = series > 0 && segments.slice(series).some((s) => top(s) >= WORK_EFFORT);
      add(
        seg.reps > 2 ? 0 : 1,
        `last:${i}`,
        [{ atSec: now, ids: more ? ['last'] : ['last', 'last-2'] }],
        1,
        'last',
      );
    }

    let addSaid = false;
    if (prev && !repeated) {
      const cue = cueForTransition(prev, seg, cues);
      const load = seg.freeTest ? null : resistanceCommand(prev, seg, 0);
      const recovery =
        load === 'ease' && prev.effortEnd >= HARD_EFFORT && seg.effortStart <= EASY_EFFORT;
      const before = start - 10;
      // "Hard effort" only when it is one; a smaller jump is a change of resistance.
      // A new load matters more than the faster or slower legs that come with it.
      const loaded =
        load !== null && load !== 'hold' && isBigChange(prev.effortEnd, seg.effortStart);
      const legs = cue?.kind === 'cadenceUp' || cue?.kind === 'cadenceDown';
      const called =
        cue && !(legs && loaded) && (cue.kind !== 'attack' || seg.effortStart >= HARD_EFFORT)
          ? linesFor(cue, prev, seg)
          : null;
      const options: Option[] = [];
      const hands =
        opts.hands && seg.hands !== prev.hands && seg.durationSec >= HANDS_MIN_SEC
          ? seg.hands
          : undefined;
      if (called) {
        const pre = announced.get(`pre:${i - 1}`);
        // One line for both: "stand up" and "hands to the ends" would not fit one after the other.
        const both = handLine(cue?.kind, hands);
        if (pre !== undefined && both && opts.seconds[both] !== undefined) {
          options.push({ atSec: pre, ids: [both] });
        }
        if (pre !== undefined) options.push({ atSec: pre, ids: called.pre });
        options.push({ atSec: now, ids: called.now });
      } else if (loaded && load === 'add') {
        if (opts.knob) {
          const small = seg.effortStart - prev.effortEnd <= 1;
          options.push(
            { atSec: before, ids: ['pre-add', 'pre-add-2'] },
            { atSec: now, ids: small ? ['add-2', 'add-3'] : ['add-1', 'add-4'] },
          );
        } else {
          const samePace = Math.abs((seg.rpm ?? 0) - (prev.rpm ?? 0)) < 5;
          const ids: VoiceLineId[] = ['add-trainer', 'add-trainer-2'];
          if (seg.effortStart >= WORK_EFFORT) ids.push('add-trainer-3');
          if (samePace) ids.push('add-trainer-4');
          options.push(
            { atSec: before, ids: ['pre-add-trainer', 'pre-add-trainer-2'] },
            { atSec: now, ids },
          );
          if (loads++ % 2 === 1) options.reverse();
        }
      } else if (loaded && load === 'ease') {
        if (opts.knob) {
          const small = prev.effortEnd - seg.effortStart <= BIG_STEP;
          options.push(
            { atSec: before, ids: ['pre-ease', 'pre-ease-2'] },
            { atSec: now, ids: small ? ['ease', 'ease-2'] : ['ease'] },
          );
        } else {
          const ids: VoiceLineId[] = ['ease-trainer', 'ease-trainer-2'];
          if (opts.trainer) {
            ids.push('ease-trainer-3');
            options.push({ atSec: before, ids: ['pre-ease-trainer'] });
          }
          if (recovery) ids.push('recover-1');
          options.push({ atSec: now, ids });
          if (loads++ % 2 === 1) options.reverse();
        }
        // "Ten seconds. Hold on." announces the end of a hard block just as well.
        if (tips && recovery && isHard(prev)) options.unshift({ atSec: before, ids: ['push-1'] });
      }
      // Resistance goes before position and cadence; a change of both counts for both.
      const jump = loaded ? Math.abs(seg.effortStart - prev.effortEnd) + 1 : 0;
      addSaid = !called && loaded && load === 'add';
      const change = called ? cue?.kind : load === 'add' || load === 'ease' ? load : undefined;
      add(1, `change:${i}`, options, jump + (called ? 1 : 0), change);
      const alone = handLine(undefined, hands);
      if (!called && alone && opts.seconds[alone] !== undefined) {
        // The least of the changes: it is said only where no other line needs the time.
        add(1, `hands:${i}`, [{ atSec: now, ids: [alone] }], 0, 'hands');
      }
      if (
        recovery &&
        opts.knob &&
        seg.effortEnd <= EASY_EFFORT &&
        seg.durationSec >= RECOVER_MIN_SEC
      ) {
        const atSec = start + RECOVER_AFTER_SEC;
        const ids: VoiceLineId[] = ['recover-1', 'recover-4'];
        // "More work soon".
        if (next && next.effortStart >= WORK_EFFORT && seg.durationSec <= SOON_SEC) {
          ids.push('recover-3');
        }
        add(
          3,
          `recover:${i}`,
          [...(tips ? [{ atSec, ids: ['recover-2'] as const }] : []), { atSec, ids }],
          1,
          'recover',
        );
      }
    }

    // A ramp that climbs a lot is said once, where the climb begins; its steps are on the screen.
    if (!repeated && !addSaid && seg.effortEnd - seg.effortStart >= BIG_STEP) {
      const up = seg.steps?.find((step, k) => k > 0 && step.effort > seg.steps![k - 1]!.effort);
      const options: Option[] = [];
      if (!opts.knob) {
        // Entered from a harder block, the ramp is "harder" only once it passes that load.
        const from = prev?.ftpPctEnd ?? seg.ftpPctStart;
        const passed = Math.max(0, from - seg.ftpPctStart) / (seg.ftpPctEnd - seg.ftpPctStart);
        if (passed < 1) {
          options.push({
            atSec: now + passed * seg.durationSec,
            ids: ['add-trainer', 'add-trainer-2'],
          });
        }
      } else if (up && stepPreCue(seg, up.offsetSec - PRE_CUE_SEC)) {
        options.push({
          atSec: start + up.offsetSec - PRE_CUE_SEC,
          ids: ['pre-add', 'pre-add-2'],
        });
      } else options.push({ atSec: now, ids: ['add-1', 'add-4'] });
      add(1, `ramp:${i}`, options, BIG_STEP, 'add');
    }

    if (!tips || middle) return;
    const long = seg.durationSec >= PUSH_MIN_SEC;
    if (isHard(seg) && long) {
      if (!next || next.effortStart < seg.effortEnd) {
        const ids: VoiceLineId[] = ['push-2', 'push-5'];
        if (seg.effortStart === seg.effortEnd) ids.push('push-7');
        add(4, `push-2:${i}`, [{ atSec: end - 32, ids }]);
      }
      add(4, `push-3:${i}`, [{ atSec: start + seg.durationSec * 0.6, ids: ['push-3', 'push-6'] }]);
      if (seg.effortStart >= HARD_EFFORT + 1) {
        add(4, `push-4:${i}`, [{ atSec: start + seg.durationSec * 0.4, ids: ['push-4'] }]);
      }
    } else if (seg.durationSec >= FORM_MIN_SEC && positionOf(seg) === 'seated') {
      for (let t = FORM_MIN_SEC / 2; t < seg.durationSec; t += FORM_MIN_SEC) {
        add(4, `form:${i}:${t}`, [
          {
            atSec: start + t,
            ids: ['form-1', 'form-2', 'form-3', 'form-4', 'form-5', 'form-6'],
          },
        ]);
      }
    }
  });

  for (const { key, atSec, cue } of screen) {
    if (cue.kind === 'silenceAhead') add(0, key, [{ atSec, ids: ['silence'] }]);
    else if (cue.kind === 'closing' && tips) {
      add(4, key, [
        ...(cue.after === 'effort' ? [{ atSec, ids: ['hold-1', 'hold-3'] as const }] : []),
        { atSec, ids: ['hold-2', 'hold-4'] },
      ]);
    }
  }
  if (total >= HALF_MIN_RIDE_SEC) {
    add(
      0,
      'half',
      Array.from({ length: 7 }, (_, k) => ({
        atSec: total / 2 + k * 3,
        ids: ['half', 'half-2'] as const,
      })),
    );
  }
  if (tips) {
    longMoments(segments, opts).forEach(({ key, spans }, n) => {
      // There is room for one or two: which kind of moment goes first differs from ride to ride.
      const weight = 1 + ((LONG_KINDS.indexOf(key.split(':')[1]!) + seed) % LONG_KINDS.length);
      const turn = (seed + n) % spans.length;
      const options = [...spans.slice(turn), ...spans.slice(0, turn)].flatMap(([id, from, to]) =>
        Array.from({ length: Math.max(0, Math.floor((to - from) / 5) + 1) }, (_, k) => ({
          atSec: from + k * 5,
          ids: [id],
        })),
      );
      add(2, key, options, weight);
    });
  }

  // Which wording is said is settled at the end: every place keeps room for the longest one.
  const endOf = (o: Option): number =>
    o.atSec + Math.max(...o.ids.map((id) => opts.seconds[id] ?? 0));
  const clearOfBeeps = (o: Option): boolean =>
    segments.some(
      (s) =>
        o.atSec >= s.startSec + Math.min(TONE_SEC, s.durationSec) - 1e-6 &&
        endOf(o) <= s.startSec + s.durationSec - BEEPS_SEC,
    );
  const long = (o: Option): boolean => isLong(o.ids[0]!);
  /** A long line keeps clear of the next change, of the steps of a ramp and of the closing. */
  const calm = (o: Option): boolean => {
    const s = segments.findLast((x) => x.startSec <= o.atSec)!;
    const quiet = opts.silenceLastSec ? opts.silenceLastSec + PRE_LEAD_SEC : 0;
    return (
      endOf(o) <= s.startSec + s.durationSec - LONG_TAIL_SEC &&
      endOf(o) <= total - Math.max(LONG_END_SEC, quiet) &&
      !s.steps?.some(
        (step, k) =>
          k > 0 &&
          o.atSec < s.startSec + step.offsetSec + PRE_CUE_SEC &&
          endOf(o) > s.startSec + step.offsetSec - PRE_CUE_SEC - 1,
      )
    );
  };
  let longMax = 0;
  const longFits = (o: Option): boolean => {
    const others = chosen.filter(long);
    return (
      others.length < longMax &&
      others.every((c) => Math.abs(c.atSec - o.atSec) >= VOICE_LONG_GAP_SEC) &&
      calm(o)
    );
  };
  // A finisher has its own script; everything else keeps the usual distance from it.
  const own = finisherLines(segments, opts.seconds, seed);
  const lastOwn = own.at(-1);
  const ownFrom = own[0]?.atSec ?? Infinity;
  const ownUntil = lastOwn
    ? lastOwn.atSec + (opts.seconds[lastOwn.id] ?? 0) + VOICE_GAP_SEC
    : -Infinity;
  type Chosen = Option & { key: string; tip: boolean; change?: Change | undefined };
  let chosen: Chosen[] = [];
  const fits = (o: Option): boolean => {
    if (o.atSec < ownUntil && endOf(o) + VOICE_GAP_SEC > ownFrom) return false;
    if (!clearOfBeeps(o) || (long(o) && !longFits(o))) return false;
    if (
      chosen.some((c) => o.atSec < endOf(c) + VOICE_GAP_SEC && c.atSec < endOf(o) + VOICE_GAP_SEC)
    )
      return false;
    // One place of the limit is kept for the closing line.
    return !tooMany([...chosen.map((c) => c.atSec), o.atSec], VOICE_MAX_LINES - 1);
  };
  const calledEnough = ({ change }: Candidate, o: Option): boolean => {
    // "Ten seconds. Hold on." is a tip in the place of a call.
    if (change === undefined || saidOnce(o.ids[0]!)) return false;
    const secs = [...chosen.filter((c) => c.change === change).map((c) => c.atSec), o.atSec];
    const calls = callsOf(change);
    return tooMany(secs, calls, VOICE_SAME_GAP_SEC) || tooMany(secs, calls * VOICE_SAME_MAX);
  };
  const tipSaid = (o: Option): boolean =>
    saidOnce(o.ids[0]!) && chosen.some((c) => tipOf(c.ids[0]!) === tipOf(o.ids[0]!));
  const worded = (o: Option): boolean => wordings([...chosen, o], seed) !== null;
  // Limits go to the big changes first. Among equals, each next line goes to the one far from what
  // is said already, so a dense ride is led to its end.
  const apart = (c: Candidate): number =>
    Math.min(...chosen.map((l) => Math.abs(l.atSec - c.options[0]!.atSec)), SPREAD_SEC);
  const choose = (from: Candidate[], longs: number, lines: number): void => {
    chosen = [];
    longMax = longs;
    for (const priority of [0, 1, 2, 3, 4] as const) {
      const left = from.filter((c) => c.priority === priority);
      while (left.length > 0) {
        const scores = left.map((c) => c.weight * SPREAD_SEC * 2 + apart(c));
        const [c] = left.splice(scores.indexOf(Math.max(...scores)), 1);
        // A line said too often leaves its moment silent: the command does not stand in for it.
        // Once-per-ride lines that are used up are no such case: the change goes on without them.
        if (!c) break;
        const tip = priority === 2 || priority === 4;
        if (chosen.length >= lines) return;
        for (const o of c.options) {
          if (calledEnough(c, o)) break;
          if (tipSaid(o)) continue;
          if (!worded(o)) {
            if (o.ids.every(saidOnce)) continue;
            break;
          }
          if (!fits(o)) continue;
          chosen.push({
            ...o,
            key: c.key,
            tip,
            change: saidOnce(o.ids[0]!) ? undefined : c.change,
          });
          break;
        }
      }
    }
  };
  // More wordings must not mean more talk. The ride is planned first as a voice with one wording per
  // moment would speak: that many lines it gets. Long lines take up to half of the places of tips.
  choose(plainly(all, seed), 0, Infinity);
  const tipCount = chosen.filter((c) => c.tip).length;
  choose(all, Math.min(VOICE_LONG_MAX, Math.ceil(tipCount / 2)), chosen.length);
  const words = wordings(chosen, seed);
  return chosen
    .map((c): VoiceLine => ({ atSec: c.atSec, key: c.key, id: words!.get(c)! }))
    .concat(own)
    .sort((a, b) => a.atSec - b.atSec);
}

/** The closing line: after a hard last block the rider is told to spin easy, else it is over. */
export function finishLine(segments: Segment[], seed = 0): VoiceLineId {
  const last = segments[segments.length - 1];
  if (last && last.effortEnd > START_EASY_EFFORT) return 'finish-2';
  return seed % 2 === 0 ? 'finish-1' : 'finish-3';
}

/** The ride's clock was set back: the rider restarted a block (the engine sends no event). */
export function wentBack(beforeSec: number, nowSec: number): boolean {
  return nowSec < beforeSec - 0.05;
}

export interface VoiceGate {
  /**
   * The line to say now, if any. Call it with every state of the ride. `may` tells whether a line is
   * true right now (the trainer, the music); one that is not gives way to its neutral wording.
   */
  tick(
    state: EngineState,
    plan: VoiceLine[],
    may?: (id: VoiceLineId) => boolean,
  ): VoiceLineId | null;
  /** The rider jumped to another block, or back to the start of this one. */
  skipped(): void;
  /** The ride is over; the closing line, or null when the end was not ridden to. */
  finish(segments: Segment[], seed?: number): VoiceLineId | null;
}

/**
 * Holds the script to what really happens: quiet after a pause, a resume and a skip, late lines are
 * dropped, and the limits count the time ridden, so replaying a block does not talk twice as much.
 */
export function createVoiceGate(seconds: VoiceSeconds): VoiceGate {
  let status: EngineState['status'] | undefined;
  let elapsed = 0;
  let ridden = 0;
  let quietUntil = 0;
  let jumped = false;
  let everJumped = false;
  let lastKey: string | undefined;
  /** Ridden second at which each line began. */
  const said: { id: VoiceLineId; at: number }[] = [];
  let lastEnd = -Infinity;
  const once = new Set<string>();

  const allowed = (id: VoiceLineId): boolean => {
    if (FINISHER_IDS.has(id)) return ridden >= lastEnd;
    const recent = said.filter((l) => l.at > ridden - VOICE_WINDOW_SEC);
    const same = recent.filter((l) => l.id === id);
    return (
      ridden >= lastEnd + VOICE_GAP_SEC - LINE_WINDOW_SEC &&
      recent.length < VOICE_MAX_LINES &&
      same.length < VOICE_SAME_MAX &&
      same.every((l) => ridden >= l.at + VOICE_SAME_GAP_SEC - LINE_WINDOW_SEC) &&
      !(saidOnce(id) && once.has(tipOf(id))) &&
      !(isLong(id) && said.filter((l) => isLong(l.id)).length >= VOICE_LONG_MAX)
    );
  };
  const speak = (id: VoiceLineId): VoiceLineId => {
    if (!FINISHER_IDS.has(id)) said.push({ id, at: ridden });
    lastEnd = ridden + (seconds[id] ?? 0);
    if (saidOnce(id)) once.add(tipOf(id));
    return id;
  };

  return {
    tick(state, plan, may = () => true) {
      const t = state.workoutElapsedSec;
      if (state.status !== 'running') {
        status = state.status;
        return null;
      }
      ridden = state.riddenSec ?? t;
      // A ride opened again after a reload is paused at first, so it is quiet here too. More than
      // 2 s between two states is a throttled tab or a skip: what was due meanwhile is gone.
      const resumed = status === 'paused' || (status === undefined && t > 1);
      if (wentBack(elapsed, t)) lastKey = undefined; // the same block again: so are its lines
      if (resumed || jumped || t < elapsed || t - elapsed > 2) quietUntil = t + VOICE_QUIET_SEC;
      status = 'running';
      jumped = false;
      // Less ridden than the clock says: a part was skipped, maybe before the ride was opened again.
      if (ridden < t - SKIPPED_SEC) everJumped = true;
      elapsed = t;
      for (const line of plan) {
        if (line.atSec > t) return null;
        if (t >= line.atSec + LINE_WINDOW_SEC || line.key === lastKey) continue;
        const id = may(line.id) ? line.id : NEUTRAL[line.id];
        if (!id || (everJumped && PRAISE.has(id))) continue;
        if (line.atSec < quietUntil || !allowed(id)) continue;
        if (state.segmentRemainingSec < (seconds[id] ?? 0) + BEEPS_SEC - 0.1) continue;
        lastKey = line.key;
        return speak(id);
      }
      return null;
    },
    skipped() {
      jumped = true;
      everJumped = true;
      lastKey = undefined;
    },
    finish(segments, seed) {
      const last = segments[segments.length - 1];
      const total = last ? last.startSec + last.durationSec : 0;
      // "That went well" is not for a ride with parts skipped.
      const id = finishLine(segments, everJumped ? 0 : seed);
      if (jumped || total - elapsed > 2 || elapsed < quietUntil || !allowed(id)) return null;
      return speak(id);
    },
  };
}
