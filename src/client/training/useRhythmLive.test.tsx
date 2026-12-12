import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Segment } from '../../domain/segments';
import { createRideRecorder } from './ride-recorder';
import { useRhythmLive } from './useRhythmLive';

const segments = [{ index: 0, rpm: 90 }] as unknown as Segment[];

describe('useRhythmLive', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** A recorder that rode `readings` (one cadence per second) on the first segment. */
  function recorderWith(readings: (number | null)[]) {
    let clock = 0;
    const r = createRideRecorder(undefined, () => clock);
    r.run();
    for (const cadenceRpm of readings) {
      clock += 1000;
      r.catchUp({ powerW: null, cadenceRpm, hrBpm: null, targetW: null, segmentIndex: 0 });
    }
    return r;
  }

  it('is null when not enabled', () => {
    const r = recorderWith([90, 90]);
    const { result } = renderHook(() => useRhythmLive(r, segments, false));
    expect(result.current).toBeNull();
  });

  it('scores the recorded seconds and follows new ones', () => {
    const r = recorderWith(Array(10).fill(90));
    const { result } = renderHook(() => useRhythmLive(r, segments, true, 100));
    expect(result.current?.pct).toBe(100);
    expect(result.current?.streakSec).toBe(10);
    // Three more seconds recorded, the last one 10 rpm off.
    act(() => {
      r.data().samples.cadence.push(90, 90, 100);
      r.data().samples.segmentIndex.push(0, 0, 0);
      vi.advanceTimersByTime(150);
    });
    expect(result.current?.scoredSec).toBe(13);
    expect(result.current?.inBandSec).toBe(12);
    expect(result.current?.streakSec).toBe(0);
    expect(result.current?.bestStreakSec).toBe(12);
  });

  it('does not score seconds without a reading', () => {
    const r = recorderWith([null, null, null]);
    const { result } = renderHook(() => useRhythmLive(r, segments, true));
    expect(result.current?.pct).toBeNull();
    expect(result.current?.scoredSec).toBe(0);
  });
});
