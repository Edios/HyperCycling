import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFORT_TABLE } from '../../domain/effort';
import { useGhostLine, type GhostInput } from './useGhostLine';

const base: GhostInput = {
  active: true,
  elapsedSec: 0,
  watts: 140,
  ftp: 200,
  table: DEFAULT_EFFORT_TABLE,
};

describe('useGhostLine', () => {
  it('records the ridden power every two seconds of the ride', () => {
    const { result, rerender } = renderHook((p: GhostInput) => useGhostLine(p), {
      initialProps: base,
    });
    for (const t of [0.4, 1.2, 2.1, 3.3, 4.5]) rerender({ ...base, elapsedSec: t });
    expect(result.current.map((p) => Math.floor(p.t))).toEqual([0, 2, 4]);
    expect(result.current.every((p) => p.level !== null && p.level > 0)).toBe(true);
  });

  it('records nothing while not riding with a trainer (paused, no trainer)', () => {
    const { result, rerender } = renderHook((p: GhostInput) => useGhostLine(p), {
      initialProps: { ...base, active: false },
    });
    for (const t of [1, 3, 5]) rerender({ ...base, active: false, elapsedSec: t });
    expect(result.current).toEqual([]);
  });

  it('keeps the same array between seconds, so the HUD does not re-render for it', () => {
    const { result, rerender } = renderHook((p: GhostInput) => useGhostLine(p), {
      initialProps: base,
    });
    const first = result.current;
    rerender({ ...base, elapsedSec: 0.6 });
    expect(result.current).toBe(first);
  });

  it('a lost reading leaves a gap', () => {
    const { result, rerender } = renderHook((p: GhostInput) => useGhostLine(p), {
      initialProps: base,
    });
    rerender({ ...base, elapsedSec: 2, watts: null });
    expect(result.current[1]).toEqual({ t: 2, level: null });
  });
});
