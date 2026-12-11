import { describe, expect, it } from 'vitest';
import { beatPulse, musicClockAt } from '../../domain/music-clock';
import type { TrackChoreo } from '../../domain/workout';
import { beatSec, createPulseMeter, freeSongTime } from './dev-music-clock';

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
