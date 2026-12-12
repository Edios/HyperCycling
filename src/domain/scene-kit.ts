import { z } from 'zod';
import { SECTION_KINDS, type SectionKind } from './choreography';
import type { CameraRig } from './camera-rig';
import type { RoadVariant } from './living-road';
import type { MusicClock } from './music-clock';

/**
 * Scene Kit, phase 1: one-off MOMENTS of a chapter (a song) and TRANSITIONS between chapters, as
 * data in an Experience. A moment fires on a part of the song (the first drop, the second chorus)
 * when the song has a cue sheet and the music clock runs, else on the start of a block, else at a
 * second of the chapter. Each one
 * becomes a few numbers per frame (`SceneFx`) that the Scenes world turns into light, camera and
 * pace. Pure and deterministic: the same ride second always gives the same picture.
 *
 * Safety (owner rules): nothing flashes (every effect rises and falls over at least half a
 * second, far below 3 flashes a second); reduced motion turns the camera and pace effects off.
 */

/**
 * - `ignite`: the scene lights up (pattern, strips, edge glow), then settles.
 * - `lift`: the camera rises above the road and comes back (a fly-over).
 * - `glow`: a soft wash of the look's horizon light over the whole view.
 * - `calm`: the scenery slows down almost to a still and the pulse rests.
 */
export const MOMENT_EFFECTS = ['ignite', 'lift', 'glow', 'calm'] as const;
export type MomentEffect = (typeof MOMENT_EFFECTS)[number];

/**
 * How one chapter hands over to the next: `wash` = the gate and the light wash (default),
 * `dark` = a dip to night and back, `rise` = the camera rises and the new world appears below,
 * `portal` = the picture closes into a ring of light and opens on the new world,
 * `break` = the picture breaks into dust cells that settle into the new world.
 */
export const TRANSITIONS = ['wash', 'dark', 'rise', 'portal', 'break'] as const;
export type Transition = (typeof TRANSITIONS)[number];

export interface ThemeMoment {
  effect: MomentEffect;
  /** Song part that fires it (needs the song's cue sheet and the music clock). */
  part?: SectionKind;
  /** Which one of those parts in the song, 1 = the first (default). */
  nth?: number;
  /** Block whose start fires it when the part cannot be heard (no sheet, clock off). */
  block?: string;
  /** Else: seconds after the chapter starts (e.g. half way through the song). */
  at?: number;
  /** How long it lasts, seconds (default per effect). */
  sec?: number;
}

/** What a frame gets from the moments and transitions, each 0..1. */
export interface SceneFx {
  ignite: number;
  lift: number;
  glow: number;
  calm: number;
  dark: number;
  /** Cover of the portal and the dust break, 0..1 (1 = the cut is fully hidden). */
  portal: number;
  dust: number;
}

export const NO_FX: Readonly<SceneFx> = {
  ignite: 0,
  lift: 0,
  glow: 0,
  calm: 0,
  dark: 0,
  portal: 0,
  dust: 0,
};

/** Default length of each effect, seconds. */
export const MOMENT_SEC: Readonly<Record<MomentEffect, number>> = {
  ignite: 6,
  lift: 8,
  glow: 6,
  calm: 10,
};
/** Rise and fall of a moment, seconds (never a flash). */
export const MOMENT_ATTACK_SEC = 0.8;
export const MOMENT_RELEASE_SEC = 1.6;
/** Full length of a transition, centred on the chapter start, seconds. */
/** (`dark` is wider than the light wash of a scene change, 5 s, so the wash never shows through.) */
export const TRANSITION_SEC: Readonly<Record<Transition, number>> = {
  wash: 0,
  dark: 6,
  rise: 6,
  portal: 6,
  break: 6,
};

export const themeMomentSchema = z
  .object({
    effect: z.enum(MOMENT_EFFECTS),
    part: z.enum(SECTION_KINDS).optional(),
    nth: z.number().int().min(1).max(16).optional(),
    block: z.string().min(1).optional(),
    at: z.number().min(0).max(1800).optional(),
    sec: z.number().min(1).max(60).optional(),
  })
  .refine((m) => m.part !== undefined || m.block !== undefined || m.at !== undefined, {
    message: 'a moment needs a part of the song, a block or a time in the chapter',
  });

