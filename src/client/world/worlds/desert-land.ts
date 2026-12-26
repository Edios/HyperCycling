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

/** Ponds that can be in view at once. */
export const PONDS = 2;
/** The sand is level up to here and back to its own shape at the second; 1 = the water's radius. */
const LEVEL_TO = 1.45;
const LEVEL_END = 2.1;
/** Nothing grows or lies closer than this (the water's edge is uneven and has a wet rim). */
export const POND_CLEAR = 1.3;

/** A pond where it stands now: the sand around it is levelled, so the water lies flat in it. */
export interface PondSite {
  /** Its middle: sideways in the land's own units, and along the ride. */
  x: number;
  w: number;
  /** Ground height at the water, at full dune height. */
  level: number;
  /** Turn (radians, as of the landmark) and the two radii; radius 0 = no pond. */
  turn: number;
  rx: number;
  rz: number;
}

/** How far from the middle of a pond, in radii of the water. */
export function pondReach(p: PondSite, x: number, w: number): number {
  const dx = x - p.x;
  const dz = p.w - w;
  const [c, s] = [Math.cos(p.turn), Math.sin(p.turn)];
  return Math.hypot((c * dx - s * dz) / p.rx, (s * dx + c * dz) / p.rz);
}

const step = (a: number, b: number, v: number): number => {
  const u = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** Ground height with the sand levelled around the ponds; the road keeps its own shape. */
export function settledOf(ponds: readonly PondSite[], x: number, w: number): number {
  let h = terrainOf(x, w);
  for (const p of ponds) {
    if (p.rx === 0) continue;
    const near = 1 - step(LEVEL_TO, LEVEL_END, pondReach(p, x, w));
    h += (p.level - h) * near * step(4.6, 7, Math.abs(x - bendOf(w)));
  }
  return h;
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

/**
 * `settledOf` and `pondReach` in GLSL (needs LAND_GLSL). A pond is two vectors: x, w, level, on/off;
 * and the 2x2 matrix from the land to radii of the water (see `packPonds`).
 */
export const POND_GLSL = /* glsl */ `
  uniform vec4 uPondAt[${PONDS}];
  uniform vec4 uPondTo[${PONDS}];
  float pondReach(int i, float x, float w) {
    vec2 d = vec2(x - uPondAt[i].x, uPondAt[i].y - w);
    return length(vec2(dot(uPondTo[i].xy, d), dot(uPondTo[i].zw, d)));
  }
  float settledOf(float h, float x, float w) {
    for (int i = 0; i < ${PONDS}; i++) {
      float near = 1.0 - smoothstep(${f(LEVEL_TO)}, ${f(LEVEL_END)}, pondReach(i, x, w));
      h = mix(h, uPondAt[i].z,
        near * uPondAt[i].w * smoothstep(4.6, 7.0, abs(x - bendOf(w))));
    }
    return h;
  }
`;

/** Fills the two uniforms of POND_GLSL; `shift` is taken off `w` (the built ground is one period). */
export function packPonds(
  ponds: readonly PondSite[],
  at: readonly { set(x: number, y: number, z: number, w: number): unknown }[],
  to: readonly { set(x: number, y: number, z: number, w: number): unknown }[],
  shift = 0,
): void {
  ponds.forEach((p, i) => {
    const on = p.rx > 0;
    const [c, s] = [Math.cos(p.turn), Math.sin(p.turn)];
    at[i]!.set(p.x, p.w - shift, p.level, on ? 1 : 0);
    if (on) to[i]!.set(c / p.rx, -s / p.rx, s / p.rz, c / p.rz);
    else to[i]!.set(0, 0, 0, 0);
  });
}
