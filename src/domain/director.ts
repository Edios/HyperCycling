import { z } from 'zod';
import { BPM_MAX, BPM_MIN } from './bpm-match';
import type { PlannedCue } from './coach';
import type { Lang } from './lang';
import type { Segment } from './segments';
import type { Workout } from './workout';

/**
 * Director script: a ride told as data. One scene per song slot says what is on screen, how fast the
 * road goes, how the camera moves, which efforts are shown ahead and the few words the coach says.
 * The workout stays the only source of truth about effort: a script points at its blocks and never
 * says how hard they are. Compiled once per ride against the segments really ridden (a longer
 * warm-up moves everything after it), then read every frame without allocating.
 */
export const DIRECTOR_FORMAT = 'hc-director/1';

/** Comfort limits: the picture may never go past them, whatever a script says. */
export const MAX_ROLL_DEG = 8;
export const MAX_FOV_DELTA = 14;
export const MIN_SPEED = 3;
export const MAX_SPEED = 48;
export const MAX_CUE_WORDS = 6;
/** An effort is announced this many bars before it starts. */
export const LEAD_BARS_MIN = 4;
export const LEAD_BARS_MAX = 16;
/** A change of speed is spread this long before and after its moment, seconds. */
export const SPEED_EASE_SEC = 1.5;
/** An announcement stays this long after its effort started (the gate passes by the camera). */
export const ANNOUNCE_TAIL_SEC = 2;

/**
 * A moment of a scene:
 * - `"9"` or `"9.3"`: bar, or bar.beat, of the scene's song (both counted from 1);
 * - `{ "block": id, "bars": -2 }`: that many bars from the start of a workout block (default 0);
 *   in a repeat, `"rep": 2` is the block's second time (default the first);
 * - `{ "sec": 12 }`: seconds from the start of the scene, for a song without a steady beat.
 */
export type Moment = string | { block: string; rep?: number; bars?: number } | { sec: number };

/** Where the camera is, relative to its place behind the rider. */
export interface Shot {
  /** World units above (or below) the usual height. */
  height: number;
  /** World units to the right. */
  side: number;
  /** World units up at the point the camera looks at. */
  lookUp: number;
  /** Degrees added to the field of view. */
  fov: number;
  /** Degrees; at most MAX_ROLL_DEG either way. */
  roll: number;
}

/**
 * From `at` the camera takes `bars` bars to get to a new shot (what is left out is 0) and stays.
 * 0 bars is a cut, only at the start of a scene: there the ride begins or a veil hides it.
 */
export type CameraMove = Partial<Shot> & { at: Moment; bars: number };

/** `gate`: something to ride through at the start of the effort. `road`: marks on the road itself. */
export const ANNOUNCE_KINDS = ['gate', 'road'] as const;
export type AnnounceKind = (typeof ANNOUNCE_KINDS)[number];

export interface DirectorScene {
  id: string;
  /** Index of the song slot the scene belongs to; it lasts until the next scene's slot. */
  slot: number;
  look: string;
  bpm: number;
  beatsPerBar?: number;
  /** Seconds from the start of the scene to the first bar line. */
  downbeatSec?: number;
  /** Speed of the road (world units per second) from each moment on. */
  speed: { at: Moment; to: number }[];
  camera?: CameraMove[];
  /** Efforts seen before they start: `leadBars` ahead of `block`. */
  announce?: { block: string; rep?: number; as: AnnounceKind; leadBars: number }[];
  /** Coach texts, at most MAX_CUE_WORDS words. */
  cues?: { at: Moment; text: Record<Lang, string> }[];
}

export interface DirectorScript {
  format: typeof DIRECTOR_FORMAT;
  /** The Experience it directs. */
  experience: string;
  scenes: DirectorScene[];
}

const repSchema = z.number().int().min(1).max(50).optional();
const momentSchema = z.union([
  z.string().regex(/^[1-9]\d*(\.[1-9])?$/, 'a moment is "bar" or "bar.beat", counted from 1'),
  z.strictObject({
    block: z.string().min(1),
    rep: repSchema,
    bars: z.number().min(-32).max(64).optional(),
  }),
  z.strictObject({ sec: z.number().min(0) }),
]);

const words = (s: string): number => s.trim().split(/\s+/).length;
const cueText = z
  .string()
  .trim()
  .min(1)
  .max(48)
  .refine((s) => words(s) <= MAX_CUE_WORDS, `a coach text has at most ${MAX_CUE_WORDS} words`);

