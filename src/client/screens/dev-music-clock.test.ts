import { describe, expect, it, vi } from 'vitest';
import { beatPulse, musicClockAt } from '../../domain/music-clock';
import type { TrackChoreo } from '../../domain/workout';
import { beatSec, createPulseMeter, freeSongTime, startClick } from './dev-music-clock';

// 126 BPM, as Pjanoo: a pulse every 2 beats (1.05 Hz).
const C: TrackChoreo = { bpm: 126, downbeatSec: 0.3, beatsPerBar: 4, marks: [] };

/** Frames at `fps` from `from` for `sec` seconds, the pulse from the clock plus `lagSec`. */
function run(fps: number, lagSec = 0, from = 10, sec = 20) {
  const meter = createPulseMeter(C);
  for (let i = 0; i * (1 / fps) < sec; i++) {
    const t = from + i / fps;
    meter.onFrame(t, beatPulse(musicClockAt(C, t - lagSec)));
  }
  return meter.stats();
}

describe('pulse meter of the /dev/world music demo', () => {
  it('the brightest frame lands within one frame of the click at 60 and 30 fps', () => {
    for (const fps of [60, 30]) {
      const s = run(fps);
      expect(s.n).toBeGreaterThan(15);
      expect(s.frameMs).toBeCloseTo(1000 / fps, 0);
      expect(s.maxMs).toBeLessThanOrEqual(s.frameMs);
    }
  });

  it('catches a pulse that runs late against the click', () => {
    const s = run(60, 0.1);
    expect(s.meanMs).toBeGreaterThan(85);
    expect(s.maxMs).toBeGreaterThan(s.frameMs);
  });

  it('beat times and the free clock', () => {
    expect(beatSec(C, 0)).toBeCloseTo(0.3);
    expect(beatSec(C, 2)).toBeCloseTo(0.3 + 120 / 126);
    const time = freeSongTime(5, 1000);
    expect(time(1500)).toBeCloseTo(5.5);
  });
});

describe('click scheduler', () => {
  const grid: TrackChoreo = { bpm: 60, downbeatSec: 0, beatsPerBar: 4, marks: [] };

  function audioContext() {
    const start = vi.fn();
    const gain = {
      connect: vi.fn(),
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    };
    const ctx = {
      currentTime: 0,
      destination: {},
      createGain: () => gain,
      createOscillator: () => ({
        frequency: { value: 0 },
        connect: () => gain,
        start,
        stop: vi.fn(),
      }),
    };
    return { ctx: ctx as unknown as AudioContext, start };
  }

  it('caps a batch and resumes at the next unscheduled beat', () => {
    vi.useFakeTimers();
    try {
      const { ctx, start } = audioContext();
      const stop = startClick(ctx, grid, 0, 100);
      const firstBatch = start.mock.calls.length;
      expect(firstBatch).toBeGreaterThan(0);
      expect(firstBatch).toBeLessThan(100);

      vi.advanceTimersByTime(25);
      expect(start).toHaveBeenNthCalledWith(firstBatch + 1, firstBatch);
      expect(start).toHaveBeenCalledTimes(100);
      stop();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not start a timer for an unsafe starting beat', () => {
    vi.useFakeTimers();
    try {
      const { ctx, start } = audioContext();
      startClick(ctx, grid, Number.MAX_SAFE_INTEGER + 1, 0);
      expect(start).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
