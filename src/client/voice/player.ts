import { resolveCoachVoice } from '../../domain/settings';
import { getSettingsSnapshot } from '../data/useSettings';

/**
 * Plays the coach's recordings through one AudioContext of its own: the closing line outlives the
 * ride screen, whose beeps close theirs. Nothing here may ever disturb a ride, so errors are silent.
 */
let ctx: AudioContext | undefined;
let playing: { sources: AudioBufferSourceNode[]; done: () => void } | undefined;

/** Lets the audio thread take a whole phrase before its first sound is due. */
const PHRASE_DELAY_SEC = 0.05;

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
  return playPhrase([{ buffer, atSec: 0 }], volume, onEnd);
}

/** Says recordings at exact times (seconds from now, on the audio clock) as one line. */
export function playPhrase(
  clips: readonly { buffer: AudioBuffer; atSec: number }[],
  volume: number,
  onEnd: () => void,
): boolean {
  stopVoice();
  const c = context();
  // A context still waiting for a tap would say the line much later, at the wrong moment.
  if (!c || c.state !== 'running') return false;
  const sources: AudioBufferSourceNode[] = [];
  try {
    const gain = c.createGain();
    gain.gain.value = volume;
    gain.connect(c.destination);
    const mine = {
      sources,
      done: (): void => {
        if (playing !== mine) return;
        playing = undefined;
        onEnd();
      },
    };
    const from = c.currentTime + (clips.length > 1 ? PHRASE_DELAY_SEC : 0);
    let left = clips.length;
    for (const { buffer, atSec } of clips) {
      const source = c.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      source.onended = () => {
        if (--left === 0) mine.done();
      };
      source.start(from + atSec);
      sources.push(source);
    }
    playing = mine;
    return true;
  } catch {
    silence(sources);
    return false;
  }
}

export function stopVoice(): void {
  const now = playing;
  if (!now) return;
  now.done();
  silence(now.sources);
}

/** Also those that have not begun yet. */
function silence(sources: readonly AudioBufferSourceNode[]): void {
  for (const source of sources) {
    try {
      source.stop();
    } catch {
      // Already over.
    }
  }
}

/** Waits for the browser to let the context run (a tap was given); false when it does not. */
export async function voiceReady(): Promise<boolean> {
  const c = context();
  if (!c) return false;
  if (c.state !== 'running') await c.resume().catch(() => undefined);
  return (c.state as AudioContextState) === 'running';
}
