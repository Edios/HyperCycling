import { resistanceChange } from '../../domain/coach';
import type { Segment } from '../../domain/segments';
import { primeVoice } from '../voice/player';

export type SectionSound = 'up' | 'down' | 'go';

/** The sound of a section change: by the direction of the effort, as the coach cue and HUD see it. */
export function sectionSound(prev: Segment | undefined, next: Segment | undefined): SectionSound {
  if (!prev || !next) return 'go';
  const change = resistanceChange(
    prev.effortEnd,
    prev.ftpPctEnd,
    next.effortStart,
    next.ftpPctStart,
  );
  return change === 'add' ? 'up' : change === 'ease' ? 'down' : 'go';
}

export interface Sound {
  tick(): void;
  segment(change: SectionSound): void;
  finish(): void;
  setEnabled(enabled: boolean): void;
  /** Creates/resumes the AudioContext; call from a user gesture (Start). */
  unlock(): void;
  /** Closes the AudioContext (screen unmount). */
  dispose(): void;
}

const TICK = { hz: 660, sec: 0.12 };
const SEGMENT = { hz: 880, sec: 0.25 };
const FINISH_TONES = [660, 880, 1100];
const FINISH_STEP_SEC = 0.18;
const TAIL_SEC = 0.02;
/** The files are mastered near full scale; this keeps them under the coach voice. */
const FILE_VOLUME = 0.5;

type Name = SectionSound | 'tick' | 'finish';
const NAMES: readonly Name[] = ['tick', 'go', 'up', 'down', 'finish'];

// Decoded once for the app's life: an AudioBuffer is not tied to the context that decoded it.
const buffers = new Map<Name, AudioBuffer>();
const loading = new Set<Name>();

/** Loads what is still missing (`public/sfx`, precached by the service worker for offline rides). */
function loadSounds(c: AudioContext): void {
  for (const name of NAMES) {
    if (buffers.has(name) || loading.has(name)) continue;
    loading.add(name);
    void (async () => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}sfx/${name}.mp3`);
        if (!res.ok) throw new Error(`Sound ${name} is not available`);
        buffers.set(name, await c.decodeAudioData(await res.arrayBuffer()));
      } catch {
        // The synthesized beep stands in; the next call tries again.
      } finally {
        loading.delete(name);
      }
    })();
  }
}

let primed: AudioContext | undefined;

/**
 * Creates and resumes the AudioContext inside the tap that leads to the ride screen: an iPhone lets
 * audio start only from a user gesture, and the single Start is pressed before that screen exists.
 */
export function primeSound(): void {
  primeVoice();
  try {
    if (typeof AudioContext === 'undefined') return;
    if (!primed || primed.state === 'closed') primed = new AudioContext();
    if (primed.state === 'suspended') void primed.resume().catch(() => undefined);
    loadSounds(primed);
  } catch {
    // Sound must never hold up a ride.
  }
}

/**
 * The ride's sounds, with sine beeps while a file is not there. The AudioContext is created lazily
 * so it can start on a user gesture.
 */
export function createSound(ctx?: AudioContext): Sound {
  let ac = ctx;
  let enabled = true;
  /** Context time when the last file is over. */
  let busyUntil = 0;

  const context = (): AudioContext | undefined => {
    if (!ac && primed && primed.state !== 'closed') ac = primed;
    if (!ac) {
      try {
        ac = typeof AudioContext === 'undefined' ? undefined : new AudioContext();
      } catch {
        ac = undefined;
      }
    }
    if (ac && ac.state === 'suspended') void ac.resume().catch(() => undefined);
    if (ac) loadSounds(ac);
    return ac;
  };

  const beep = (hz: number, sec: number, offsetSec = 0, volume = 0.2): void => {
    if (!enabled) return;
    try {
      const c = context();
      if (!c) return;
      const at = c.currentTime + offsetSec;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(volume, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + sec);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(at);
      osc.stop(at + sec + TAIL_SEC);
    } catch {
      // Sound must never disturb the workout.
    }
  };

  /** Plays the file; false when it is not loaded (or cannot be played), so a beep is due. */
  const play = (name: Name): boolean => {
    if (!enabled) return true;
    try {
      const c = context();
      const buffer = buffers.get(name);
      if (!c || !buffer) return false;
      const source = c.createBufferSource();
      const gain = c.createGain();
      gain.gain.value = FILE_VOLUME;
      source.buffer = buffer;
      source.connect(gain);
      gain.connect(c.destination);
      source.start();
      busyUntil = c.currentTime + buffer.duration;
      return true;
    } catch {
      return false;
    }
  };

  return {
    tick() {
      if (!play('tick')) beep(TICK.hz, TICK.sec);
    },
    segment(change) {
      if (!play(change)) beep(SEGMENT.hz, SEGMENT.sec, 0, 0.24);
    },
    finish() {
      if (play('finish')) return;
      FINISH_TONES.forEach((hz, i) => beep(hz, 0.22, i * FINISH_STEP_SEC, 0.24));
    },
    setEnabled(b) {
      enabled = b;
    },
    unlock() {
      primeVoice();
      context();
    },
    dispose() {
      const c = ac;
      ac = undefined;
      if (!c || c.state === 'closed') return;
      const close = (): void => void c.close().catch(() => undefined);
      const leftSec = busyUntil - c.currentTime;
      if (!(leftSec > 0)) return close();
      // The finish sound goes on over the summary; a new ride must not get this context.
      if (primed === c) primed = undefined;
      setTimeout(close, leftSec * 1000);
    },
  };
}
