/**
 * The Desert world (Experience theme `desert`): one day from dawn to night, one section per part of
 * the ride. Pure data and timing; the three.js world draws them. Every section has its own road, its
 * own horizon and grass, and a few landmarks, each one different (no camels: the owner dropped them).
 */

export const DESERT_LOOKS = [
  'dawn',
  'caravan',
  'dunes',
  'oasis',
  'canyon',
  'storm',
  'sunset',
  'night',
] as const;
export type DesertLookId = (typeof DESERT_LOOKS)[number];

/** Surface of the road: each section has its own; dunes, canyon and sunset also mark the way. */
export type DesertRoad =
  'oldAsphalt' | 'trail' | 'sand' | 'planks' | 'slabs' | 'clay' | 'asphalt' | 'soft';
/** What stands on the horizon. */
export type DesertRange = 'none' | 'mountains' | 'mesas' | 'dunes';

/** Grass of a section; none = no grass at all. */
export interface DesertGrass {
  /** Share of the places where a clump may grow, 0..1. */
  amount: number;
  /** Height of an average tuft, world units. */
  height: number;
  root: string;
  tip: string;
}

export interface DesertLook {
  skyTop: string;
  skyMid: string;
  horizon: string;
  sand: string;
  sun: string;
  /** Sun height as a share of the view (0 = on the horizon). */
  sunHeight: number;
  light: number;
  /** Fog starts and ends at these distances (world units). */
  fogNear: number;
  fogFar: number;
  road: DesertRoad;
  range: DesertRange;
  grass: DesertGrass;
  /** Units between two landmarks beside the road (0 = none; they are drawn by the world). */
  landmarkEvery: number;
  /** Height of the side dunes (0 = flat). */
  dunes: number;
}

const look = (
  l: Partial<DesertLook> & Pick<DesertLook, 'skyTop' | 'skyMid' | 'horizon'>,
): DesertLook => ({
  sand: '#c98d52',
  sun: '#ffe0b0',
  sunHeight: 0.18,
  light: 1,
  fogNear: 55,
  fogFar: 230,
  road: 'trail',
  range: 'dunes',
  grass: { amount: 0.4, height: 0.8, root: '#6d4a26', tip: '#d8b468' },
  landmarkEvery: 72,
  dunes: 0.3,
  ...l,
});

export const DESERT: Readonly<Record<DesertLookId, DesertLook>> = {
  dawn: look({
    skyTop: '#1e2a52',
    skyMid: '#7a5a8a',
    horizon: '#f0a67a',
    sand: '#9a6a55',
    sun: '#ffc09a',
    sunHeight: 0.04,
    light: 0.75,
    road: 'oldAsphalt',
    range: 'mountains',
    grass: { amount: 0.55, height: 0.85, root: '#4c2f2c', tip: '#b8805a' },
  }),
  caravan: look({
    skyTop: '#3f7ab8',
    skyMid: '#8fc0d8',
    horizon: '#f4dcae',
    sand: '#d6a060',
    sunHeight: 0.34,
    range: 'mesas',
    grass: { amount: 0.75, height: 1, root: '#7a5a26', tip: '#d9b45c' },
  }),
  dunes: look({
    skyTop: '#2b4a86',
    skyMid: '#d98a66',
    horizon: '#ffd8a0',
    sand: '#d99448',
    sun: '#ffd09a',
    sunHeight: 0.2,
    road: 'sand',
    grass: { amount: 0.32, height: 0.85, root: '#7a4a1e', tip: '#dba85c' },
    landmarkEvery: 96,
    dunes: 1,
  }),
  oasis: look({
    skyTop: '#1d5c7a',
    skyMid: '#58b0a4',
    horizon: '#d8efc0',
    sand: '#d8ae72',
    sun: '#fff2d0',
    sunHeight: 0.3,
    road: 'planks',
    grass: { amount: 0.95, height: 1.25, root: '#1c4a2c', tip: '#93b04a' },
    landmarkEvery: 58,
    dunes: 0.1,
  }),
  canyon: look({
    skyTop: '#3a3a78',
    skyMid: '#d06a62',
    horizon: '#ffc88a',
    sand: '#c06a3e',
    sun: '#ffc89a',
    sunHeight: 0.16,
    road: 'slabs',
    range: 'none',
    grass: { amount: 0.3, height: 0.6, root: '#5a2c1a', tip: '#c08048' },
    landmarkEvery: 0,
    dunes: 0.12,
    fogFar: 200,
  }),
  storm: look({
    skyTop: '#3a2c22',
    skyMid: '#8a5c34',
    horizon: '#b97a45',
    sand: '#a9713d',
    sun: '#c89a60',
    sunHeight: 0.14,
    light: 0.6,
    fogNear: 25,
    fogFar: 170,
    road: 'clay',
    range: 'none',
    grass: { amount: 0.6, height: 1, root: '#3a2413', tip: '#b88a4c' },
    landmarkEvery: 80,
  }),
  sunset: look({
    skyTop: '#232a60',
    skyMid: '#a4506a',
    horizon: '#ffb06a',
    sand: '#b8744a',
    sun: '#ff9a5a',
    sunHeight: 0.06,
    light: 0.85,
    road: 'asphalt',
    range: 'mesas',
    grass: { amount: 0.45, height: 0.85, root: '#5a2a22', tip: '#c97a44' },
  }),
  night: look({
    skyTop: '#05071a',
    skyMid: '#101a3a',
    horizon: '#2a3660',
    sand: '#4c4866',
    sun: '#dfe6ff',
    sunHeight: 0.4,
    light: 0.35,
    road: 'soft',
    range: 'mountains',
    grass: { amount: 0.4, height: 0.8, root: '#12142a', tip: '#56628e' },
    fogNear: 45,
    fogFar: 180,
  }),
};

