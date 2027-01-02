import { describe, expect, it } from 'vitest';
import { DESERT, DESERT_LOOKS } from '../../../domain/desert-world';
import {
  bendOf,
  packPonds,
  PERIOD,
  pondReach,
  rollOf,
  settledOf,
  terrainOf,
  type PondSite,
} from './desert-land';
import { HORIZON_PIECES, horizonGeometry, horizonPieces } from './desert-horizon';
import {
  archGeometry,
  landmarkCount,
  landmarkGeometry,
  landmarkPond,
  pyramidGeometry,
  rockGeometry,
} from './desert-props';
import { Color, type BufferGeometry } from 'three';

const triangles = (g: BufferGeometry): number =>
  (g.index?.count ?? g.getAttribute('position').count) / 3;

function sound(g: BufferGeometry, name: string): void {
  for (const attribute of Object.values(g.attributes)) {
    expect(Array.from(attribute.array).every(Number.isFinite), name).toBe(true);
  }
  expect(triangles(g), name).toBeGreaterThan(0);
}

describe('desert land', () => {
  it('joins up with itself after one period', () => {
    for (const w of [0, 37, 151]) {
      expect(bendOf(w + PERIOD)).toBeCloseTo(bendOf(w));
      expect(rollOf(w + PERIOD)).toBeCloseTo(rollOf(w));
      for (const x of [-60, 0, 25]) {
        expect(terrainOf(x, w + PERIOD)).toBeCloseTo(terrainOf(x, w));
      }
    }
  });

  it('is only the roll of the road under the road itself', () => {
    for (const w of [10, 90, 200]) expect(terrainOf(bendOf(w) + 4, w)).toBeCloseTo(rollOf(w));
  });
});

describe('sand around a pond', () => {
  const pond: PondSite = { x: 24, w: 100, level: 1.5, turn: 0.5, rx: 9, rz: 6 };
  const free: PondSite = { x: 0, w: 0, level: 0, turn: 0, rx: 0, rz: 0 };

  it('is level under the water and its rim, and untouched farther off', () => {
    for (const [dx, dw] of [
      [0, 0],
      [7, 3],
      [-8, 4],
      [3, -7],
    ] as const) {
      expect(pondReach(pond, 24 + dx, 100 + dw)).toBeLessThan(1.45);
      expect(settledOf([pond, free], 24 + dx, 100 + dw)).toBeCloseTo(1.5);
    }
    expect(settledOf([pond, free], 60, 100)).toBe(terrainOf(60, 100));
  });

  it('leaves the road its own shape even right beside it', () => {
    const near = { ...pond, x: bendOf(100) + 6 };
    expect(settledOf([near], bendOf(100) + 4, 100)).toBe(terrainOf(bendOf(100) + 4, 100));
  });

  it('is packed for the graphics card as the same distance', () => {
    const slots = () =>
      [0, 1].map(() => ({
        v: [0, 0, 0, 0],
        set(...v: number[]) {
          this.v = v;
        },
      }));
    const [at, to] = [slots(), slots()];
    packPonds([pond, free], at, to, 240);
    const [px, pw, level, on] = at[0]!.v as [number, number, number, number];
    expect([px, pw, level, on]).toEqual([24, -140, 1.5, 1]);
    const [dx, dz] = [30 - px, pw - (107 - 240)];
    const m = to[0]!.v as [number, number, number, number];
    expect(Math.hypot(m[0] * dx + m[1] * dz, m[2] * dx + m[3] * dz)).toBeCloseTo(
      pondReach(pond, 30, 107),
    );
    expect(at[1]!.v[3]).toBe(0);
  });
});

