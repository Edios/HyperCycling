import type { SectionKind } from './choreography';
import { z } from 'zod';
import { MAX_PULSE_HZ, pulseBeats, type MusicClock } from './music-clock';

/**
 * Scene Kit SK0, the living road: the road itself follows the music and the effort.
 * - Its width breathes: swells a bar apart roll toward the rider and reach them on each bar line.
 * - Its surface takes a little of the look's colour as the music gets more intense (the edge keeps
 *   the zone colour, so the zone stays readable).
 * - On a chorus or a drop, light bars cross the road and reach the rider exactly on the beat.
 * With a song's cue sheet (music clock) it follows the song's beat, bar and part; without one it
 * follows the block's target cadence (one pedal stroke = one beat) and the effort. Pure.
 */

/** How intense each part of a song is, 0..1. */
export const PART_ENERGY: Readonly<Record<SectionKind, number>> = {
  intro: 0.25,
  verse: 0.45,
  build: 0.65,
  chorus: 0.85,
  drop: 1,
  break: 0.2,
  outro: 0.2,
};

/**
 * Looks of the living road (what colours and what shape the light bars take):
 * - `classic`: the look's own line colour, straight bars.
 * - `palette`: a colour per part of the song (cool blue intro, teal verse, violet build, cyan
 *   chorus, pale violet drop), straight bars.
 * - `aurora`: the colour drifts through teal, blue and violet, a little further on every bar.
 * - `chevron`: bars bent into forward-pointing V shapes, in the palette colours.
 * None uses the zone hues (yellow, orange, red): those stay on the road edge.
 */
export const ROAD_VARIANTS = ['classic', 'palette', 'aurora', 'chevron'] as const;
export type RoadVariant = (typeof ROAD_VARIANTS)[number];

/** An unknown look (a newer file in an older app) is no look: the chapter keeps `classic`. */
export const roadVariantSchema = z.enum(ROAD_VARIANTS).optional().catch(undefined);

/** Which layers of the living road are on (the /dev preview switches them one by one). */
export interface RoadLayers {
  width: boolean;
  colour: boolean;
  bars: boolean;
  /** Preview only: play as if this part of a song were on. */
  part?: SectionKind;
  /** Preview only: a look of the road for every chapter (else the chapter's own, else `classic`). */
  variant?: RoadVariant;
}

export const ALL_LAYERS: Readonly<RoadLayers> = { width: true, colour: true, bars: true };

export interface RoadInput {
  layers: RoadLayers;
  /** The look of the road now (the chapter's, unless the preview forces one); default `classic`. */
  variant?: RoadVariant | undefined;
  music?: MusicClock | undefined;
  workoutSec: number;
  /** Target cadence of the block (a beat without a song). */
  rpm: number;
  /** Effort 0..1 (effort / 10). */
  effort: number;
  reducedMotion?: boolean;
}

export interface RoadState {
  /** 0..1: the part's energy with a song, else the effort's. */
  energy: number;
  /** Width swing as a share of the half width (0 = straight edges). */
  widthAmp: number;
  /** Where the bar is, in bars (the fraction is the position inside the bar). */
  barPhase: number;
  /** Seconds of one bar. */
  barSec: number;
  /** Seconds of one beat. */
  beatSec: number;
  /** Seconds until the next beat. */
  nextBeatSec: number;
  /** Index of the next beat inside its bar (0 = the bar line). */
  nextBeatInBar: number;
  beatsPerBar: number;
  /** Light bars every this many beats (0 = no bars). */
  barsEvery: number;
  /** Share of the look's colour on the road surface, 0..1. */
  tint: number;
  variant: RoadVariant;
  /** 0 = the look's own line colour, 1 = the accent colour below (sRGB 0..1). */
  accentMix: number;
  accentR: number;
  accentG: number;
  accentB: number;
}

/** Widest swing of the road width (share of the half width): 3.9..6.9 for a 5.4 half width. */
export const MAX_WIDTH_AMP = 0.28;
/** Bars only when it is this intense without a song (a hard block). */
export const BARS_EFFORT = 0.75;
/** Strongest tint of the road surface (the looks with their own colours go 1.6 times as far). */
export const MAX_TINT = 0.12;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/**
 * The state of the road for one frame. Pass `out` to reuse one object frame after frame (the world
 * does: nothing is allocated per frame); without it a new one is returned.
 */