const sceneSchema = z.strictObject({
  id: z.string().min(1),
  slot: z.number().int().min(0),
  look: z.string().min(1),
  bpm: z.number().min(BPM_MIN).max(BPM_MAX),
  beatsPerBar: z.number().int().min(2).max(8).optional(),
  downbeatSec: z.number().min(0).max(30).optional(),
  speed: z
    .array(z.strictObject({ at: momentSchema, to: z.number().min(MIN_SPEED).max(MAX_SPEED) }))
    .min(1),
  camera: z
    .array(
      z.strictObject({
        at: momentSchema,
        bars: z.union([z.literal(0), z.number().min(0.5).max(64)]),
        height: z.number().min(-2).max(14).optional(),
        side: z.number().min(-3).max(3).optional(),
        lookUp: z.number().min(-4).max(4).optional(),
        fov: z.number().min(-10).max(MAX_FOV_DELTA).optional(),
        roll: z.number().min(-MAX_ROLL_DEG).max(MAX_ROLL_DEG).optional(),
      }),
    )
    .optional(),
  announce: z
    .array(
      z.strictObject({
        block: z.string().min(1),
        rep: repSchema,
        as: z.enum(ANNOUNCE_KINDS),
        leadBars: z.number().min(LEAD_BARS_MIN).max(LEAD_BARS_MAX),
      }),
    )
    .optional(),
  cues: z
    .array(z.strictObject({ at: momentSchema, text: z.strictObject({ pl: cueText, en: cueText }) }))
    .optional(),
});

export const directorScriptSchema = z
  .strictObject({
    format: z.literal(DIRECTOR_FORMAT),
    experience: z.string().min(1),
    scenes: z.array(sceneSchema).min(1).max(32),
  })
  .refine((s) => s.scenes.every((x, i) => i === 0 || x.slot > (s.scenes[i - 1]?.slot ?? -1)), {
    message: 'scenes must be in the order of their slots, one per slot',
    path: ['scenes'],
  })
  .refine((s) => s.scenes[0]?.slot === 0, {
    message: 'the first scene must start with the ride',
    path: ['scenes'],
  }) as unknown as z.ZodType<DirectorScript>;

export interface PlanScene {
  id: string;
  startSec: number;
  endSec: number;
  look: string;
  /** Length of a beat, seconds. */
  beatSec: number;
  bpm: number;
  /** Ride second of the first bar line. */
  downbeatAt: number;
}

export interface PlanAnnounce {
  kind: AnnounceKind;
  /** Ride second from which it can be seen, and the start of the effort. */
  fromSec: number;
  atSec: number;
  /** Effort of the announced block, 1..10 (from the workout). */
  effort: Segment['effortStart'];
}

interface PlanMove {
  startSec: number;
  endSec: number;
  from: Shot;
  to: Shot;
}

/** A script laid out on one ride. */
export interface DirectorPlan {
  scenes: readonly PlanScene[];
  moves: readonly PlanMove[];
  announces: readonly PlanAnnounce[];
  cues: readonly { atSec: number; text: Record<Lang, string> }[];
  /** Speed of the road at a ride second. */
  speedAt(t: number): number;
  /** Road covered since the start of the ride, world units. */
  distanceAt(t: number): number;
}

/** Problems found while a script was laid out: the author's test wants none, a ride skips the item. */
export interface CompiledDirector {
  plan: DirectorPlan;
  problems: string[];
}

export const newShot = (): Shot => ({ height: 0, side: 0, lookUp: 0, fov: 0, roll: 0 });
const smooth = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

// Caps all three Float64 buffers together at about 7 MB, including the prefix sum.
const MAX_ROAD_SAMPLES = 300_000;

/** The camera's shot at ride second `t`, written into `out`. */
export function shotAt(moves: readonly PlanMove[], t: number, out: Shot): Shot {
  let move: PlanMove | undefined;
  for (let i = 0; i < moves.length && moves[i]!.startSec <= t; i++) move = moves[i];
  if (!move) {
    out.height = out.side = out.lookUp = out.fov = out.roll = 0;
    return out;
  }
  const { from, to } = move;
  const length = move.endSec - move.startSec;
  const k = length > 0 ? smooth((t - move.startSec) / length) : 1;
  out.height = from.height + (to.height - from.height) * k;
  out.side = from.side + (to.side - from.side) * k;
  out.lookUp = from.lookUp + (to.lookUp - from.lookUp) * k;
  out.fov = clamp(from.fov + (to.fov - from.fov) * k, -MAX_FOV_DELTA, MAX_FOV_DELTA);
  out.roll = clamp(from.roll + (to.roll - from.roll) * k, -MAX_ROLL_DEG, MAX_ROLL_DEG);
  return out;
}

