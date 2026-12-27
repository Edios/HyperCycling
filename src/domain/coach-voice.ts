import {
  buildCuePlan,
  cueForTransition,
  PRE_CUE_SEC,
  resistanceCommand,
  stepPreCue,
  type CoachCue,
} from './coach';
import type { EngineState } from './session-engine';
import { positionOf, type Segment } from './segments';

/**
 * The spoken coach: which recorded line is said when. The moments and directions come from the
 * rules of coach.ts that also drive the screen, so the voice never says something else than the
 * HUD. It says less than the screen shows: at most one line per change, resistance only when it
 * changes a lot, room between lines, and the same line not again soon.
 */

export const VOICE_LINES = [
  'start-1',
  'start-2',
  'pre-attack-1',
  'pre-attack-2',
  'pre-stand',
  'pre-sit',
  'pre-cad-up',
  'pre-cad-down',
  'pre-add',
  'pre-ease',
  'attack-1',
  'attack-2',
  'stand',
  'sit',
  'cad-up',
  'cad-down',
  'add-1',
  'add-2',
  'ease',
  'add-trainer',
  'ease-trainer',
  'hold-1',
  'hold-2',
  'push-1',
  'push-2',
  'push-3',
  'push-4',
  'recover-1',
  'recover-2',
  'form-1',
  'half',
  'last',
  'silence',
  'finish-1',
  'finish-2',
] as const;
export type VoiceLineId = (typeof VOICE_LINES)[number];

export type VoiceLevel = 'commands' | 'tips';

/** Silence between the end of one line and the start of the next. */
export const VOICE_GAP_SEC = 20;
/** At most this many lines in any 45 minutes of riding, the closing line included. */
export const VOICE_MAX_LINES = 15;
export const VOICE_WINDOW_SEC = 45 * 60;
/** The same line again: this long after it at the earliest, and this often in the window. */
export const VOICE_SAME_GAP_SEC = 5 * 60;
export const VOICE_SAME_MAX = 3;
/** After a pause or a skip the voice stays quiet this long; lines due by then are dropped. */
export const VOICE_QUIET_SEC = 3;
/** The 3-2-1 beeps begin 3 s before a block ends: a line is over by then. */
const BEEPS_SEC = 3.2;
/** A line at a block change waits for the tone of the change. */
const TONE_SEC = 0.4;
/** A line is said this long after its time at the latest, then it is stale. */
const LINE_WINDOW_SEC = 1.5;

/** Effort from which a block is hard work, and up to which it is a recovery. */
const HARD_EFFORT = 7;
const EASY_EFFORT = 3;
const START_EASY_EFFORT = 4;
/** A change of resistance of this many levels of effort is worth saying. */
const BIG_STEP = 2;
const RECOVER_MIN_SEC = 45;
const RECOVER_AFTER_SEC = 12;
const HALF_MIN_RIDE_SEC = 600;
const PUSH_MIN_SEC = 120;
const FORM_MIN_SEC = 300;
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
  seconds: Readonly<Record<VoiceLineId, number>>;
  level: VoiceLevel;
  /** The rider turns a knob. Otherwise (a smart trainer) the load changes by itself. */
  knob: boolean;
  /** Closing silence of the music that plays in this ride; 0 or absent = none. */
  silenceLastSec?: number;
  /** Which of two wordings comes first; differs from ride to ride. */
  seed?: number;
}

interface Option {
  id: VoiceLineId;
  atSec: number;
}
interface Candidate {
  /** 0 = always first (start, last repetition, closing silence), 1 = change, 2 = extra, 3 = tip. */
  priority: 0 | 1 | 2 | 3;
  /** How much the change matters, in steps of effort. */
  weight: number;
  key: string;
  options: Option[];
}

/** Lines that are said once in a ride, whatever the rider replays. */
const ONCE: ReadonlySet<VoiceLineId> = new Set<VoiceLineId>([
  'start-1',
  'start-2',
  'half',
  'silence',
  'hold-1',
  'hold-2',
  'push-1',
  'push-2',
  'push-3',
  'push-4',
  'recover-2',
  'form-1',
]);

