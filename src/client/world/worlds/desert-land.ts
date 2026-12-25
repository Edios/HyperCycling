/**
 * The lie of the land of the Desert world: where the road bends and how high the sand is. Kept in
 * two forms that must say the same: for the page (built meshes, objects) and for the graphics card
 * (grass and blowing sand find their own place there, so they cost the page nothing per frame).
 *
 * The land repeats every PERIOD units: ground and road are built once, long enough to cover one
 * period plus the view, and only slid along the ride (rebuilding them per frame cost 8-12 ms).
 * Every wave is a whole number of turns per period, so the jump back is invisible.
 */
export const PERIOD = 240;
export const VIEW = 220;
export const ROAD_WIDTH = 8.4;

const turns = (n: number): number => PERIOD / (2 * Math.PI * n);
/** Road bend: amplitude and length of its swing, world units. */
const BEND = 3.5;
const BEND_LEN = turns(1);
const ROLL = 0.5;
const ROLL_LEN = turns(2);
const RIDGE_LEN = turns(1);
const SWELL_LEN = turns(3);

/** The road's own bend and roll at world position `w`. */
export const bendOf = (w: number): number => Math.sin(w / BEND_LEN) * BEND;
export const rollOf = (w: number): number => Math.sin(w / ROLL_LEN) * ROLL;

/** Ground height at full dune height: the road's roll, plus ridges away from the road. */
export function terrainOf(x: number, w: number): number {
  const off = Math.abs(x - bendOf(w));
  const k = Math.min(1, Math.max(0, (off - 6) / 18));
  const ridge =
    Math.pow(1 - Math.abs(Math.sin(x / 19 + Math.sin(w / RIDGE_LEN) * 1.6)), 2) * 6 +
    Math.sin(w / SWELL_LEN + x / 31) * 1.5;
  return rollOf(w) + k * ridge;
}

const f = (n: number): string => n.toFixed(6);

/** The same three functions in GLSL. */
export const LAND_GLSL = /* glsl */ `
  float bendOf(float w) { return sin(w / ${f(BEND_LEN)}) * ${f(BEND)}; }
  float rollOf(float w) { return sin(w / ${f(ROLL_LEN)}) * ${f(ROLL)}; }
  float terrainOf(float x, float w) {
    float k = clamp((abs(x - bendOf(w)) - 6.0) / 18.0, 0.0, 1.0);
    float r = 1.0 - abs(sin(x / 19.0 + sin(w / ${f(RIDGE_LEN)}) * 1.6));
    return rollOf(w) + k * (r * r * 6.0 + sin(w / ${f(SWELL_LEN)} + x / 31.0) * 1.5);
  }
`;
