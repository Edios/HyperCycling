import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useSettings } from '../data/useSettings';
import { useMediaQuery } from '../training/useMediaQuery';
import { useReducedMotion } from '../training/useReducedMotion';

/**
 * When the Experience pictures may move. Two answers: `motion` (doors opening, chapters turning by
 * themselves) and `clips` (the world engine drawing them live, which costs battery and GPU time).
 * Without clips the still pictures of the same scenes stay; nothing on the way to a ride waits.
 */

export const MOTION_KEY = 'hc.experience.motion';
/** The device drew a clip too slowly: no more tries until the app is opened again. */
const SLOW_KEY = 'hc.experience.clipsSlow';

/** At or under this charge, without a charger, nothing extra is drawn. */
export const LOW_BATTERY = 0.2;
/** Fewer than this many cores or GB of memory: a weak device (unknown = not weak). */
const MIN_CORES = 4;
const MIN_MEMORY_GB = 4;

export interface ClipEnv {
  /** The rider's own switch on the Experience screens. */
  calm: boolean;
  reducedMotion: boolean;
  saveData: boolean;
  /** undefined = the browser does not tell. */
  battery: { level: number; charging: boolean } | undefined;
  cores: number | undefined;
  memoryGb: number | undefined;
  /** World quality set to Low by the rider. */
  lowQuality: boolean;
  slowBefore: boolean;
}

export type ClipBlock = 'motion' | 'calm' | 'data' | 'battery' | 'weak' | 'slow';

/** Why no clip may play here; undefined = it may. */
export function clipBlock(e: ClipEnv): ClipBlock | undefined {
  if (e.reducedMotion) return 'motion';
  if (e.calm) return 'calm';
  if (e.saveData) return 'data';
  if (e.battery && !e.battery.charging && e.battery.level <= LOW_BATTERY) return 'battery';
  if (e.lowQuality) return 'weak';
  if (e.cores !== undefined && e.cores < MIN_CORES) return 'weak';
  if (e.memoryGb !== undefined && e.memoryGb < MIN_MEMORY_GB) return 'weak';
  if (e.slowBefore) return 'slow';
  return undefined;
}

interface BatteryLike extends EventTarget {
  level: number;
  charging: boolean;
}
type ClipNavigator = Navigator & {
  connection?: { saveData?: boolean };
  deviceMemory?: number;
  getBattery?: () => Promise<BatteryLike>;
};

/** 'asking' until the browser answers; undefined when it has no such API. */
function useBattery(): ClipEnv['battery'] | 'asking' {
  const [battery, setBattery] = useState<ClipEnv['battery'] | 'asking'>(() =>
    typeof (navigator as ClipNavigator).getBattery === 'function' ? 'asking' : undefined,
  );
  useEffect(() => {
    let live = true;
    let source: BatteryLike | undefined;
    const read = (): void => {
      if (live && source) setBattery({ level: source.level, charging: source.charging });
    };
    (navigator as ClipNavigator)
      .getBattery?.()
      .then((b) => {
        source = b;
        read();
        if (!live) return;
        b.addEventListener('levelchange', read);
        b.addEventListener('chargingchange', read);
      })
      .catch(() => {
        if (live) setBattery(undefined);
      });
    return () => {
      live = false;
      source?.removeEventListener('levelchange', read);
      source?.removeEventListener('chargingchange', read);
    };
  }, []);
  return battery;
}

const listeners = new Set<() => void>();
const changed = (): void => listeners.forEach((l) => l());
function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
// Blocked storage: the choice still holds until the app is closed.
const memory = { calm: false, slow: false };

function readCalm(): boolean {
  try {
    return memory.calm || localStorage.getItem(MOTION_KEY) === 'calm';
  } catch {
    return memory.calm;
  }
}
function setCalm(calm: boolean): void {
  memory.calm = calm;
  try {
    if (calm) localStorage.setItem(MOTION_KEY, 'calm');
    else localStorage.removeItem(MOTION_KEY);
  } catch {
    // kept in memory only
  }
  changed();
}
function readSlow(): boolean {
  try {
    return memory.slow || sessionStorage.getItem(SLOW_KEY) === '1';
  } catch {
    return memory.slow;
  }
}

/** A clip could not keep up (or could not be drawn): stills for the rest of this visit. */
export function reportSlowClips(): void {
  memory.slow = true;
  try {
    sessionStorage.setItem(SLOW_KEY, '1');
  } catch {
    // kept in memory only
  }
  changed();
}

export function resetClipPolicyForTests(): void {
  setCalm(false);
  memory.slow = false;
  try {
    sessionStorage.removeItem(SLOW_KEY);
  } catch {
    // nothing stored
  }
  changed();
}

export interface ClipPolicy {
  motion: boolean;
  clips: boolean;
  block: ClipBlock | undefined;
  /** The system asks for no motion: the switch has nothing to offer. */
  fixed: boolean;
  toggle(): void;
}

export function useClipPolicy(): ClipPolicy {
  const { settings, loaded } = useSettings();
  const reducedMotion = useReducedMotion();
  const reducedData = useMediaQuery('(prefers-reduced-data: reduce)');
  const battery = useBattery();
  const calm = useSyncExternalStore(subscribe, readCalm);
  const slowBefore = useSyncExternalStore(subscribe, readSlow);
  const nav = navigator as ClipNavigator;
  const block = clipBlock({
    calm,
    reducedMotion,
    saveData: reducedData || nav.connection?.saveData === true,
    battery: battery === 'asking' ? undefined : battery,
    cores: nav.hardwareConcurrency,
    memoryGb: nav.deviceMemory,
    lowQuality: settings.hyperrideQuality === 'low',
    slowBefore,
  });
  const toggle = useCallback(() => setCalm(!readCalm()), []);
  return {
    motion: !reducedMotion && !calm,
    clips: loaded && battery !== 'asking' && block === undefined,
    block,
    fixed: reducedMotion,
    toggle,
  };
}
