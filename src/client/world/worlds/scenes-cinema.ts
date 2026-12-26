import type { CinemaLook } from './cinema-picture';

/**
 * The Cinematic picture (cinema-picture.ts) of Neon Grid, look by look: lines that glow, a wet road
 * that mirrors the lights, mist lit in the colour of the look. Colours stay off the zone hues, like
 * the looks themselves (scenes-themes.ts), so the road edge keeps carrying the zone colour.
 */
export interface NeonCinemaLook extends CinemaLook {
  /** Light the lines of the ground and of the constructions give off, on top of their colour. */
  lines: number;
}

const look = (l: Partial<NeonCinemaLook>): NeonCinemaLook => ({
  haze: 0.007,
  hazeFalloff: 0.09,
  hazeColor: '#0e4a66',
  sunColor: '#7fdcf5',
  rays: 0.25,
  bloom: 0.6,
  sunPower: 1.5,
  dust: 0.35,
  wind: 0.5,
  saturation: 1.1,
  contrast: 0.2,
  shadow: '#1a2a78',
  lines: 1,
  ...l,
});

/** By the name of the look (scenes-themes.ts). */
export const NEON_CINEMA_LOOKS: Readonly<Record<string, NeonCinemaLook>> = {
  'grid-wake': look({ haze: 0.005, bloom: 0.7, lines: 1.3 }),
  'light-lanes': look({
    haze: 0.004,
    hazeColor: '#0f6a58',
    sunColor: '#7fffe0',
    shadow: '#0f4a5a',
  }),
  arches: look({ hazeColor: '#2a48c0', sunColor: '#a9bcff', shadow: '#1a2a90' }),
  surge: look({ hazeColor: '#5a2ac8', sunColor: '#d0b0ff', dust: 0.5, shadow: '#3a1a90' }),
  'summit-scan': look({
    haze: 0.005,
    hazeColor: '#5f8fe0',
    sunColor: '#e8f6ff',
    rays: 0.4,
    bloom: 0.4,
    sunPower: 0.35,
    dust: 0.6,
    wind: 1.5,
    lines: 0.35,
  }),
  overdrive: look({
    haze: 0.005,
    hazeColor: '#5a30d0',
    sunColor: '#c8f4ff',
    rays: 0.4,
    bloom: 0.4,
    sunPower: 0.2,
    dust: 0.7,
    wind: 2,
    lines: 0.4,
    shadow: '#3a1a90',
  }),
  afterglow: look({
    haze: 0.004,
    hazeColor: '#0f4258',
    sunColor: '#4f86a8',
    rays: 0.3,
    bloom: 0.7,
    sunPower: 1,
    dust: 0.5,
    wind: 0.25,
    lines: 1.2,
  }),
};

/** The look of a chapter; scenes outside the theme get the plain one. */
export const neonCinemaLook = (name: string | undefined): NeonCinemaLook =>
  (name === undefined ? undefined : NEON_CINEMA_LOOKS[name]) ?? DEFAULT_LOOK;
const DEFAULT_LOOK = look({});
