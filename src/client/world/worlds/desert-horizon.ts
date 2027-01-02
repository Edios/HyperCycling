import * as THREE from 'three';
import type { DesertLook } from '../../../domain/desert-world';
import { sequence } from './desert-textures';

/**
 * The far land on the horizon of the Desert world: table mountains with layered cliffs and scree at
 * their feet, or mountain chains whose spurs run down from the peaks; behind the dunes a pale chain.
 * One mesh around the rider with no fog of its own: light, shade and the air in between are all in
 * the vertex colours, so the relief costs the graphics card no more than a flat cut-out.
 */

type Rnd = () => number;
type Row = { far: number; air: number; kind: 'mesas' | 'mountains' | 'dunes'; tall: number };

/** Half the turn that is drawn, radians: wider than any picture. */
const TURN = 1.5;
/** Where the low sun stands on the horizon (see `applyLook` in desert.ts): the land dips there. */
const SUN_AT = -0.28;

const smooth = (u: number): number => u * u * (3 - 2 * u);
const clamp01 = (u: number): number => Math.min(1, Math.max(0, u));

const ROWS: Readonly<Record<Exclude<DesertLook['range'], 'none'>, readonly Row[]>> = {
  mesas: [
    { far: 345, air: 0.55, kind: 'mountains', tall: 36 },
    { far: 335, air: 0.36, kind: 'mesas', tall: 44 },
    { far: 322, air: 0.1, kind: 'mesas', tall: 50 },
  ],
  mountains: [
    { far: 345, air: 0.5, kind: 'mountains', tall: 62 },
    { far: 332, air: 0.28, kind: 'mountains', tall: 42 },
    { far: 320, air: 0.08, kind: 'mountains', tall: 21 },
  ],
  dunes: [
    { far: 345, air: 0.4, kind: 'mountains', tall: 46 },
    { far: 325, air: 0.4, kind: 'dunes', tall: 14 },
  ],
};

/** Smooth noise 0..1 along a line, from a short list of numbers that repeats. */
function lineNoise(rnd: Rnd): (x: number) => number {
  const wave = Array.from({ length: 64 }, () => rnd());
  return (x) => {
    const i = Math.floor(x);
    const a = wave[((i % 64) + 64) % 64]!;
    const b = wave[(((i + 1) % 64) + 64) % 64]!;
    return a + (b - a) * smooth(x - i);
  };
}

/**
 * Cliff of a table mountain, shares of its height: pairs of vertices close together part three tall
 * layers from the two soft ones between them, which lie back in the shade.
 */
const LAYERS = [0.01, 0.28, 0.29, 0.37, 0.38, 0.68, 0.69, 0.76, 0.77, 1];
const isSoft = (k: number): boolean => (k > 0.285 && k < 0.375) || (k > 0.685 && k < 0.765);

interface Column {
  /** Height of the skyline, and how much of it is scree below the cliff. */
  top: number;
  scree: number;
}

/** Table mountains and a few thin towers, spread over the whole turn without any two alike. */
function tables(rnd: Rnd, tall: number): (a: number) => Column {
  const list: { at: number; half: number; top: number; step: number }[] = [];
  for (let a = -TURN - 0.1; a < TURN + 0.1;) {
    const tower = rnd() < 0.3;
    const half = tower ? 0.008 + rnd() * 0.014 : 0.04 + rnd() * 0.09;
    const top = tall * (tower ? 0.5 + rnd() * 0.4 : 0.45 + rnd() * 0.55);
    a += half + 0.03 + rnd() * 0.05;
    list.push({ at: a, half, top, step: rnd() });
    a += half + 0.02 + rnd() * rnd() * 0.16;
  }
  const rough = lineNoise(rnd);
  return (a) => {
    let top = 2;
    let scree = 2;
    const edge = (rough(a * 90) - 0.5) * 0.007;
    const share = 0.36 + 0.14 * rough(a * 42);
    for (const m of list) {
      const off = Math.abs(a - m.at) + edge;
      // farther than any scree reaches
      if (off > m.half + 0.14) continue;
      const foot = m.top * share;
      const out = Math.max(0, off - m.half);
      const slope = foot * Math.pow(clamp01(1 - out / (m.top * 0.0024 + 0.01)), 1.5);
      scree = Math.max(scree, slope);
      if (off < m.half) {
        // one side of a big table is a step lower
        const low = m.half > 0.06 && (a - m.at) * (m.step - 0.5) > m.half * 0.2;
        top = Math.max(top, m.top * (low ? 0.8 : 1) + rough(a * 60) * 0.9);
      }
    }
    return { top: Math.max(top, scree), scree };
  };
}

function chain(rnd: Rnd, tall: number): (a: number) => Column {
  const [big, mid, fine] = [lineNoise(rnd), lineNoise(rnd), lineNoise(rnd)];
  const fold = (n: number): number => 1 - Math.abs(n * 2 - 1);
  return (a) => {
    const shape =
      0.12 + big(a * 5) * 0.4 + fold(mid(a * 9)) * 0.34 + fold(fine(a * 27)) * 0.12 * big(a * 5);
    const top = tall * shape + fold(big(a * 80)) * tall * 0.025;
    return { top, scree: top };
  };
}

