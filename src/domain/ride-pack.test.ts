import { describe, expect, it } from 'vitest';
import { ride } from '../storage/contract';
import type { RideRecord } from './ride';
import { packRide, unpackRides } from './ride-pack';
import { rideSchema } from './ride';

const unpackRide = (value: unknown): unknown => (unpackRides([value]) as unknown[])[0];

/** An hour on a trainer: noisy power, a jittering clock, a pause and a lost signal. */
function hour(): RideRecord {
  const n = 3600;
  const col = <T>(f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
  const lost = (i: number) => i >= 1000 && i < 1030;
  return {
    ...ride('hour'),
    samples: {
      timeMs: col((i) => i * 1000 + ((i * 7) % 13) + (i > 2000 ? 60_000 : 0)),
      power: col((i) => (lost(i) ? null : 180 + ((i * 31) % 23))),
      cadence: col((i) => (lost(i) ? null : 88 + (Math.floor(i / 2) % 4))),
      heartRate: col((i) => 120 + Math.floor(i / 90)),
      targetW: col((i) => (i < 1800 ? 150 : 210)),
      segmentIndex: col((i) => Math.floor(i / 300)),
    },
  };
}

describe('packed rides', () => {
  it('come back exactly, through JSON', () => {
    const odd = ride('odd');
    odd.samples.power = [0, 201.5, null];
    odd.samples.cadence = [1e-7, 1e-7, null];
    const empty = ride('empty');
    for (const key of Object.keys(empty.samples) as (keyof typeof empty.samples)[]) {
      empty.samples[key] = [];
    }
    for (const r of [ride('r1'), odd, empty, hour()]) {
      expect(rideSchema.parse(unpackRide(JSON.parse(JSON.stringify(packRide(r)))))).toEqual(r);
    }
  });

  it('take a fraction of the plain size', () => {
    const size = JSON.stringify(packRide(hour()), null, 2).length;
    expect(size).toBeLessThan(60_000);
    expect(size).toBeLessThan(JSON.stringify(hour(), null, 2).length / 4);
  });

  it('leave a plain ride alone', () => {
    expect(unpackRide(ride('r1'))).toEqual(ride('r1'));
    expect(unpackRides(null)).toBeNull();
  });

  it('shares one budget across plain and packed rides without using it up across calls', () => {
    const plain = ride('plain');
    const packed = ride('packed');
    const input = [plain, packRide(packed)];
    const total = 2 * 6 * plain.samples.timeMs.length;
    expect(() => unpackRides(input, total - 1)).toThrow('Backup sample limit exceeded');
    expect(unpackRides(input, total)).toEqual([plain, packed]);
    expect(unpackRides(input.reverse(), total)).toEqual([packed, plain]);
  });

  it.each(['1,x', '1*0', '1*99999999999', '1,,2', '1*3'])('refuse damaged samples: %s', (power) => {
    const packed = packRide(ride('r1'));
    const bad = { ...packed, samples: { ...packed.samples, power } };
    // `1*3` is well formed and fits this ride of three samples; everything else is refused.
    if (power === '1*3') {
      expect(rideSchema.safeParse(unpackRide(bad)).success).toBe(true);
    } else {
      expect(() => unpackRide(bad)).toThrow('Damaged samples');
    }
  });
});
