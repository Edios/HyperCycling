import type { DesertLookId } from '../../../domain/desert-world';
import type { CinemaLook } from './cinema-picture';

/** The Cinematic picture (cinema-picture.ts) of the Desert world, look by look. */

const look = (l: Partial<CinemaLook>): CinemaLook => ({
  haze: 0.03,
  hazeFalloff: 0.36,
  hazeColor: '#e8b98a',
  sunColor: '#ffd9a0',
  rays: 0.55,
  bloom: 0.55,
  sunPower: 5,
  dust: 0.5,
  wind: 1.2,
  saturation: 1.1,
  contrast: 0.22,
  shadow: '#2a3a78',
  ...l,
});

export const CINEMA_LOOKS: Readonly<Record<DesertLookId, CinemaLook>> = {
  dawn: look({ haze: 0.036, hazeColor: '#d99a8c', sunColor: '#ffb58a', rays: 0.6, dust: 0.35 }),
  caravan: look({ haze: 0.02, hazeColor: '#ecd2a6', rays: 0.35, saturation: 1.12 }),
  dunes: look({ haze: 0.03, hazeColor: '#eeb681', rays: 0.6, dust: 0.6, wind: 2.4 }),
  oasis: look({ haze: 0.026, hazeColor: '#bfe0c0', rays: 0.4, dust: 0.25, shadow: '#1d5a5a' }),
  canyon: look({ haze: 0.034, hazeColor: '#e39a6c', sunColor: '#ffc890', rays: 0.65, dust: 0.7 }),
  storm: look({
    // the storm brings its own dust (desert-storm)
    haze: 0.02,
    hazeFalloff: 0.3,
    hazeColor: '#a8743f',
    sunColor: '#d8a060',
    rays: 0.25,
    bloom: 0.35,
    dust: 1,
    wind: 14,
    saturation: 0.95,
  }),
  sunset: look({
    haze: 0.036,
    hazeColor: '#e08a5c',
    sunColor: '#ff9a55',
    rays: 0.75,
    bloom: 0.7,
    sunPower: 7,
    saturation: 1.15,
  }),
  night: look({
    haze: 0.03,
    hazeColor: '#26345e',
    sunColor: '#8fa4e0',
    rays: 0.2,
    bloom: 0.7,
    sunPower: 2.5,
    dust: 0.2,
    contrast: 0.12,
    shadow: '#1a2a66',
  }),
};