/** Steps `horizonPieces` takes at most: half a row each, and the last one puts it together. */
export const HORIZON_PIECES = 7;

/** The whole far land at once. */
export function horizonGeometry(look: DesertLook, high: boolean): THREE.BufferGeometry {
  const pieces = horizonPieces(look, high);
  for (;;) {
    const step = pieces.next();
    if (step.done) return step.value;
  }
}

/** The far land built in steps, for a frame each, so a phone does not stall; `high` is finer. */
export function* horizonPieces(
  look: DesertLook,
  high: boolean,
): Generator<undefined, THREE.BufferGeometry, undefined> {
  const rnd = sequence(look.range.length * 53 + Math.round(look.sunHeight * 100));
  const pos: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const air = new THREE.Color(look.horizon);
  const sky = new THREE.Color(look.skyTop);
  const sun = new THREE.Color(look.sun);
  const night = look.light < 0.5;
  // red rock in daylight; at night only the colour of the sand, nearly dark
  const rock = new THREE.Color(look.sand).lerp(new THREE.Color(0x96452c), night ? 0 : 0.62);
  if (night) rock.multiplyScalar(0.45);
  const lit = rock.clone().lerp(sun, night ? 0.1 : 0.3);
  const shade = rock.clone().multiplyScalar(0.5).lerp(sky, 0.2);
  const c = new THREE.Color();
  const columns = high ? 560 : 300;
  const lowSun = look.sunHeight < 0.1;

  for (const { far, air: pale, kind, tall } of look.range === 'none' ? [] : ROWS[look.range]) {
    const land = kind === 'mesas' ? tables(rnd, tall) : chain(rnd, tall);
    const [spur, small] = [lineNoise(rnd), lineNoise(rnd)];
    // shares of the height where the vertices lie: first the scree, then the layers of the cliff
    const screeAt =
      kind === 'mountains' ? [0, 0.15, 0.3, 0.45, 0.6, 0.74, 0.87, 1] : [0, 0.3, 0.62, 1];
    const cliffAt = kind === 'mesas' ? LAYERS : [];
    const levels = 1 + screeAt.length + cliffAt.length;
    const first = pos.length / 3;
    const fold = (n: number): number => Math.abs(n * 2 - 1);
    /**
     * Light on a face, 0..1, from the slope of a folded noise, crisp at the edges. `lean` (from the
     * height) parts every spur in two on its way down, so the faces are triangles, not curtains.
     */
    const facing = (x: number, lean: number): number => {
      const e = 0.05;
      const at = (v: number): number =>
        Math.min(fold(spur(v + lean)), fold(spur(v - lean + 31))) * 0.55 +
        Math.min(fold(small(v * 2.7 + lean * 2)), fold(small(v * 2.7 - lean * 2 + 17))) * 0.14;
      return 0.5 + 0.5 * Math.min(1, Math.max(-1, (at(x + e) - at(x - e)) / e));
    };
    for (let i = 0; i <= columns; i++) {
      if (i === columns / 2) yield;
      const a = ((i / columns) * 2 - 1) * TURN;
      const { top, scree } = land(a);
      const pillars = kind === 'mesas' ? facing(a * 50, 0) : 0;
      const dip = lowSun ? 1 - 0.55 * Math.exp(-Math.pow((a - SUN_AT) / 0.09, 2)) : 1;
      const [x, z] = [Math.sin(a) * far, -Math.cos(a) * far];
      for (let j = 0; j < levels; j++) {
        const v = screeAt[j - 1];
        const k = v === undefined ? cliffAt[j - 1 - screeAt.length] : undefined;
        const y = j === 0 ? -14 : (v !== undefined ? scree * v : scree + (top - scree) * k!) * dip;
        pos.push(x, y, z);
        let light: number;
        if (kind === 'dunes') {
          light = 0.55;
        } else if (k === undefined) {
          light = facing(a * (kind === 'mesas' ? 46 : 21), (y / tall) * (kind === 'mesas' ? 3 : 4));
          if (kind === 'mesas') light = 0.25 + light * 0.6;
        } else {
          // upright pillars, lighter towards the top, a bright rim on top
          light = (isSoft(k) ? 0.16 : 0.3) + pillars * 0.3 + k * 0.2;
          if (k === 1) light = Math.min(1, light + 0.3);
        }
        // against a low sun the near side lies in its own shade
        if (lowSun || look.range === 'dunes') light *= 0.72;
        c.copy(shade).lerp(lit, clamp01(light));
        // the air is thick at the foot and thins out upwards
        const thick = pale + (1 - pale) * Math.pow(1 - clamp01((y - 2) / 20), 2);
        c.lerp(air, j === 0 ? 1 : thick);
        color.push(c.r, c.g, c.b);
        if (i === columns || j === levels - 1) continue;
        const b = first + i * levels + j;
        index.push(b, b + levels, b + 1, b + 1, b + levels, b + levels + 1);
      }
    }
    yield;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geo.setIndex(index);
  return geo;
}