/** The section on screen and how thick the veil of a change is (0..1). */
export interface DesertNow {
  look: DesertLookId;
  veil: number;
}

/** Length of the soft veil that hides a change of section, seconds (centred on the change). */
export const VEIL_SEC = 2.4;

const isLook = (id: string): id is DesertLookId => (DESERT_LOOKS as readonly string[]).includes(id);

/**
 * The section at ride second `t`: the look of the last chapter that started (unknown looks and no
 * chapter at all are the dawn), and how thick the veil is (0 away from a change, 1 on it). The
 * world passes `out` to reuse one object frame after frame.
 */
export function desertAt(
  chapters: readonly { startSec: number; look: string }[],
  t: number,
  out: DesertNow = { look: 'dawn', veil: 0 },
): DesertNow {
  let current: DesertLookId = 'dawn';
  let veil = 0;
  for (let i = 0; i < chapters.length; i++) {
    const c = chapters[i]!;
    const id = isLook(c.look) ? c.look : 'dawn';
    if (c.startSec <= t) current = id;
    // the veil only where the picture really changes (not before the first chapter)
    if (i === 0) continue;
    const prev = chapters[i - 1]!.look;
    if (prev === c.look) continue;
    const u = 1 - Math.abs(t - c.startSec) / (VEIL_SEC / 2);
    if (u > veil) veil = u * u * (3 - 2 * u);
  }
  out.look = current;
  out.veil = veil;
  return out;
}

/** Chevrons in one group on the sand track: more for a harder effort (1..5). */
export function chevronsFor(effort: number): number {
  return Math.min(5, Math.max(1, Math.ceil(effort / 2)));
}

/**
 * How strong the storm should blow for an effort 1..10: far off and only breezy while it is easy,
 * at its worst in the hardest blocks. The sky is the only effort mark of the storm section.
 */
export function stormFor(effort: number): number {
  const u = Math.min(1, Math.max(0, (effort - 3) / 5));
  return 0.3 + 0.7 * u * u * (3 - 2 * u);
}

/** The lightning at a moment: how bright (0..1) and which strike it is (its place and shape). */
export interface Lightning {
  flash: number;
  strike: number;
}

/** One strike in every slot of this many seconds, at least STRIKE_GAP after the one before. */
const STRIKE_SLOT = 8;
const STRIKE_SPREAD = 4;
export const STRIKE_GAP = STRIKE_SLOT - STRIKE_SPREAD;

/**
 * Lightning at second `t` of the storm. A strike is a flash and one weaker echo, so there are never
 * more than two flashes in any second (three is the limit for sensitive eyes).
 */
export function lightningAt(t: number, out: Lightning = { flash: 0, strike: 0 }): Lightning {
  const slot = Math.max(0, Math.floor(t / STRIKE_SLOT));
  const h = Math.sin(slot * 78.233 + 4.1) * 43758.5453;
  const u = t - slot * STRIKE_SLOT - 1 - (h - Math.floor(h)) * STRIKE_SPREAD;
  const first = u < 0 ? 0 : Math.exp(-u * 8);
  const echo = u < 0.26 ? 0 : 0.6 * Math.exp(-(u - 0.26) * 6);
  const flash = Math.max(first, echo);
  out.flash = flash < 0.01 ? 0 : flash;
  out.strike = slot;
  return out;
}
