import { expect, it } from 'vitest';
import { NEON_CINEMA_LOOKS, neonCinemaLook } from './scenes-cinema';
import { THEMES } from './scenes-themes';

it('every look of Neon Grid has its Cinematic picture, and nothing else does', () => {
  const names = THEMES['neon-grid']!.lookNames;
  expect(Object.keys(NEON_CINEMA_LOOKS).sort()).toEqual([...names].sort());
  for (const n of names) expect(neonCinemaLook(n)).toBe(NEON_CINEMA_LOOKS[n]);
});

it('a scene outside the theme gets a plain look, the same object every time', () => {
  expect(neonCinemaLook(undefined)).toBe(neonCinemaLook('unknown'));
});