describe('desert props', () => {
  it('two landmarks of the oasis have a pond with its palms on the bank', () => {
    const ponds = [0, 1, 2, 3].map((i) => landmarkPond('oasis', i));
    expect(ponds.map(Boolean)).toEqual([true, false, false, true]);
    expect(landmarkPond('night', 0)).toBeUndefined();
    for (const p of ponds) {
      for (const [x, z] of p?.palms ?? []) {
        // out of the water, but on the sand that is levelled for it
        const reach = Math.hypot((x - p!.x) / p!.rx, (z - p!.z) / p!.rz);
        expect(reach).toBeGreaterThan(1.05);
        expect(reach).toBeLessThan(1.6);
      }
    }
  });

  it('the leaning rock of the storm goes deep enough to stand on uneven sand', () => {
    for (const high of [true, false]) {
      const p = landmarkGeometry('storm', 2, high).getAttribute('position');
      // still wide two units down: a slope never shows the rounded underside
      const at: number[] = [];
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) + 2) < 0.35) at.push(p.getX(i));
      expect(Math.max(...at) - Math.min(...at)).toBeGreaterThan(3.2);
    }
  });

  it('every section but the canyon has a few landmarks, no two alike', () => {
    for (const id of DESERT_LOOKS) {
      const n = landmarkCount(id);
      expect(n > 0, id).toBe(DESERT[id].landmarkEvery > 0);
      const sizes = new Set<string>();
      for (let i = 0; i < n; i++) {
        const g = landmarkGeometry(id, i, false);
        sound(g, `${id} ${i}`);
        // cheap enough for a phone
        expect(triangles(g), `${id} ${i}`).toBeLessThan(6000);
        g.computeBoundingBox();
        const { min, max } = g.boundingBox!;
        sizes.add([max.x - min.x, max.y - min.y, max.z - min.z].map((v) => v.toFixed(2)).join());
      }
      expect(sizes.size, id).toBe(n);
    }
  });

  it('the same landmark cannot stand twice in view', () => {
    for (const id of DESERT_LOOKS) {
      const n = landmarkCount(id);
      if (n > 0) expect(n * DESERT[id].landmarkEvery, id).toBeGreaterThan(220);
    }
  });

  it('rocks, pyramids and the arch are sound shapes', () => {
    for (let i = 0; i < 6; i++) sound(rockGeometry(i, 4, 9), `rock ${i}`);
    for (const kind of [0, 1, 2] as const) sound(pyramidGeometry(kind), `pyramid ${kind}`);
    sound(archGeometry(false), 'arch');
  });
});

describe('desert horizon', () => {
  it('is ready after the steps the ride sets aside for it', () => {
    for (const id of DESERT_LOOKS) {
      const pieces = horizonPieces(DESERT[id], false);
      let steps = 1;
      while (!pieces.next().done) steps += 1;
      expect(steps, id).toBeLessThanOrEqual(HORIZON_PIECES);
    }
  });

  const brightness = (c: ArrayLike<number>, i: number): number =>
    c[i * 3]! * 0.21 + c[i * 3 + 1]! * 0.72 + c[i * 3 + 2]! * 0.07;

  it('stands clearly against the air, is light enough for a phone and nearer than the sky', () => {
    for (const id of DESERT_LOOKS) {
      if (DESERT[id].range === 'none') continue;
      const g = horizonGeometry(DESERT[id], false);
      sound(g, id);
      expect(triangles(g), id).toBeLessThan(24_000);
      expect(triangles(g), id).toBeLessThan(triangles(horizonGeometry(DESERT[id], true)));
      const p = g.getAttribute('position');
      const c = g.getAttribute('color').array;
      const air = new Color(DESERT[id].horizon);
      const sky = brightness([air.r, air.g, air.b], 0);
      let top = 0;
      let dark = 1;
      for (let i = 0; i < p.count; i++) {
        top = Math.max(top, p.getY(i));
        dark = Math.min(dark, brightness(c, i));
        // the open sky of the Cinematic picture starts at 365
        expect(Math.hypot(p.getX(i), p.getZ(i))).toBeLessThan(350);
      }
      expect(top, id).toBeGreaterThan(14);
      expect(top, id).toBeLessThan(70);
      expect(dark, id).toBeLessThan(sky * 0.75);
    }
  });
});