/** The announcement and the command of a change the coach calls on screen. */
function linesFor(
  cue: CoachCue,
  pick: (a: VoiceLineId, b: VoiceLineId) => VoiceLineId,
): { pre: VoiceLineId; now: VoiceLineId } | null {
  switch (cue.kind) {
    case 'attack':
      return { pre: pick('pre-attack-1', 'pre-attack-2'), now: pick('attack-1', 'attack-2') };
    case 'standUp':
      return { pre: 'pre-stand', now: 'stand' };
    case 'sitDown':
      return { pre: 'pre-sit', now: 'sit' };
    case 'cadenceUp':
      return { pre: 'pre-cad-up', now: 'cad-up' };
    case 'cadenceDown':
      return { pre: 'pre-cad-down', now: 'cad-down' };
    default:
      return null;
  }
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
function tooMany(secs: number[], max: number): boolean {
  const sorted = [...secs].sort((a, b) => a - b);
  return sorted.some((t, n) => (sorted[n + max] ?? Infinity) < t + VOICE_WINDOW_SEC);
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

  const turns = new Map<VoiceLineId, number>();
  const pick = (a: VoiceLineId, b: VoiceLineId): VoiceLineId => {
    const n = turns.get(a) ?? opts.seed ?? 0;
    turns.set(a, n + 1);
    return n % 2 === 0 ? a : b;
  };
  const isHard = (s: Segment | undefined): s is Segment =>
    s !== undefined && s.effortStart >= HARD_EFFORT && s.effortEnd >= HARD_EFFORT;

  const all: Candidate[] = [];
  const add = (
    priority: Candidate['priority'],
    key: string,
    options: Option[],
    weight = 1,
  ): void => {
    if (options.length > 0) all.push({ priority, key, options, weight });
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
      const light = opts.knob && seg.effortStart <= EASY_EFFORT;
      add(0, 'start', [{ atSec: 1, id: light ? pick('start-1', 'start-2') : 'start-2' }]);
    }

    if (repeated && seg.rep === seg.reps && prev && prev.rep !== seg.rep) {
      // Of a pair, "last one" is said only when there is room.
      add(seg.reps > 2 ? 0 : 1, `last:${i}`, [{ atSec: now, id: 'last' }]);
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
          ? linesFor(cue, pick)
          : null;
      const options: Option[] = [];
      if (called) {
        const pre = announced.get(`pre:${i - 1}`);
        if (pre !== undefined) options.push({ atSec: pre, id: called.pre });
        options.push({ atSec: now, id: called.now });
      } else if (loaded && load === 'add') {
        if (opts.knob) {
          const small = seg.effortStart - prev.effortEnd <= 1;
          options.push(
            { atSec: before, id: 'pre-add' },
            { atSec: now, id: small ? 'add-2' : 'add-1' },
          );
        } else options.push({ atSec: now, id: 'add-trainer' });
      } else if (loaded && load === 'ease') {
        // "Ten seconds. Hold on." announces the end of a hard block just as well.
        if (tips && recovery && isHard(prev)) options.push({ atSec: before, id: 'push-1' });
        if (opts.knob) {
          options.push({ atSec: before, id: 'pre-ease' }, { atSec: now, id: 'ease' });
        } else {
          options.push({
            atSec: now,
            id: recovery ? pick('ease-trainer', 'recover-1') : 'ease-trainer',
          });
        }
      }
      // Resistance goes before position and cadence; a change of both counts for both.
      const jump = loaded ? Math.abs(seg.effortStart - prev.effortEnd) + 1 : 0;
      addSaid = !called && loaded && load === 'add';
      add(1, `change:${i}`, options, jump + (called ? 1 : 0));
      if (
        recovery &&
        opts.knob &&
        seg.effortEnd <= EASY_EFFORT &&
        seg.durationSec >= RECOVER_MIN_SEC
      ) {
        add(2, `recover:${i}`, [
          ...(tips ? [{ atSec: start + RECOVER_AFTER_SEC, id: 'recover-2' as const }] : []),
          { atSec: start + RECOVER_AFTER_SEC, id: 'recover-1' },
        ]);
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
          options.push({ atSec: now + passed * seg.durationSec, id: 'add-trainer' });
        }
      } else if (up && stepPreCue(seg, up.offsetSec - PRE_CUE_SEC)) {
        options.push({ atSec: start + up.offsetSec - PRE_CUE_SEC, id: 'pre-add' });
      } else options.push({ atSec: now, id: 'add-1' });
      add(1, `ramp:${i}`, options, BIG_STEP);
    }

    if (!tips || middle) return;
    const long = seg.durationSec >= PUSH_MIN_SEC;
    if (isHard(seg) && long) {
      if (!next || next.effortStart < seg.effortEnd) {
        add(3, `push-2:${i}`, [{ atSec: end - 32, id: 'push-2' }]);
      }
      add(3, `push-3:${i}`, [{ atSec: start + seg.durationSec * 0.6, id: 'push-3' }]);
      if (seg.effortStart >= HARD_EFFORT + 1) {
        add(3, `push-4:${i}`, [{ atSec: start + seg.durationSec * 0.4, id: 'push-4' }]);
      }
    } else if (seg.durationSec >= FORM_MIN_SEC && positionOf(seg) === 'seated') {
      for (let t = FORM_MIN_SEC / 2; t < seg.durationSec; t += FORM_MIN_SEC) {
        add(3, `form:${i}:${t}`, [{ atSec: start + t, id: 'form-1' }]);
      }
    }
  });

  for (const { key, atSec, cue } of screen) {
    if (cue.kind === 'silenceAhead') add(0, key, [{ atSec, id: 'silence' }]);
    else if (cue.kind === 'closing' && tips) {
      add(3, key, [
        ...(cue.after === 'effort' ? [{ atSec, id: 'hold-1' as const }] : []),
        { atSec, id: 'hold-2' },
      ]);
    }
  }
  if (total >= HALF_MIN_RIDE_SEC) {
    add(
      0,
      'half',
      Array.from({ length: 7 }, (_, k) => ({ atSec: total / 2 + k * 3, id: 'half' as const })),
    );
  }

  const endOf = (l: Option): number => l.atSec + opts.seconds[l.id];
  const clearOfBeeps = (o: Option): boolean =>
    segments.some(
      (s) =>
        o.atSec >= s.startSec + Math.min(TONE_SEC, s.durationSec) - 1e-6 &&
        endOf(o) <= s.startSec + s.durationSec - BEEPS_SEC,
    );
  const chosen: VoiceLine[] = [];
  const usedUp = (o: Option): boolean => ONCE.has(o.id) && chosen.some((c) => c.id === o.id);
  const fits = (o: Option): boolean => {
    if (!clearOfBeeps(o)) return false;
    if (
      chosen.some((c) => o.atSec < endOf(c) + VOICE_GAP_SEC && c.atSec < endOf(o) + VOICE_GAP_SEC)
    )
      return false;
    // One place of the limit is kept for the closing line.
    return !tooMany([...chosen.map((c) => c.atSec), o.atSec], VOICE_MAX_LINES - 1);
  };
  const capped = (o: Option): boolean => {
    const same = chosen.filter((c) => c.id === o.id).map((c) => c.atSec);
    return (
      same.some((t) => Math.abs(t - o.atSec) < VOICE_SAME_GAP_SEC) ||
      tooMany([...same, o.atSec], VOICE_SAME_MAX)
    );
  };
  // Limits go to the big changes first. Among equals, each next line goes to the one far from what
  // is said already, so a dense ride is led to its end.
  const apart = (c: Candidate): number =>
    Math.min(...chosen.map((l) => Math.abs(l.atSec - c.options[0]!.atSec)), SPREAD_SEC);
  for (const priority of [0, 1, 2, 3] as const) {
    const left = all.filter((c) => c.priority === priority);
    while (left.length > 0) {
      const scores = left.map((c) => c.weight * SPREAD_SEC * 2 + apart(c));
      const [c] = left.splice(scores.indexOf(Math.max(...scores)), 1);
      // A line said too often leaves its moment silent: the command does not stand in for it.
      // A once-per-ride line that is used up is no such case: the change goes on without it.
      const o = c?.options.find((x) => !usedUp(x) && (capped(x) || fits(x)));
      if (c && o && !capped(o)) chosen.push({ ...o, key: c.key });
    }
  }
  return chosen.sort((a, b) => a.atSec - b.atSec);
}

