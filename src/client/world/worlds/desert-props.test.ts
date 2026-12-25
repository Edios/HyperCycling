import { describe, expect, it } from 'vitest';
import { DESERT, DESERT_LOOKS } from '../../../domain/desert-world';
import { bendOf, PERIOD, rollOf, terrainOf } from './desert-land';
import {
  archGeometry,
  landmarkCount,
  landmarkGeometry,
  pyramidGeometry,
  rangeGeometry,
  rockGeometry,
} from './desert-props';
import type { BufferGeometry } from 'three';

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

describe('desert props', () => {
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

  it('rocks, pyramids, the arch and the horizons are sound shapes', () => {
    for (let i = 0; i < 6; i++) sound(rockGeometry(i, 4, 9), `rock ${i}`);
    for (const kind of [0, 1, 2] as const) sound(pyramidGeometry(kind), `pyramid ${kind}`);
    sound(archGeometry(false), 'arch');
    for (const id of DESERT_LOOKS) {
      if (DESERT[id].range !== 'none') sound(rangeGeometry(DESERT[id]), `horizon ${id}`);
    }
  });
});
