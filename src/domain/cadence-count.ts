import {
  BEEPS_SEC,
  TONE_SEC,
  VOICE_QUIET_SEC,
  wentBack,
  type VoiceLine,
  type VoiceLineId,
  type VoiceSeconds,
} from './coach-voice';
import { isFinisherRound } from './finisher';
import type { EngineState } from './session-engine';
import type { Segment } from './segments';

/**
 * Cadence counting: at a big change of cadence the coach counts ("one, two, one, two") at the pace
 * of the new target. A part of the tips. Here is decided when it counts and what is said at which
 * moment; the player only starts the recordings at the given times.
 */

export const COUNT_RPMS = [60, 65, 70, 75, 80, 85, 90, 95, 100, 105, 110, 115] as const;

const numbered = <P extends string>(name: P, count: number): `${P}-${number}`[] =>
  Array.from({ length: count }, (_, i) => `${name}-${i + 1}` as const);
export const COUNT_LEADS = numbered('count-lead', 5);
export const COUNT_ENDS = numbered('count-end', 3);
export const COUNT_WORDS = [numbered('count-one', 3), numbered('count-two', 3)] as const;
export type CountClipId = `count-${'rpm' | 'lead' | 'one' | 'two' | 'end'}-${number}`;
export const COUNT_CLIPS: readonly CountClipId[] = [
  ...COUNT_LEADS,
  ...COUNT_WORDS.flat(),
  ...COUNT_ENDS,
  ...COUNT_RPMS.map((rpm) => `count-rpm-${rpm}` as const),
];

/** The number is said only when it is recorded; it is never rounded. */
export const numberClip = (rpm: number): CountClipId | undefined =>
  (COUNT_RPMS as readonly number[]).includes(rpm) ? `count-rpm-${rpm}` : undefined;

/** A change of target this big is counted in. */
export const COUNT_DELTA_RPM = 15;
/** Between the starts of two counts, in time ridden. */
export const COUNT_GAP_SEC = 210;
/** The whole phrase: what it aims at, and what it never exceeds. */
export const COUNT_AIM_SEC = 8;
export const COUNT_MAX_SEC = 9.5;
/** Outside of this nobody can follow a count (or it takes too long). */
const SLOWEST_RPM = 40;
const FASTEST_RPM = 130;
/** Up to this cadence every half turn of the cranks has its word, above it every full turn. */
const HALF_TURNS_UP_TO_RPM = 80;
const MIN_WORDS = 6;
/** Pause after the number, and between the lead-in and the first beat. */
const PAUSE_SEC = 0.2;

/** Room beside another line. */
const LINE_PAD_SEC = 0.6;
/** A count waits this long for its moment at the latest. */
const WINDOW_SEC = 2;

export interface PlannedCount {
  /** Workout-clock second at which it starts. */
  atSec: number;
  rpm: number;
}

export interface CountPlanOptions {
  seconds: VoiceSeconds;
  /** Closing silence of the music that plays in this ride. */
  silenceLastSec?: number;
}

/**
 * Every place of the ride where a count fits between the lines of the voice. It says the same as
 * "faster legs" at the change, so it takes the place of that; any other line goes first.
 */
export function buildCountPlan(
  segments: readonly Segment[],
  lines: readonly VoiceLine[],
  { seconds, silenceLastSec = 0 }: CountPlanOptions,
): PlannedCount[] {
  const last = segments.at(-1);
  const musicEnd = last ? last.startSec + last.durationSec - silenceLastSec : 0;
  return segments.flatMap((seg, i): PlannedCount[] => {
    const before = segments[i - 1]?.rpm;
    const { rpm, startSec } = seg;
    if (before === undefined || rpm === undefined || seg.freeTest) return [];
    // The rounds of a Tabata have their own calls, and no room for more.
    if (isFinisherRound(seg)) return [];
    if (Math.abs(rpm - before) < COUNT_DELTA_RPM) return [];
    if (rpm < SLOWEST_RPM || rpm > FASTEST_RPM) return [];

    const others = lines.filter((l) => !(isCadenceCall(l.id) && atChange(l, startSec)));
    const first = others.find((l) => atChange(l, startSec));
    const atSec = first
      ? first.atSec + (seconds[first.id] ?? 0) + LINE_PAD_SEC
      : startSec + TONE_SEC;
    const end = atSec + COUNT_MAX_SEC;
    if (end > startSec + seg.durationSec - BEEPS_SEC || end > musicEnd) return [];
    const taken = others.some(
      (l) => l !== first && l.atSec < end + LINE_PAD_SEC && l.atSec + (seconds[l.id] ?? 0) > atSec,
    );
    return taken ? [] : [{ atSec, rpm }];
  });
}

const isCadenceCall = (id: VoiceLineId): boolean => id.startsWith('cad-');
const atChange = (l: VoiceLine, startSec: number): boolean =>
  l.atSec >= startSec && l.atSec < startSec + 1;

export interface CountGate {
  /**
   * The count to start now, if any. Call it with every state of the ride; `free` is false while a
   * line is being said, `lines` is the script of the voice.
   */
  tick(
    state: EngineState,
    plan: readonly PlannedCount[],
    lines: readonly VoiceLine[],
    free: boolean,
  ): PlannedCount | null;
  /** The count really began. */
  started(): void;
  /** The rider jumped to another block. */
  skipped(): void;
}