/** A chapter as the world sees it (Experience chapter resolved to ride seconds). */
export interface FxChapter {
  startSec: number;
  moments?: readonly ThemeMoment[];
  transition?: Transition;
  /** Camera rig of the chapter (SK3). */
  camera?: CameraRig;
  /** Look of the living road in the chapter (SK0). */
  road?: RoadVariant;
}

export interface FxInput {
  chapters: readonly FxChapter[];
  workoutSec: number;
  /** Ride second where a block first starts; undefined = not in this ride. */
  blockStart(blockId: string): number | undefined;
  /** The music clock of the song playing (cue sheet + flag); absent = blocks fire the moments. */
  music?: MusicClock | undefined;
}

const smooth01 = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/** 0 → 1 over the attack, holds, 1 → 0 over the release; 0 outside [0, sec]. */
export function momentEnvelope(elapsed: number, sec: number): number {
  if (elapsed < 0 || elapsed > sec) return 0;
  const attack = Math.min(MOMENT_ATTACK_SEC, sec / 2);
  const release = Math.min(MOMENT_RELEASE_SEC, sec / 2);
  return Math.min(smooth01(elapsed / attack), smooth01((sec - elapsed) / release));
}

/** A smooth bump over a window centred on 0: 0 at its edges, 1 in the middle. */
function bump(t: number, width: number): number {
  if (width <= 0 || Math.abs(t) >= width / 2) return 0;
  return smooth01(1 - Math.abs(t) / (width / 2));
}

/** Seconds since moment `m` fired in this frame; undefined = it is not running. */
function elapsedOf(m: ThemeMoment, input: FxInput, chapterStart: number): number | undefined {
  const music = input.music;
  if (music && m.part) {
    // the song is heard: only its part fires the moment (no double start from the block)
    return music.section === m.part && music.sectionNth === (m.nth ?? 1)
      ? music.sectionSec
      : undefined;
  }
  if (m.block) {
    const at = input.blockStart(m.block);
    if (at !== undefined && at >= chapterStart) return input.workoutSec - at;
  }
  return m.at !== undefined ? input.workoutSec - (chapterStart + m.at) : undefined;
}

/**
 * The effects at `input.workoutSec`. Pass `out` to reuse one object frame after frame (the world
 * does: nothing is allocated per frame); without it a new one is returned.
 */
export function sceneFxAt(input: FxInput, out?: SceneFx): SceneFx {
  const fx: SceneFx = out ?? { ...NO_FX };
  fx.ignite = 0;
  fx.lift = 0;
  fx.glow = 0;
  fx.calm = 0;
  fx.dark = 0;
  fx.portal = 0;
  fx.dust = 0;
  const t = input.workoutSec;
  const chapters = input.chapters;
  let cur = -1;
  for (let i = 0; i < chapters.length; i++) {
    if ((chapters[i]?.startSec ?? Infinity) <= t) cur = i;
  }
  const chapter = chapters[cur];
  if (chapter) {
    for (const m of chapter.moments ?? []) {
      const elapsed = elapsedOf(m, input, chapter.startSec);
      if (elapsed === undefined) continue;
      const v = momentEnvelope(elapsed, m.sec ?? MOMENT_SEC[m.effect]);
      fx[m.effect] = Math.max(fx[m.effect], v);
    }
  }
  // a transition straddles the start of its chapter: look at the chapters around `t`
  applyTransition(fx, chapters[cur], cur, t);
  applyTransition(fx, chapters[cur + 1], cur + 1, t);
  return fx;
}

function applyTransition(fx: SceneFx, c: FxChapter | undefined, index: number, t: number): void {
  if (!c || index === 0 || !c.transition || c.transition === 'wash') return;
  const v = bump(t - c.startSec, TRANSITION_SEC[c.transition]);
  if (c.transition === 'dark') fx.dark = Math.max(fx.dark, v);
  else if (c.transition === 'portal') fx.portal = Math.max(fx.portal, v);
  else if (c.transition === 'break') fx.dust = Math.max(fx.dust, v);
  else {
    fx.lift = Math.max(fx.lift, v);
    fx.glow = Math.max(fx.glow, v * 0.6);
  }
}
