import { describe, expect, it } from 'vitest';
import { cadenceAt, nextBpm, RESTING_BPM, steadyBpm } from './virtual-rider';

describe('virtual rider', () => {
  it('pedals close to the target cadence, and not at all when stopped', () => {
    for (let t = 0; t < 20_000; t += 777) {
      expect(Math.abs(cadenceAt({ rpm: 100, riding: true }, t) - 100)).toBeLessThanOrEqual(3);
    }
    expect(cadenceAt({ rpm: 100, riding: false }, 0)).toBe(0);
    expect(cadenceAt({ riding: true }, 0)).toBeGreaterThan(80);
  });

  it('a harder effort means a higher steady heart rate', () => {
    expect(steadyBpm(1)).toBeLessThan(steadyBpm(5));
    expect(steadyBpm(5)).toBeLessThan(steadyBpm(10));
    expect(steadyBpm(10)).toBeLessThanOrEqual(190);
  });

  it('the heart rate drifts towards the effort and back to rest', () => {
    let bpm = RESTING_BPM;
    for (let i = 0; i < 120; i++) bpm = nextBpm(bpm, { effort: 8, riding: true }, 1000);
    expect(bpm).toBeGreaterThan(steadyBpm(8) - 2);
    for (let i = 0; i < 120; i++) bpm = nextBpm(bpm, { riding: false }, 1000);
    expect(bpm).toBeLessThan(RESTING_BPM + 2);
    expect(nextBpm(100, { effort: 8, riding: true }, 0)).toBe(100);
  });
});
