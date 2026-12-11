import type { SectionKind } from './choreography';
import type { MusicClock } from './music-clock';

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

/** Which layers of the living road are on (the /dev preview switches them one by one). */
export interface RoadLayers {
  width: boolean;
  colour: boolean;
  bars: boolean;
  /** Preview only: play as if this part of a song were on. */
  part?: SectionKind;
}

export const ALL_LAYERS: Readonly<RoadLayers> = { width: true, colour: true, bars: true };

export interface RoadInput {
  layers: RoadLayers;
  music?: MusicClock;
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
}

/** Widest swing of the road width (share of the half width): 3.9..6.9 for a 5.4 half width. */
export const MAX_WIDTH_AMP = 0.28;
/** Bars only when it is this intense without a song (a hard block). */
export const BARS_EFFORT = 0.75;
/** Strongest tint of the road surface. */
export const MAX_TINT = 0.12;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export function roadStateAt(input: RoadInput): RoadState {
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
  const barsEvery =
    !layers.bars || input.reducedMotion
      ? 0
      : part === 'drop'
        ? 1
        : part === 'chorus'
          ? 2
          : !part && energy >= BARS_EFFORT
            ? 2
            : 0;
  return {
    energy,
    widthAmp:
      layers.width && !input.reducedMotion
        ? MAX_WIDTH_AMP * (0.25 + 0.75 * energy) * (loud ? 1 : 0.8)
        : 0,
    barPhase: beatPos / beatsPerBar,
    barSec: beatSec * beatsPerBar,
    beatSec,
    nextBeatSec: (1 - phase) * beatSec,
    nextBeatInBar: ((nextBeat % beatsPerBar) + beatsPerBar) % beatsPerBar,
    beatsPerBar,
    barsEvery,
    tint: layers.colour ? MAX_TINT * energy : 0,
  };
}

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
  let n = 0;
  for (let k = 0; n < out.length; k++) {
    const inBar = (s.nextBeatInBar + k) % s.beatsPerBar;
    const d = speed * (s.nextBeatSec + k * s.beatSec);
    if (d > maxDepth) break;
    if (inBar % s.barsEvery !== 0) continue;
    out[n++] = d;
  }
  return n;
}
