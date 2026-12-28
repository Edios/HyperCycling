import { pulseBeats } from '../../domain/music-clock';
import type { TrackChoreo } from '../../domain/workout';

/**
 * The /dev/world music demo: a song position that runs on the audio clock (what is heard, not
 * what is scheduled), a metronome click on the song's beats, and a meter that says how far the
 * brightest frame of the world's pulse lands from the click it belongs to.
 */

/** Song second as a function of `performance.now()` ms. */
export type SongTime = (nowMs: number) => number;

/** A free-running song position (no audio yet): `startSec` at `originMs`. */
export function freeSongTime(startSec: number, originMs: number): SongTime {
  return (now) => startSec + (now - originMs) / 1000;
}

/**
 * The song position of what the listener hears now: the audio clock's output timestamp mapped to
 * `performance.now()`, so the picture is timed to the sound, not to the scheduler that runs ahead.
 */
export function audioSongTime(ctx: AudioContext, songAtCtxZero: number): SongTime {
  return (now) => {
    const ts = ctx.getOutputTimestamp?.();
    if (ts && ts.contextTime !== undefined && ts.performanceTime) {
      return songAtCtxZero + ts.contextTime + (now - ts.performanceTime) / 1000;
    }
    const latency = ctx.outputLatency || ctx.baseLatency || 0;
    return songAtCtxZero + ctx.currentTime - latency;
  };
}

/** Song second of beat `k` of the grid. */
export const beatSec = (c: TrackChoreo, k: number): number => c.downbeatSec + (k * 60) / c.bpm;

/**
 * Schedules a short click on every beat (higher on the bar line) a little ahead of the audio
 * clock. Returns the stop function.
 */
export function startClick(
  ctx: AudioContext,
  c: TrackChoreo,
  songAtCtxZero: number,
  lookAheadSec = 0.15,
): () => void {
  const period = 60 / c.bpm;
  let next: number | undefined;
  const schedule = (): void => {
    const now = ctx.currentTime;
    const songNow = songAtCtxZero + now;
    const horizon = songNow + lookAheadSec;
    const currentBeat = Math.floor((songNow - c.downbeatSec) / period);
    if (!Number.isFinite(horizon) || !Number.isSafeInteger(currentBeat)) return;
    // Skip missed beats after a suspended tab instead of walking the whole gap.
    next = Math.max(next ?? currentBeat, currentBeat);
    // The normal lookahead is shorter than a beat. Cap work even with a custom lookahead.
    for (let i = 0; i < 32 && Number.isSafeInteger(next); i++, next++) {
      const sec = beatSec(c, next);
      if (!Number.isFinite(sec) || sec >= horizon) break;
      const at = sec - songAtCtxZero;
      if (Number.isFinite(at) && at >= now) {
        const bar = ((next % c.beatsPerBar) + c.beatsPerBar) % c.beatsPerBar === 0;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = bar ? 1760 : 1100;
        gain.gain.setValueAtTime(0.5, at);
        gain.gain.exponentialRampToValueAtTime(0.001, at + 0.04);
        osc.connect(gain).connect(ctx.destination);
        osc.start(at);
        osc.stop(at + 0.05);
      }
    }
  };
  schedule();
  const timer = setInterval(schedule, 25);
  return () => clearInterval(timer);
}

export interface PulseHitStats {
  /** Pulses measured. */
  n: number;
  /** Mean and largest |brightest frame - click|, ms. */
  meanMs: number;
  maxMs: number;
  /** Mean frame interval, ms (the budget: a hit within one frame). */
  frameMs: number;
}

/**
 * Measures, frame by frame, where the world's pulse is brightest against the click: every local
 * peak of the pulse values the world got is compared with the nearest pulse beat (song time).
 * Keeps the last `keep` peaks.
 */
export function createPulseMeter(c: TrackChoreo, keep = 32) {
  const period = 60 / c.bpm;
  const n = pulseBeats(c.bpm, c.beatsPerBar);
  const pulse = period * n;
  // the first bar line is a pulse beat; pulses repeat every n beats from there
  const nearestPulse = (sec: number): number =>
    c.downbeatSec + Math.round((sec - c.downbeatSec) / pulse) * pulse;
  let a: { sec: number; v: number } | undefined;
  let b: { sec: number; v: number } | undefined;
  const hits: number[] = [];
  const frames: number[] = [];
  let warmUp = 1;
  return {
    onFrame(songSec: number, value: number): void {
      if (b && (songSec <= b.sec || songSec - b.sec > 0.5)) {
        a = undefined; // a seek or a stall: start over
        b = undefined;
        warmUp = 1;
      }
      if (b) {
        frames.push((songSec - b.sec) * 1000);
        if (frames.length > 120) frames.shift();
      }
      if (a && b && b.v >= a.v && b.v > value && b.v > 0.5) {
        // the first peak after a (re)start can race the click scheduler: it is not measured
        if (warmUp > 0) warmUp--;
        else {
          hits.push(Math.abs(b.sec - nearestPulse(b.sec)) * 1000);
          if (hits.length > keep) hits.shift();
        }
      }
      a = b;
      b = { sec: songSec, v: value };
    },
    stats(): PulseHitStats {
      const sum = (xs: number[]): number => xs.reduce((s2, x) => s2 + x, 0);
      return {
        n: hits.length,
        meanMs: hits.length ? sum(hits) / hits.length : 0,
        maxMs: hits.length ? Math.max(...hits) : 0,
        frameMs: frames.length ? sum(frames) / frames.length : 0,
      };
    },
  };
}