/** The closing line: after a hard last block the rider is told to spin easy, else it is over. */
export function finishLine(segments: Segment[]): VoiceLineId {
  const last = segments[segments.length - 1];
  return last && last.effortEnd > START_EASY_EFFORT ? 'finish-2' : 'finish-1';
}

/** The ride's clock was set back: the rider restarted a block (the engine sends no event). */
export function wentBack(beforeSec: number, nowSec: number): boolean {
  return nowSec < beforeSec - 0.05;
}

export interface VoiceGate {
  /** The line to say now, if any. Call it with every state of the ride. */
  tick(state: EngineState, plan: VoiceLine[]): VoiceLineId | null;
  /** The rider jumped to another block, or back to the start of this one. */
  skipped(): void;
  /** The ride is over; the closing line, or null when the end was not ridden to. */
  finish(segments: Segment[]): VoiceLineId | null;
}

/**
 * Holds the script to what really happens: quiet after a pause, a resume and a skip, late lines are
 * dropped, and the limits count the time ridden, so replaying a block does not talk twice as much.
 */
export function createVoiceGate(seconds: Readonly<Record<VoiceLineId, number>>): VoiceGate {
  let status: EngineState['status'] | undefined;
  let elapsed = 0;
  let ridden = 0;
  let quietUntil = 0;
  let jumped = false;
  let lastKey: string | undefined;
  /** Ridden second at which each line began. */
  const said: { id: VoiceLineId; at: number }[] = [];
  let lastEnd = -Infinity;
  const once = new Set<VoiceLineId>();

  const allowed = (id: VoiceLineId): boolean => {
    const recent = said.filter((l) => l.at > ridden - VOICE_WINDOW_SEC);
    const same = recent.filter((l) => l.id === id);
    return (
      ridden >= lastEnd + VOICE_GAP_SEC - LINE_WINDOW_SEC &&
      recent.length < VOICE_MAX_LINES &&
      same.length < VOICE_SAME_MAX &&
      same.every((l) => ridden >= l.at + VOICE_SAME_GAP_SEC - LINE_WINDOW_SEC) &&
      !once.has(id)
    );
  };
  const speak = (id: VoiceLineId): VoiceLineId => {
    said.push({ id, at: ridden });
    lastEnd = ridden + seconds[id];
    if (ONCE.has(id)) once.add(id);
    return id;
  };

  return {
    tick(state, plan) {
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
      elapsed = t;
      for (const line of plan) {
        if (line.atSec > t) return null;
        if (t >= line.atSec + LINE_WINDOW_SEC || line.key === lastKey) continue;
        if (line.atSec < quietUntil || !allowed(line.id)) continue;
        if (state.segmentRemainingSec < seconds[line.id] + BEEPS_SEC - 0.1) continue;
        lastKey = line.key;
        return speak(line.id);
      }
      return null;
    },
    skipped() {
      jumped = true;
      lastKey = undefined;
    },
    finish(segments) {
      const last = segments[segments.length - 1];
      const total = last ? last.startSec + last.durationSec : 0;
      const id = finishLine(segments);
      if (jumped || total - elapsed > 2 || elapsed < quietUntil || !allowed(id)) return null;
      return speak(id);
    },
  };
}
