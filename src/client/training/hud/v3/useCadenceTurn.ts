import { useEffect, useRef, useState } from 'react';
import { cadenceTurns, type SongBeat } from '../../../../domain/cadence-pulse';
import { useSessionStore } from '../../session-store';

/** How often the song clock is read; between reads it runs on (as the choreography does). */
const SONG_POLL_MS = 250;
/** A song reading older than this is not trusted. */
const SONG_STALE_MS = 1500;

/**
 * The number of the crank turn being ridden at `rpm`, on the ride's own clock (it stops with a
 * pause). Null before the first turn, without a target and with reduced motion: nothing pulses.
 */
export function useCadenceTurn(
  rpm: number | undefined,
  reducedMotion: boolean,
  getSong?: () => SongBeat | null,
): number | null {
  const [turn, setTurn] = useState<number | null>(null);
  const songRef = useRef(getSong);
  useEffect(() => {
    songRef.current = getSong;
  });

  useEffect(() => {
    if (reducedMotion || rpm === undefined) return;
    let raf = 0;
    let shown: number | null = null;
    let song: { beat: SongBeat; at: number } | null = null;
    const poll = (): void => {
      const beat = songRef.current?.() ?? null;
      song = beat ? { beat, at: performance.now() } : null;
    };
    const tick = (): void => {
      raf = requestAnimationFrame(tick);
      const { state } = useSessionStore.getState();
      if (state.status !== 'running') return;
      const now = performance.now();
      const live =
        song && now - song.at < SONG_STALE_MS
          ? { ...song.beat, songSec: song.beat.songSec + (now - song.at) / 1000 }
          : null;
      const turns = cadenceTurns(rpm, state.segmentElapsedSec, live);
      const whole = turns === null ? null : Math.floor(turns);
      if (whole !== shown) {
        shown = whole;
        setTurn(whole);
      }
    };
    poll();
    const timer = setInterval(poll, SONG_POLL_MS);
    tick();
    return () => {
      clearInterval(timer);
      cancelAnimationFrame(raf);
    };
  }, [rpm, reducedMotion]);

  return reducedMotion || rpm === undefined ? null : turn;
}
