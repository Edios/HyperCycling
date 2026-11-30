import { describe, expect, it } from 'vitest';
import { soloReason, soloRiders } from './solo';

describe('solo rides (review v3)', () => {
  it('a phone or a smart trainer is solo, a laptop or TV without a trainer is not', () => {
    expect(soloReason(true, false)).toBe('phone');
    expect(soloReason(true, true)).toBe('phone');
    expect(soloReason(false, true)).toBe('trainer');
    expect(soloReason(false, false)).toBeNull();
  });

  it('a solo ride keeps the first rider picked', () => {
    expect(soloRiders(['a', 'b', 'c'], 'phone')).toEqual(['a']);
    expect(soloRiders(['a', 'b'], 'trainer')).toEqual(['a']);
    expect(soloRiders([], 'phone')).toEqual([]);
    expect(soloRiders(['a', 'b'], null)).toEqual(['a', 'b']);
  });
});
