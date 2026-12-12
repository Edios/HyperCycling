/**
 * The Desert world (Experience theme `desert`): one day from dawn to night, one section per part of
 * the ride. Pure data and timing; the three.js world draws them. Dunes and canyon are built out in
 * the v4 style; the other sections are neutral for now (sky, sand, a plain sand track).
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

/** Surface of the road: each built section has its own, with its own way to show the effort. */
export type DesertRoad = 'track' | 'sand' | 'slabs';
/** What stands beside the road. */
export type DesertScenery = 'none' | 'dunes' | 'canyon';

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
  scenery: DesertScenery;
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
  road: 'track',
  scenery: 'none',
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
  }),
  caravan: look({
    skyTop: '#3f7ab8',
    skyMid: '#8fc0d8',
    horizon: '#f4dcae',
    sand: '#d6a060',
    sunHeight: 0.34,
  }),
  dunes: look({
    skyTop: '#2b4a86',
    skyMid: '#d98a66',
    horizon: '#ffd8a0',
    sand: '#d99448',
    sun: '#ffd09a',
    sunHeight: 0.2,
    road: 'sand',
    scenery: 'dunes',
    dunes: 1,
  }),
  oasis: look({
    skyTop: '#1d5c7a',
    skyMid: '#58b0a4',
    horizon: '#d8efc0',
    sand: '#d8ae72',
    sun: '#fff2d0',
    sunHeight: 0.3,
  }),
  canyon: look({
    skyTop: '#3a3a78',
    skyMid: '#d06a62',
    horizon: '#ffc88a',
    sand: '#c06a3e',
    sun: '#ffc89a',
    sunHeight: 0.16,
    road: 'slabs',
    scenery: 'canyon',
    dunes: 0.12,
    fogFar: 200,
  }),
  storm: look({
    skyTop: '#3a2c22',
    skyMid: '#8a5c34',
    horizon: '#c08a50',
    sand: '#a9713d',
    sun: '#c89a60',
    sunHeight: 0.14,
    light: 0.6,
    fogNear: 25,
    fogFar: 140,
  }),
  sunset: look({
    skyTop: '#232a60',
    skyMid: '#a4506a',
    horizon: '#ffb06a',
    sand: '#b8744a',
    sun: '#ff9a5a',
    sunHeight: 0.06,
    light: 0.85,
  }),
  night: look({
    skyTop: '#05071a',
    skyMid: '#101a3a',
    horizon: '#2a3660',
    sand: '#3a3448',
    sun: '#dfe6ff',
    sunHeight: 0.4,
    light: 0.35,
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