/** The effort being announced at ride second `t`, if any. */
export function announceAt(
  announces: readonly PlanAnnounce[],
  t: number,
): PlanAnnounce | undefined {
  for (const a of announces) if (t >= a.fromSec && t < a.atSec + ANNOUNCE_TAIL_SEC) return a;
  return undefined;
}

/** The scene at ride second `t` (the first one before the ride, the last one after it). */
export function sceneAt(scenes: readonly PlanScene[], t: number): PlanScene | undefined {
  let scene = scenes[0];
  for (let i = 1; i < scenes.length && scenes[i]!.startSec <= t; i++) scene = scenes[i];
  return scene;
}

/** Speed steps -> eased speed and the distance covered, sampled often enough for a straight line. */
function layRoad(
  keys: readonly { t: number; v: number }[],
  totalSec: number,
  problems: string[],
): Pick<DirectorPlan, 'speedAt' | 'distanceAt'> {
  const HZ = 20;
  const n = Math.ceil((totalSec + 1) * HZ) + 1;
  if (!(n >= 2 && n <= MAX_ROAD_SAMPLES)) {
    problems.push('road timeline exceeds the sample budget; using constant speed');
    const speed = keys[0]?.v ?? MIN_SPEED;
    const endSec = Number.isFinite(totalSec) ? Math.max(0, totalSec) : 0;
    return { speedAt: () => speed, distanceAt: (t) => speed * clamp(t, 0, endSec) };
  }
  const half = Math.round(SPEED_EASE_SEC * HZ);
  const sum = new Float64Array(n + 1);
  for (let i = 0, k = 0; i < n; i++) {
    while (k + 1 < keys.length && keys[k + 1]!.t <= i / HZ) k++;
    sum[i + 1] = sum[i]! + (keys[k]?.v ?? MIN_SPEED);
  }
  const speed = new Float64Array(n);
  const dist = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - half);
    const b = Math.min(n, i + half + 1);
    speed[i] = (sum[b]! - sum[a]!) / (b - a);
    if (i > 0) dist[i] = dist[i - 1]! + (speed[i]! + speed[i - 1]!) / 2 / HZ;
  }
  const read = (arr: Float64Array, t: number): number => {
    const x = clamp(t * HZ, 0, n - 1.001);
    const i = Math.floor(x);
    return arr[i]! + (arr[i + 1]! - arr[i]!) * (x - i);
  };
  return { speedAt: (t) => read(speed, t), distanceAt: (t) => read(dist, t) };
}

