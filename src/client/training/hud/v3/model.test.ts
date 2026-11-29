import { describe, expect, it } from 'vitest';
import { ergTargetPct } from '../ErgControls';
import { hrZoneCells, hudLayoutFor, isGroupRide, litDashes, railDashes, rangeState } from './model';

const rider = (id: string) => ({ id, name: id, ftp: 200 });

describe('hudLayoutFor', () => {
  it('a phone in portrait has one layout, whatever was chosen', () => {
    for (const kind of ['classic', 'cockpit', 'column', 'immersive'] as const) {
      expect(hudLayoutFor(kind, true)).toBe('portrait');
    }
  });
  it('landscape and PC draw the chosen layout; retired ones draw Classic', () => {
    expect(hudLayoutFor('cockpit', false)).toBe('cockpit');
    expect(hudLayoutFor('column', false)).toBe('column');
    expect(hudLayoutFor('classic', false)).toBe('classic');
    expect(hudLayoutFor('immersive', false)).toBe('classic');
    expect(hudLayoutFor('tunnelTime', false)).toBe('classic');
  });
});

describe('isGroupRide', () => {
  it('needs the riders switch on and two riders or more', () => {
    expect(isGroupRide([rider('a'), rider('b')], true)).toBe(true);
    expect(isGroupRide([rider('a'), rider('b')], false)).toBe(false);
    expect(isGroupRide([rider('a')], true)).toBe(false);
    expect(isGroupRide([], true)).toBe(false);
  });
});

describe('rangeState', () => {
  const band = { low: 85, high: 95 };
  it('is ok inside the range, near a little out, off well out', () => {
    expect(rangeState(85, band)).toBe('ok');
    expect(rangeState(95, band)).toBe('ok');
    expect(rangeState(80, band)).toBe('near'); // 5 out of a 10-wide band
    expect(rangeState(101, band)).toBe('near'); // 6 = 60 %
    expect(rangeState(102, band)).toBe('off');
    expect(rangeState(60, band)).toBe('off');
  });
  it('has no state without a value or a range', () => {
    expect(rangeState(null, band)).toBeNull();
    expect(rangeState(undefined, band)).toBeNull();
    expect(rangeState(Number.NaN, band)).toBeNull();
    expect(rangeState(90, undefined)).toBeNull();
  });
});

describe('hrZoneCells', () => {
  it('lights the current zone only', () => {
    expect(hrZoneCells(3).map((c) => c.lit)).toEqual([false, false, true, false, false]);
    expect(hrZoneCells(null).some((c) => c.lit)).toBe(false);
    expect(hrZoneCells(5).map((c) => c.zone)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('block rail', () => {
  it('has more dashes on a full-width portrait panel', () => {
    expect(railDashes('portrait')).toBe(20);
    expect(railDashes('cockpit')).toBe(16);
  });
  it('lights the share of the block that is left', () => {
    expect(litDashes(60, 60, 16)).toBe(16);
    expect(litDashes(30, 60, 16)).toBe(8);
    expect(litDashes(0, 60, 16)).toBe(0);
    expect(litDashes(90, 60, 16)).toBe(16);
    expect(litDashes(10, 0, 16)).toBe(0);
    expect(litDashes(Number.NaN, 60, 16)).toBe(0);
  });
});

describe('ergTargetPct', () => {
  it('reads the ERG bias as the power target: the plan is 100 %', () => {
    expect(ergTargetPct(0)).toBe(100);
    expect(ergTargetPct(5)).toBe(105);
    expect(ergTargetPct(-10)).toBe(90);
    expect(ergTargetPct(Number.NaN)).toBe(100);
  });
});
