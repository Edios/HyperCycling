import { describe, expect, it } from 'vitest';
import { rhythmPaths } from './rhythm-chart';

describe('rhythmPaths', () => {
  it('has nothing to draw for fewer than two points or no values', () => {
    expect(rhythmPaths([])).toBeNull();
    expect(rhythmPaths([{ cadence: 90, target: 90 }])).toBeNull();
    expect(
      rhythmPaths([
        { cadence: null, target: null },
        { cadence: null, target: null },
      ]),
    ).toBeNull();
  });

  it('draws the cadence, the target and a band around it', () => {
    const points = Array.from({ length: 20 }, () => ({ cadence: 90, target: 90 }));
    const p = rhythmPaths(points);
    expect(p?.cadence.startsWith('M0.0')).toBe(true);
    expect(p?.target).toContain('L600.0');
    expect(p?.band.startsWith('M')).toBe(true);
    expect(p?.band.endsWith('Z')).toBe(true);
  });

  it('lifts the pen over a gap in the readings', () => {
    const points = [
      { cadence: 90, target: 90 },
      { cadence: 90, target: 90 },
      { cadence: null, target: 90 },
      { cadence: 90, target: 90 },
      { cadence: 90, target: 90 },
    ];
    const p = rhythmPaths(points);
    expect((p?.cadence.match(/M/g) ?? []).length).toBe(2);
    expect((p?.target.match(/M/g) ?? []).length).toBe(1);
  });

  it('keeps at most about 300 points per line on a long ride', () => {
    const points = Array.from({ length: 5000 }, (_, i) => ({ cadence: 80 + (i % 5), target: 85 }));
    const p = rhythmPaths(points);
    expect((p?.cadence.match(/[ML]/g) ?? []).length).toBeLessThanOrEqual(300);
  });
});
