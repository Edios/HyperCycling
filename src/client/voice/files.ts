import type { Lang } from '../../domain/lang';
import type { CoachVoiceSettings } from '../../domain/settings';
import { COUNT_CLIPS, type CountClipId } from '../../domain/cadence-count';
import {
  HAND_LINES,
  VOICE_LINES,
  type VoiceLineId,
  type VoiceSeconds,
} from '../../domain/coach-voice';
import manifest from './manifest.json';

/** Folder of one voice in `public/voice`. */
export type VoicePack = 'pl-m' | 'pl-f' | 'en-m' | 'en-f';

export function packFor(lang: Lang, voice: CoachVoiceSettings['voice']): VoicePack {
  return `${lang}-${voice === 'female' ? 'f' : 'm'}`;
}

export function secondsOf(pack: VoicePack): VoiceSeconds {
  return manifest.seconds[pack];
}

/** Every recording of a voice: the lines and the pieces of the cadence count. */
export type VoiceFileId = VoiceLineId | CountClipId;
export const VOICE_FILES: readonly VoiceFileId[] = [
  ...VOICE_LINES,
  // The newest lines: only once every voice has them (the manifest lists what is recorded).
  ...HAND_LINES.filter((id) => Object.values(manifest.seconds).every((voice) => id in voice)),
  ...COUNT_CLIPS,
];

/** Own cache, apart from the app's versions: an update of the app does not download them again. */
const PREFIX = 'hypercycling-voice-';
const CACHE = PREFIX + manifest.version;

async function openCache(): Promise<Cache | undefined> {
  try {
    return typeof caches === 'undefined' ? undefined : await caches.open(CACHE);
  } catch {
    return undefined; // storage blocked: the recordings come from the network
  }
}

/** One recording, from the cache or the network (then kept for offline rides). */
export async function loadLine(pack: VoicePack, id: VoiceFileId): Promise<ArrayBuffer> {
  const url = `${import.meta.env.BASE_URL}voice/${pack}/${id}.mp3`;
  const cache = await openCache();
  const hit = await cache?.match(url).catch(() => undefined);
  if (hit) return hit.arrayBuffer();
  const res = await fetch(url);
  // A server that answers a missing file with a page must not fill the cache with it.
  if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('audio/')) {
    throw new Error(`Voice recording ${pack}/${id} is not available`);
  }
  await cache?.put(url, res.clone()).catch(() => undefined);
  return res.arrayBuffer();
}

/** The recordings of a voice (all, or `ids` in their order), a few at a time. A failed one is left out: that line is silent. */
export async function loadPack(
  pack: VoicePack,
  onLine: (id: VoiceFileId, data: ArrayBuffer) => void | Promise<void> = () => undefined,
  cancelled: () => boolean = () => false,
  ids: readonly VoiceFileId[] = VOICE_FILES,
): Promise<void> {
  const queue = [...ids];
  const worker = async (): Promise<void> => {
    for (let id = queue.shift(); id && !cancelled(); id = queue.shift()) {
      try {
        await onLine(id, await loadLine(pack, id));
      } catch (err) {
        console.warn('Voice recording left out', err);
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
}

/** Drops the recordings of older versions. */
export async function dropOldVoiceCaches(): Promise<void> {
  try {
    if (typeof caches === 'undefined') return;
    const old = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE);
    await Promise.all(old.map((k) => caches.delete(k)));
  } catch {
    // Only housekeeping.
  }
}