/** Quiet after a pause and a skip like the voice itself, and far enough from the last count. */
export function createCountGate(): CountGate {
  let running: boolean | undefined;
  let elapsed = 0;
  let ridden = 0;
  let quietUntil = 0;
  let jumped = false;
  let lastAt = -Infinity;
  return {
    tick(state, plan, lines, free) {
      const t = state.workoutElapsedSec;
      if (state.status !== 'running') {
        running = false;
        return null;
      }
      const resumed = running === false && t > 1;
      const reopened = running === undefined && t > 1;
      if (resumed || reopened || jumped || wentBack(elapsed, t) || t - elapsed > 2) {
        quietUntil = t + VOICE_QUIET_SEC;
      }
      running = true;
      jumped = false;
      elapsed = t;
      ridden = state.riddenSec ?? t;
      if (!free || ridden < lastAt + COUNT_GAP_SEC) return null;
      const due = plan.find((c) => t >= c.atSec && t < c.atSec + WINDOW_SEC);
      if (!due || due.atSec < quietUntil) return null;
      // A late start must still end before the beeps and before the next line.
      const end = t + COUNT_MAX_SEC;
      if (state.segmentRemainingSec < COUNT_MAX_SEC + BEEPS_SEC - 0.1) {
        return null;
      }
      return lines.some((l) => l.atSec > due.atSec + 0.05 && l.atSec < end) ? null : due;
    },
    started() {
      lastAt = ridden;
    },
    skipped() {
      jumped = true;
    },
  };
}

/** Seconds between two words. */
export const beatSec = (rpm: number): number => (rpm <= HALF_TURNS_UP_TO_RPM ? 30 : 60) / rpm;

/** One recording: its length, and how long after its start the word is heard. */
export interface CountClip {
  durationSec: number;
  onsetSec: number;
}
export interface ScheduledClip {
  id: CountClipId;
  /** Start of the recording, in seconds from the start of the phrase. */
  atSec: number;
}

/** Picks one of `ids`, never the one it gave last time for the same list. */
export type ClipPicker = (ids: readonly CountClipId[]) => CountClipId;

export function createClipPicker(random: () => number = Math.random): ClipPicker {
  const previous = new Map<string, CountClipId>();
  return (ids) => {
    const key = ids[0]!;
    const from = ids.length > 1 ? ids.filter((id) => id !== previous.get(key)) : ids;
    const id = from[Math.min(from.length - 1, Math.floor(random() * from.length))]!;
    previous.set(key, id);
    return id;
  };
}

/**
 * The phrase: number, lead-in, counting, ending. The words are placed by the moment they are heard,
 * not by the start of their files, so the beats are even; the ending falls on the beat after them.
 */
export function scheduleCount(
  rpm: number,
  clips: (id: CountClipId) => CountClip,
  pick: ClipPicker,
): ScheduledClip[] {
  const beat = beatSec(rpm);
  const lead = pick(COUNT_LEADS);
  const ending = pick(COUNT_ENDS);
  const outro = clips(ending).durationSec - clips(ending).onsetSec;
  const intro = (number: CountClipId | undefined): number =>
    (number ? clips(number).durationSec + PAUSE_SEC : 0) + clips(lead).durationSec + PAUSE_SEC;
  /** Pairs of words, so that it always ends on "two". */
  const wordsFor = (sec: number): number =>
    Math.max(MIN_WORDS, 2 * Math.round((COUNT_AIM_SEC - sec) / beat / 2));

  let number = numberClip(rpm);
  if (number && intro(number) + wordsFor(intro(number) + outro) * beat + outro > COUNT_MAX_SEC) {
    number = undefined;
  }
  const head = intro(number);
  let words = wordsFor(head + outro);
  while (words > 2 && head + words * beat + outro > COUNT_MAX_SEC) words -= 2;

  const out: ScheduledClip[] = [];
  if (number) out.push({ id: number, atSec: 0 });
  out.push({ id: lead, atSec: number ? clips(number).durationSec + PAUSE_SEC : 0 });
  for (let i = 0; i < words; i++) {
    const id = pick(COUNT_WORDS[i % 2 === 0 ? 0 : 1]);
    out.push({ id, atSec: head + i * beat - clips(id).onsetSec });
  }
  out.push({ id: ending, atSec: head + words * beat - clips(ending).onsetSec });
  return out;
}

/** The word is heard once its loudness passes this share of its loudest part. */
const HEARD_SHARE = 0.3;
const FRAME_SEC = 0.01;
const HOP_SEC = 0.001;

/** Seconds from the start of a recording to the moment its first word is heard. */
export function measureOnset(samples: Float32Array, sampleRate: number): number {
  const frame = Math.max(1, Math.round(FRAME_SEC * sampleRate));
  const hop = Math.max(1, Math.round(HOP_SEC * sampleRate));
  const power: number[] = [];
  for (let from = 0; from + frame <= samples.length; from += hop) {
    let sum = 0;
    for (let i = from; i < from + frame; i++) sum += samples[i]! ** 2;
    power.push(sum);
  }
  const loudest = power.reduce((a, b) => Math.max(a, b), 0);
  if (loudest === 0) return 0;
  const at = power.findIndex((p) => p >= loudest * HEARD_SHARE ** 2);
  return (at * hop + frame / 2) / sampleRate;
}
