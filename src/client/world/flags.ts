/**
 * Switches of this device, off by default except `tabliczka`. A ride opened with `?musicClock=1` (or
 * `?sceneKit=1`) in the address, before or inside the hash route, turns that switch on for this
 * device and remembers it; one opened with `=0` turns it off again. The /dev page has the same
 * switches. Rides without them behave exactly as before.
 *
 * - `musicClock`: the world follows the beat and parts of a song with a cue sheet.
 * - `sceneKit`: an Experience's moments and chapter transitions (Scene Kit phase 1).
 * - `pustynia`: preview switch of the Desert Experiences; released, so it changes nothing now.
 * - `tabliczka`: the new ride HUD (`training/hud/v4`), ON by default since 27.12.2026; a first
 *   ride opens in the World. `?tabliczka=0` (or /dev) brings the old ride screen back.
 */

export type WorldFlag = 'musicClock' | 'sceneKit' | 'pustynia' | 'tabliczka';

export const FLAG_KEYS: Readonly<Record<WorldFlag, string>> = {
  musicClock: 'hc.flag.musicClock',
  sceneKit: 'hc.flag.sceneKit',
  pustynia: 'hc.flag.pustynia',
  tabliczka: 'hc.flag.tabliczka',
};
/** On unless the rider switched it off; an "off" is therefore stored, not just forgotten. */
const DEFAULT_ON: ReadonlySet<WorldFlag> = new Set(['tabliczka']);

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

function store(flag: WorldFlag, on: boolean): void {
  if (on) localStorage.setItem(FLAG_KEYS[flag], '1');
  else if (DEFAULT_ON.has(flag)) localStorage.setItem(FLAG_KEYS[flag], '0');
  else localStorage.removeItem(FLAG_KEYS[flag]);
}

/** What this device remembers, or the switch's default. */
export function flagStored(flag: WorldFlag): boolean {
  try {
    const value = localStorage.getItem(FLAG_KEYS[flag]);
    return DEFAULT_ON.has(flag) ? value !== '0' : value === '1';
  } catch {
    return DEFAULT_ON.has(flag);
  }
}

/** Whether a switch is on (the address wins and is remembered). */
export function flagEnabled(flag: WorldFlag): boolean {
  if (typeof window === 'undefined') return false;
  const param = flagParam(flag, window.location.search, window.location.hash);
  if (param === undefined) return flagStored(flag);
  try {
    store(flag, param);
  } catch {
    // storage blocked: the address still decides for this visit
  }
  return param;
}

export const musicClockEnabled = (): boolean => flagEnabled('musicClock');
export const sceneKitEnabled = (): boolean => flagEnabled('sceneKit');

/** Sets a switch for this device (the /dev page); false when storage is blocked. */
export function setFlag(flag: WorldFlag, on: boolean): boolean {
  try {
    store(flag, on);
    return true;
  } catch {
    return false;
  }
}