/** Lays a script out on the segments of a ride. */
export function compileDirector(
  script: DirectorScript,
  workout: Pick<Workout, 'songs'>,
  segments: readonly Segment[],
): CompiledDirector {
  const problems: string[] = [];
  /** Every time a block is ridden, in order (more than one inside a repeat). */
  const blocks = new Map<string, Segment[]>();
  for (const s of segments) {
    const times = blocks.get(s.blockId);
    if (times) times.push(s);
    else blocks.set(s.blockId, [s]);
  }
  const segOf = (block: string, rep = 1): Segment | undefined => blocks.get(block)?.[rep - 1];
  const last = segments[segments.length - 1];
  const totalSec = last ? last.startSec + last.durationSec : 0;

  const placed: { scene: DirectorScene; startSec: number }[] = [];
  for (const scene of script.scenes) {
    const song = workout.songs?.[scene.slot];
    const first = song ? segOf(song.firstBlockId) : undefined;
    if (first) placed.push({ scene, startSec: first.startSec });
    else problems.push(`${scene.id}: the ride has no song slot ${scene.slot}`);
  }

  const scenes: PlanScene[] = [];
  const moves: PlanMove[] = [];
  const announces: PlanAnnounce[] = [];
  const cues: { atSec: number; text: Record<Lang, string> }[] = [];
  const speeds: { t: number; v: number }[] = [];

  placed.forEach(({ scene, startSec }, i) => {
    const endSec = placed[i + 1]?.startSec ?? totalSec;
    const beatSec = 60 / scene.bpm;
    const beatsPerBar = scene.beatsPerBar ?? 4;
    const barSec = beatSec * beatsPerBar;
    const downbeatAt = startSec + (scene.downbeatSec ?? 0);
    scenes.push({
      id: scene.id,
      startSec,
      endSec,
      look: scene.look,
      beatSec,
      bpm: scene.bpm,
      downbeatAt,
    });
    /** Ride second of a moment; undefined (and a problem) when it is not inside this scene. */
    const at = (m: Moment, what: string): number | undefined => {
      let t: number;
      if (typeof m === 'string') {
        const [bar = 1, beat = 1] = m.split('.').map(Number);
        if (beat > beatsPerBar) {
          problems.push(`${scene.id}: ${what} at ${m} is past the end of the bar`);
          return undefined;
        }
        t = downbeatAt + (bar - 1) * barSec + (beat - 1) * beatSec;
        // bar 1 starts the scene, also when the song itself comes in a little later
        if (m === '1') t = startSec;
      } else if ('sec' in m) t = startSec + m.sec;
      else {
        const seg = segOf(m.block, m.rep);
        if (!seg) {
          const rep = m.rep ? ` (time ${m.rep})` : '';
          problems.push(`${scene.id}: ${what} points at an unknown block ${m.block}${rep}`);
          return undefined;
        }
        t = seg.startSec + (m.bars ?? 0) * barSec;
      }
      if (t >= startSec - 1e-6 && t < endSec) return t;
      problems.push(`${scene.id}: ${what} at ${JSON.stringify(m)} is outside the scene`);
      return undefined;
    };

    scene.speed.forEach((k, j) => {
      const t = at(k.at, 'speed');
      if (t === undefined) return;
      const prev = speeds[speeds.length - 1];
      if (j === 0 && t > startSec) problems.push(`${scene.id}: no speed at the start of the scene`);
      if (prev && t <= prev.t) problems.push(`${scene.id}: speeds must be in time order`);
      else speeds.push({ t, v: k.to });
    });
    for (const m of scene.camera ?? []) {
      const t = at(m.at, 'camera move');
      if (t === undefined) continue;
      const prev = moves[moves.length - 1];
      if (prev && t < prev.endSec - 1e-6) {
        problems.push(`${scene.id}: a camera move starts before the last one is over`);
        if (t <= prev.startSec) continue;
      }
      if (m.bars === 0 && t > startSec) {
        problems.push(`${scene.id}: the camera may cut only at the start of the scene`);
        continue;
      }
      const { at: _at, bars, ...to } = m;
      void _at;
      moves.push({
        startSec: t,
        endSec: t + bars * barSec,
        // from wherever the camera is then, so it never jumps
        from: shotAt(moves, t, newShot()),
        to: { ...newShot(), ...to },
      });
    }
    for (const a of scene.announce ?? []) {
      const where = { block: a.block, ...(a.rep ? { rep: a.rep } : {}) };
      const t = at(where, 'announcement');
      const seg = segOf(a.block, a.rep);
      if (t === undefined || !seg) continue;
      const fromSec = Math.max(startSec, t - a.leadBars * barSec);
      if (t - fromSec < LEAD_BARS_MIN * barSec) {
        problems.push(`${scene.id}: ${a.block} is announced under ${LEAD_BARS_MIN} bars ahead`);
      }
      const prev = announces[announces.length - 1];
      if (prev && fromSec < prev.atSec + ANNOUNCE_TAIL_SEC) {
        problems.push(`${scene.id}: ${a.block} is announced before the last one is over`);
        continue;
      }
      announces.push({ kind: a.as, fromSec, atSec: t, effort: seg.effortStart });
    }
    for (const c of scene.cues ?? []) {
      const t = at(c.at, 'coach text');
      if (t !== undefined) cues.push({ atSec: t, text: c.text });
    }
  });
  cues.sort((a, b) => a.atSec - b.atSec);
  return {
    plan: { scenes, moves, announces, cues, ...layRoad(speeds, totalSec, problems) },
    problems,
  };
}

/** The coach texts of a script as the ride's announcements, in one language. */
export function directorCuePlan(plan: DirectorPlan, lang: Lang): PlannedCue[] {
  return plan.cues.map((c, i) => ({
    atSec: c.atSec,
    key: `director:${i}`,
    cue: { kind: 'custom', text: c.text[lang] },
  }));
}
