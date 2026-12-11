import { musicClockAt, type MusicClock } from '../../domain/music-clock';
import type { TrackChoreo, TrackRef } from '../../domain/workout';

/** How often the player's own clock is read; between reads the time runs on. */
export const SONG_CLOCK_POLL_MS = 250;
/** A reading older than this is not trusted (the player stopped answering). */
export const SONG_CLOCK_STALE_MS = 1500;
/** A player reading this close to the running clock only nudges it; a bigger one is a seek. */
export const SONG_CLOCK_SNAP_SEC = 0.15;
/** Share of a small error taken per reading (players report time in coarse steps). */
const NUDGE = 0.2;

export type SongPositionReader = () => { track: TrackRef; sec: number } | null;

interface Reading {
  choreo: TrackChoreo;
  sec: number;
  at: number;
}

/**
 * The music clock of the song playing, for every animation frame: reads the player every 250 ms
 * and runs on in between, smoothing the player's coarse steps so the beat does not jitter. Returns
 * undefined when no song with a cue sheet plays or the player stopped answering.
 */
export function createSongClock(
  read: SongPositionReader,
): (nowMs: number) => MusicClock | undefined {
  let reading: Reading | null = null;
  let polled = -Infinity;
  return (now) => {
    if (now - polled >= SONG_CLOCK_POLL_MS) {
      polled = now;
      const pos = read();
      const choreo = pos?.track.choreo;
      if (!pos || !choreo) reading = null;
      else {
        const predicted =
          reading && reading.choreo === choreo
            ? reading.sec + (now - reading.at) / 1000
            : undefined;
        const err = predicted === undefined ? Infinity : pos.sec - predicted;
        const sec =
          predicted !== undefined && Math.abs(err) < SONG_CLOCK_SNAP_SEC
            ? predicted + err * NUDGE
            : pos.sec;
        reading = { choreo, sec, at: now };
      }
    }
    if (!reading || now - reading.at >= SONG_CLOCK_STALE_MS) return undefined;
    return musicClockAt(reading.choreo, reading.sec + (now - reading.at) / 1000);
  };
}