export function roadStateAt(input: RoadInput, out?: RoadState): RoadState {
  const { layers, music } = input;
  const effort = clamp01(input.effort);
  const forced = layers.part;
  let energy: number;
  let beatSec: number;
  let beatsPerBar: number;
  let beatPos: number; // beats since the first bar line, with the fraction
  let part: SectionKind | undefined;
  if (music) {
    beatSec = 60 / music.bpm;
    beatsPerBar = music.beatsPerBar;
    beatPos = music.beat + music.beatPhase;
    part = forced ?? music.section;
    energy = part ? PART_ENERGY[part] : 0.3;
  } else {
    // no song to follow: one pedal stroke is one beat, four make a bar
    const rpm = input.rpm > 0 ? input.rpm : 85;
    beatSec = 60 / rpm;
    beatsPerBar = 4;
    beatPos = input.workoutSec / beatSec;
    part = forced;
    energy = part ? PART_ENERGY[part] : effort;
  }
  // effort lifts a quiet part a little and calms a loud one on an easy block
  energy = clamp01(0.75 * energy + 0.25 * effort);
  const beat = Math.floor(beatPos);
  const phase = beatPos - beat;
  const nextBeat = beat + 1;
  const loud = part === 'chorus' || part === 'drop';
  const wanted =
    !layers.bars || input.reducedMotion
      ? 0
      : part === 'drop'
        ? 1
        : part === 'chorus'
          ? 2
          : !part && energy >= BARS_EFFORT
            ? 2
            : 0;
  // never more than MAX_PULSE_HZ bars a second (the beat-pulse limit): a fast song skips beats
  const barsEvery = wanted === 0 ? 0 : Math.max(wanted, pulseBeats(60 / beatSec, beatsPerBar));
  const state = out ?? { ...BLANK };
  state.energy = energy;
  state.widthAmp =
    layers.width && !input.reducedMotion
      ? MAX_WIDTH_AMP * (0.25 + 0.75 * energy) * (loud ? 1 : 0.8)
      : 0;
  state.barPhase = beatPos / beatsPerBar;
  state.barSec = beatSec * beatsPerBar;
  state.beatSec = beatSec;
  state.nextBeatSec = (1 - phase) * beatSec;
  state.nextBeatInBar = ((nextBeat % beatsPerBar) + beatsPerBar) % beatsPerBar;
  state.beatsPerBar = beatsPerBar;
  state.barsEvery = barsEvery;
  state.variant = input.variant ?? 'classic';
  // the looks with their own colours show it on the road surface a bit more
  state.tint = layers.colour ? MAX_TINT * energy * (state.variant === 'classic' ? 1 : 1.6) : 0;
  writeAccent(state, part, energy);
  return state;
}

/** sRGB colour of each part in the `palette` and `chevron` looks. */
const PART_RGB: Readonly<Record<SectionKind, readonly [number, number, number]>> = {
  intro: [0.29, 0.49, 1],
  verse: [0.18, 0.77, 0.71],
  build: [0.54, 0.36, 1],
  chorus: [0.37, 0.9, 1],
  drop: [0.72, 0.55, 1],
  break: [0.23, 0.35, 0.55],
  outro: [0.29, 0.49, 1],
};

/** Hue (degrees) at saturation .85, lightness .62 to sRGB, into `state`. */
function hueToAccent(state: RoadState, hue: number): void {
  const c = (1 - Math.abs(2 * 0.62 - 1)) * 0.85;
  const h = (((hue % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((h % 2) - 1));
  const m = 0.62 - c / 2;
  const [r, g, b] =
    h < 1
      ? [c, x, 0]
      : h < 2
        ? [x, c, 0]
        : h < 3
          ? [0, c, x]
          : h < 4
            ? [0, x, c]
            : h < 5
              ? [x, 0, c]
              : [c, 0, x];
  state.accentR = (r ?? 0) + m;
  state.accentG = (g ?? 0) + m;
  state.accentB = (b ?? 0) + m;
}

function writeAccent(state: RoadState, part: SectionKind | undefined, energy: number): void {
  if (state.variant === 'classic') {
    state.accentMix = 0;
    return;
  }
  state.accentMix = 1;
  if (state.variant === 'aurora') {
    // teal (165) → blue (225) → violet (285) and back, over eight bars
    hueToAccent(state, 225 + 60 * Math.sin((2 * Math.PI * state.barPhase) / 8));
    return;
  }
  // without a song the effort picks a part: easy = verse, hard = chorus
  const p = PART_RGB[part ?? (energy >= BARS_EFFORT ? 'chorus' : 'verse')];
  state.accentR = p[0];
  state.accentG = p[1];
  state.accentB = p[2];
}

const BLANK: RoadState = {
  variant: 'classic',
  accentMix: 0,
  accentR: 1,
  accentG: 1,
  accentB: 1,
  energy: 0,
  widthAmp: 0,
  barPhase: 0,
  barSec: 2,
  beatSec: 0.5,
  nextBeatSec: 0.5,
  nextBeatInBar: 0,
  beatsPerBar: 4,
  barsEvery: 0,
  tint: 0,
};

/** Light bars never come faster than this many a second (the same cap as the beat pulse). */
export const MAX_BARS_HZ = MAX_PULSE_HZ;

/** Shortest distance between two swells, world units (a slow ride still shows a wave). */
const MIN_WAVELENGTH = 18;

/**
 * Half width of the road `depth` units ahead: swells a bar apart, the nearest one at the rider
 * exactly on each bar line (`speed` = units per second).
 */
export function roadHalfAt(depth: number, s: RoadState, base: number, speed: number): number {
  if (s.widthAmp <= 0) return base;
  const wavelength = Math.max(MIN_WAVELENGTH, speed * s.barSec);
  const u = depth / wavelength + s.barPhase;
  return base * (1 + s.widthAmp * Math.cos(2 * Math.PI * u));
}

/**
 * Depths of the light bars ahead: one per `barsEvery` beats (counted from the bar line), each
 * reaching the rider (depth 0) exactly on its beat. Writes into `out`, returns how many.
 */
export function lightBarDepths(
  s: RoadState,
  speed: number,
  maxDepth: number,
  out: Float32Array,
): number {
  if (s.barsEvery <= 0 || speed <= 0.5) return 0;
  if (
    !Number.isSafeInteger(s.nextBeatInBar) ||
    !Number.isFinite(s.nextBeatSec) ||
    !Number.isFinite(s.beatSec) ||
    s.beatSec <= 0
  ) {
    return 0;
  }
  let n = 0;
  // Supported meters have at most eight beats per bar and always light the downbeat.
  for (let k = 0; k < out.length * 8 && n < out.length; k++) {
    const inBar = (s.nextBeatInBar + k) % s.beatsPerBar;
    const d = speed * (s.nextBeatSec + k * s.beatSec);
    if (!Number.isFinite(d) || d > maxDepth) break;
    if (inBar % s.barsEvery !== 0) continue;
    out[n++] = d;
  }
  return n;
}
