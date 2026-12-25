/**
 * Experimental World switches, off by default. A ride opened with `?musicClock=1` (or
 * `?sceneKit=1`) in the address, before or inside the hash route, turns that switch on for this
 * device and remembers it; one opened with `=0` turns it off again. The /dev page has the same
 * switches. Rides without them behave exactly as before.
 *
 * - `musicClock`: the world follows the beat and parts of a song with a cue sheet.
 * - `sceneKit`: an Experience's moments and chapter transitions (Scene Kit phase 1).
 * - `pustynia`: the unreleased Desert Experience (and its workouts) shows up in the lists.
 * - `tabliczka`: the new ride HUD (`training/hud/v4`), where it has the layout; the rest stays v3.
 */

export type WorldFlag = 'musicClock' | 'sceneKit' | 'pustynia' | 'tabliczka';

export const FLAG_KEYS: Readonly<Record<WorldFlag, string>> = {
  musicClock: 'hc.flag.musicClock',
  sceneKit: 'hc.flag.sceneKit',
  pustynia: 'hc.flag.pustynia',
  tabliczka: 'hc.flag.tabliczka',
};
export const MUSIC_CLOCK_KEY = FLAG_KEYS.musicClock;
export const SCENE_KIT_KEY = FLAG_KEYS.sceneKit;

const ON = new Set(['', '1', 'on', 'true', 'yes']);
const OFF = new Set(['0', 'off', 'false', 'no']);

/** `?<flag>` in the address; undefined = not given. */
export function flagParam(flag: WorldFlag, search: string, hash: string): boolean | undefined {
  const q = hash.indexOf('?');
  for (const part of [search, q >= 0 ? hash.slice(q) : '']) {
    const value = new URLSearchParams(part).get(flag);
    if (value === null) continue;
    const v = value.toLowerCase();
    if (ON.has(v)) return true;
    if (OFF.has(v)) return false;
  }
  return undefined;
}

export const musicClockParam = (search: string, hash: string): boolean | undefined =>
  flagParam('musicClock', search, hash);

/** Whether a switch is on (the address wins and is remembered). */
export function flagEnabled(flag: WorldFlag): boolean {
  if (typeof window === 'undefined') return false;
  const param = flagParam(flag, window.location.search, window.location.hash);
  const key = FLAG_KEYS[flag];
  try {
    if (param !== undefined) {
      if (param) localStorage.setItem(key, '1');
      else localStorage.removeItem(key);
      return param;
    }
    return localStorage.getItem(key) === '1';
  } catch {
    return param ?? false;
  }
}

export const musicClockEnabled = (): boolean => flagEnabled('musicClock');
export const sceneKitEnabled = (): boolean => flagEnabled('sceneKit');

/** Sets a switch for this device (the /dev page); false when storage is blocked. */
export function setFlag(flag: WorldFlag, on: boolean): boolean {
  try {
    if (on) localStorage.setItem(FLAG_KEYS[flag], '1');
    else localStorage.removeItem(FLAG_KEYS[flag]);
    return true;
  } catch {
    return false;
  }
}
