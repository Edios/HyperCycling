import { describe, expect, it } from 'vitest';
import { createScaledClock, DEFAULT_SPEED, parseSpeed } from './time-scale';

describe('createScaledClock', () => {
  it('runs at the chosen speed', () => {
    let real = 1000;
    const clock = createScaledClock(() => real, 10);
    const t0 = clock.now();
    real += 500;
    expect(clock.now() - t0).toBe(5000);
  });

  it('stays continuous when the speed changes mid-ride', () => {
    let real = 0;
    const clock = createScaledClock(() => real, 10);
    real = 1000;
    const before = clock.now(); // 10 s of ride time
    clock.setSpeed(1);
    expect(clock.now()).toBe(before);
    real = 2000;
    expect(clock.now()).toBe(before + 1000);
    expect(clock.speed()).toBe(1);
  });

  it('never goes backwards across speed changes', () => {
    let real = 0;
    const clock = createScaledClock(() => real, 1);
    const seen: number[] = [];
    for (const speed of [10, 1, 10, 1]) {
      real += 300;
      clock.setSpeed(speed);
      real += 300;
      seen.push(clock.now());
    }
    expect([...seen].sort((a, b) => a - b)).toEqual(seen);
  });
});

describe('parseSpeed', () => {
  it('reads a stored speed, anything else is the default', () => {
    expect(parseSpeed('1')).toBe(1);
    expect(parseSpeed('10')).toBe(10);
    expect(parseSpeed('3')).toBe(DEFAULT_SPEED);
    expect(parseSpeed(null)).toBe(DEFAULT_SPEED);
  });
});
