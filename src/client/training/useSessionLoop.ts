import { useEffect } from 'react';
import { useSessionStore } from './session-store';

/** A hidden tab draws no frames, but its timers still run (at least once a minute). */
export const HEARTBEAT_MS = 1000;

/**
 * Drives the engine with requestAnimationFrame while a runtime is loaded. Events are published
 * by the store itself (see `subscribeSessionEvents`), so each one is delivered exactly once.
 * A slow timer beside it tells a hidden tab, where the ride goes on, from a sleeping computer.
 */
export function useSessionLoop(): void {
  const loaded = useSessionStore((s) => s.runtime !== undefined);

  useEffect(() => {
    if (!loaded) return;
    let frame = 0;
    const loop = (): void => {
      frame = requestAnimationFrame(loop); // schedule first: a failing tick must not stop the loop
      try {
        useSessionStore.getState().tick();
      } catch (err) {
        console.error('Session tick failed', err);
      }
    };
    frame = requestAnimationFrame(loop);
    const beat = setInterval(() => useSessionStore.getState().heartbeat(), HEARTBEAT_MS);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(beat);
    };
  }, [loaded]);
}
