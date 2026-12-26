import { resolveCoachVoice } from '../../domain/settings';
import { getSettingsSnapshot } from '../data/useSettings';

/**
 * Plays the coach's recordings through one AudioContext of its own: the closing line outlives the
 * ride screen, whose beeps close theirs. Nothing here may ever disturb a ride, so errors are silent.
 */
let ctx: AudioContext | undefined;
let playing: { source: AudioBufferSourceNode; done: () => void } | undefined;

function context(): AudioContext | undefined {
  try {
    if (typeof AudioContext === 'undefined') return undefined;
    if (!ctx || ctx.state === 'closed') ctx = new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    return ctx;
  } catch {
    return undefined;
  }
}

/** Inside the tap that starts a ride: an iPhone lets audio start only there. Off = does nothing. */
export function primeVoice(): void {
  if (resolveCoachVoice(getSettingsSnapshot()).on) context();
}

export async function decodeVoice(data: ArrayBuffer): Promise<AudioBuffer> {
  const c = context();
  if (!c) throw new Error('No audio');
  return c.decodeAudioData(data);
}

/** Says a line; `onEnd` is called once, when it is over or cut. False = nothing is heard. */
export function playVoice(buffer: AudioBuffer, volume: number, onEnd: () => void): boolean {
  stopVoice();
  const c = context();
  // A context still waiting for a tap would say the line much later, at the wrong moment.
  if (!c || c.state !== 'running') return false;
  try {
    const source = c.createBufferSource();
    const gain = c.createGain();
    gain.gain.value = volume;
    source.buffer = buffer;
    source.connect(gain);
    gain.connect(c.destination);
    const mine = {
      source,
      done: (): void => {
        if (playing !== mine) return;
        playing = undefined;
        onEnd();
      },
    };
    source.onended = mine.done;
    source.start();
    playing = mine;
    return true;
  } catch {
    return false;
  }
}

export function stopVoice(): void {
  const now = playing;
  if (!now) return;
  now.done();
  try {
    now.source.stop();
  } catch {
    // Already over.
  }
}

/** Waits for the browser to let the context run (a tap was given); false when it does not. */
export async function voiceReady(): Promise<boolean> {
  const c = context();
  if (!c) return false;
  if (c.state !== 'running') await c.resume().catch(() => undefined);
  return (c.state as AudioContextState) === 'running';
}
