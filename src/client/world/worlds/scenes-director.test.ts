import { describe, expect, it } from 'vitest';
import { ANNOUNCE_TAIL_SEC, MAX_ROLL_DEG, type PlanAnnounce } from '../../../domain/director';
import {
  announceFade,
  directedRoll,
  fovShrink,
  MARK_GROUP_EVERY,
  MARK_GROUPS,
  MARK_STEP,
  markTilt,
  MAX_ROAD_MARKS,
  roadMarkDepths,
} from './scenes-director';

const MAX_ROLL = (MAX_ROLL_DEG * Math.PI) / 180;

describe('director script in the Scenes world', () => {
  it('adds the roll of the shot to the bank and never tilts past the comfort limit', () => {
    expect(directedRoll(0.05, 0)).toBeCloseTo(0.05);
    // the same direction as in the Desert: a positive roll turns the camera clockwise
    expect(directedRoll(0, 2)).toBeCloseTo((-2 * Math.PI) / 180);
    expect(directedRoll(0.12, -8)).toBeCloseTo(MAX_ROLL);
    expect(directedRoll(-0.12, 8)).toBeCloseTo(-MAX_ROLL);
  });

  it('makes the sun smaller as the view widens and leaves it alone otherwise', () => {
    expect(fovShrink(70, 70)).toBe(1);
    expect(fovShrink(70, 84)).toBeLessThan(0.8);
    expect(fovShrink(70, 62)).toBeGreaterThan(1);
  });

  it('brings an announcement in softly and has it gone when it ends', () => {
    const a: PlanAnnounce = { kind: 'road', fromSec: 100, atSec: 115, effort: 7 };
    expect(announceFade(a, 100)).toBe(0);
    expect(announceFade(a, 100.5)).toBeCloseTo(0.5);
    expect(announceFade(a, 115)).toBe(1);
    expect(announceFade(a, 115 + ANNOUNCE_TAIL_SEC)).toBe(0);
  });

  it('marks the road from the start of the effort, more for a harder one', () => {
    const out = new Float32Array(MAX_ROAD_MARKS);
    const easy = roadMarkDepths(80, 3, out);
    expect(Math.min(...out.subarray(0, easy))).toBe(80);
    const hard = roadMarkDepths(80, 9, out);
    expect(hard).toBeGreaterThan(easy);
    expect(hard).toBe(MAX_ROAD_MARKS);
    // a group ends before the next one starts
    expect(4 * MARK_STEP).toBeLessThan(MARK_GROUP_EVERY);
  });

  it('lays a mark flat near the rider and lifts it far away', () => {
    expect(markTilt(5)).toBe(0);
    expect(markTilt(40)).toBeGreaterThan(0);
    expect(markTilt(200)).toBeCloseTo(0.45);
  });

  it('drops the marks already ridden over', () => {
    const out = new Float32Array(MAX_ROAD_MARKS);
    const n = roadMarkDepths(-MARK_GROUP_EVERY, 2, out);
    expect(n).toBe(MARK_GROUPS - 2);
    expect(Math.min(...out.subarray(0, n))).toBeGreaterThan(0);
  });
});
