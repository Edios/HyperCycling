import { describe, expect, it } from 'vitest';
import { InstancedBufferGeometry, Mesh } from 'three';
import { DESERT, DESERT_LOOKS } from '../../../domain/desert-world';
import type { WorldQuality } from '../world';
import { bendOf, ROAD_WIDTH } from './desert-land';
import {
  createLife,
  DEVILS,
  devilsAt,
  LIFE,
  LIFE_COUNTS,
  skeinAt,
  type DevilSite,
  type FlockPlace,
  type LifeFrame,
} from './desert-life';

const sites = (): DevilSite[] =>
  Array.from({ length: DEVILS }, () => ({ off: 0, w: 0, strength: 0 }));
const place = (): FlockPlace => ({ x: 0, y: 0, z: 0, heading: 0, shown: false });
const frame = (f: Partial<LifeFrame> = {}): LifeFrame => ({
  dtSec: 0.1,
  dist: 0,
  climb: 0,
  bendAt: (w) => bendOf(w),
  x: 0,
  grown: 1,
  ...f,
});
const make = (quality: WorldQuality, reduced = false) => {
  const life = createLife(quality, reduced, (d) => d);
  const [skein, soaring, dust] = life.group.children as [Mesh, Mesh, Mesh];
  const count = (m: Mesh): number => (m.geometry as InstancedBufferGeometry).instanceCount;
  return { life, skein, soaring, dust, count };
};

describe('dust devils', () => {
  it('stay off the road, rise far ahead and are gone before the rider is there', () => {
    let seen = 0;
    for (let dist = 0; dist < 4000; dist += 7) {
      for (const s of devilsAt(dist, dist / 15, sites())) {
        expect(s.strength).toBeGreaterThanOrEqual(0);
        expect(s.strength).toBeLessThanOrEqual(1);
        expect(Math.abs(s.off)).toBeGreaterThan(ROAD_WIDTH / 2 + 5);
        if (s.w - dist < 14) expect(s.strength).toBe(0);
        if (s.strength > 0.9) seen += 1;
      }
    }
    expect(seen).toBeGreaterThan(100);
  });

  it('never jump while they can be seen', () => {
    let before = devilsAt(0, 0, sites());
    for (let dist = 1; dist < 2000; dist += 1) {
      const now = devilsAt(dist, dist / 15, sites());
      now.forEach((s, i) => {
        const old = before[i]!;
        expect(Math.abs(s.strength - old.strength)).toBeLessThan(0.15);
        if (s.strength > 0 && old.strength > 0) {
          expect(s.w).toBe(old.w);
          expect(Math.abs(s.off - old.off)).toBeLessThan(0.5);
        }
      });
      before = now;
    }
  });
});

describe('skein of birds', () => {
  it('flies high, the way it points, and off to the distance', () => {
    for (let pass = 0; pass < 12; pass++) {
      const a = skeinAt(pass * 46 + 4, place());
      const b = skeinAt(pass * 46 + 5, place());
      expect(a.shown).toBe(true);
      expect(a.y).toBeGreaterThan(20);
      expect(Math.atan2(b.x - a.x, a.z - b.z)).toBeCloseTo(a.heading);
      expect(b.z).toBeLessThan(a.z);
    }
    expect(skeinAt(40, place()).shown).toBe(false);
  });
});

describe('life of the desert', () => {
  it('lighter qualities have fewer birds and less dust', () => {
    for (const key of ['skein', 'soaring', 'wisps', 'devil'] as const) {
      expect(LIFE_COUNTS.low[key]).toBeLessThan(LIFE_COUNTS.high[key]);
      expect(LIFE_COUNTS.high[key]).toBeLessThan(LIFE_COUNTS.cinema[key]);
    }
  });

  it('is one draw call per flock and one for all the dust', () => {
    const { life, skein, soaring, dust, count } = make('high');
    expect(life.group.children).toHaveLength(3);
    life.setLook('caravan', DESERT.caravan);
    life.update(frame());
    expect([skein.visible, soaring.visible, dust.visible]).toEqual([true, true, true]);
    expect(count(skein)).toBe(LIFE_COUNTS.high.skein);
    expect(count(dust)).toBe(LIFE_COUNTS.high.wisps + DEVILS * LIFE_COUNTS.high.devil);
    // no dust devils in the oasis: their puffs are not even sent
    life.setLook('oasis', DESERT.oasis);
    life.update(frame());
    expect(count(dust)).toBe(LIFE_COUNTS.high.wisps);
  });

  it('follows the section: nothing in the storm, and nothing before the world has grown in', () => {
    const { life } = make('low');
    for (const id of DESERT_LOOKS) {
      life.setLook(id, DESERT[id]);
      life.update(frame({ grown: 0 }));
      expect(life.group.children.some((m) => m.visible)).toBe(false);
      life.update(frame());
      const l = LIFE[id];
      expect(life.group.children.some((m) => m.visible)).toBe(l.skein || l.soaring || l.dust > 0);
    }
    expect(LIFE.storm).toMatchObject({ skein: false, soaring: false, dust: 0 });
  });

  it('stands still with reduced motion: birds hang in the sky, no moving dust', () => {
    const { life, skein, soaring, dust } = make('cinema', true);
    life.setLook('caravan', DESERT.caravan);
    life.update(frame());
    const at = () => JSON.stringify((skein.material as unknown as { uniforms: unknown }).uniforms);
    const before = at();
    for (let i = 0; i < 20; i++) life.update(frame());
    expect(at()).toBe(before);
    expect([skein.visible, soaring.visible, dust.visible]).toEqual([true, true, false]);
  });
});
