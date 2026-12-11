/**
 * Experimental World switches, off by default. A ride opened with `?musicClock=1` in the address
 * (before or inside the hash route) turns the music clock on for this device and remembers it; one
 * opened with `?musicClock=0` turns it off again. Rides without the flag behave exactly as before.
 */

export const MUSIC_CLOCK_KEY = 'hc.flag.musicClock';

const ON = new Set(['', '1', 'on', 'true', 'yes']);
const OFF = new Set(['0', 'off', 'false', 'no']);

/** `?musicClock` in the address; undefined = not given. */
export function musicClockParam(search: string, hash: string): boolean | undefined {
  const q = hash.indexOf('?');
  for (const part of [search, q >= 0 ? hash.slice(q) : '']) {
    const value = new URLSearchParams(part).get('musicClock');
    if (value === null) continue;
    const v = value.toLowerCase();
    if (ON.has(v)) return true;
    if (OFF.has(v)) return false;
  }
  return undefined;
}

/** Whether the world's music clock is on (the address wins and is remembered). */
export function musicClockEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  const param = musicClockParam(window.location.search, window.location.hash);
  try {
    if (param !== undefined) {
      if (param) localStorage.setItem(MUSIC_CLOCK_KEY, '1');
      else localStorage.removeItem(MUSIC_CLOCK_KEY);
      return param;
    }
    return localStorage.getItem(MUSIC_CLOCK_KEY) === '1';
  } catch {
    return param ?? false;
  }
}
