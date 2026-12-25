import { DEFAULT_EFFORT_TABLE, effortRow } from '../../domain/effort';
import { browserDeviceEnv, collectDeviceInfo, UNAVAILABLE } from '../diagnostics/device-info';
import type { CinemaPick } from './cinema';
import { FOV_NORMAL } from './frame';
import type { WorldFrame, WorldRenderer } from './world';
import { WORLDS } from './worlds';

/**
 * Can this device draw the Cinematic picture at 60 frames a second? The Desert world is drawn off
 * screen for about two and a half seconds, at the size of the window, dunes first and then the
 * canyon. After each frame one pixel is read back, which waits for the graphics card: the time of a
 * frame is known even when the screen's own rhythm would hide it. A slow device is found out after
 * a few frames and left alone.
 */

export const BENCHMARK_MS = 2500;
/** First frames of each scene: uploads and caches, not the steady speed. */
const WARM_UP_FRAMES = 12;
/** A frame of 60 a second is 16.7 ms, and the HUD, the browser and a video player need a part. */
export const MEDIAN_MAX_MS = 9;
export const SLOW_MAX_MS = 14;
/** A screen (or a battery saver) slower than about 50 a second gains nothing from Cinematic. */
export const GAP_MAX_MS = 20.5;
/** This many frames over HOPELESS_MS end the measurement at once. */
const HOPELESS_MS = 34;
const HOPELESS_FRAMES = 3;
const MIN_SAMPLES = 30;
/** A longer gap between frames: the tab was hidden, so the measurement says nothing. */
const PAUSE_MS = 1000;
/** Shaders not ready by then: try again another time. */
const PREPARE_MAX_MS = 6000;

/** Giving the memory back takes a tenth of a second or so: not while the ride screen opens. */
const RELEASE_MS = 1500;

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

const at = (sorted: readonly number[], share: number): number =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? Infinity;

/** `costs`: ms to draw each frame; `gaps`: ms between them. Undefined = too little to tell. */
export function judgeCinema(
  costs: readonly number[],
  gaps: readonly number[],
): boolean | undefined {
  if (costs.length < MIN_SAMPLES) return undefined;
  const c = [...costs].sort((a, b) => a - b);
  const g = [...gaps].sort((a, b) => a - b);
  return at(c, 0.5) <= MEDIAN_MAX_MS && at(c, 0.9) <= SLOW_MAX_MS && at(g, 0.5) <= GAP_MAX_MS;
}

/** Phones, tablets and software drawing stay Light without a measurement. */
export function plainlyLight(gpu: string, touch: boolean): boolean {
  return touch || SOFTWARE.test(gpu);
}

const CHAPTERS = [
  { startSec: 0, look: 'dunes' },
  { startSec: 100, look: 'canyon' },
];

function frameOf(dtSec: number, workoutSec: number): WorldFrame {
  const flat = (): number => 0;
  const color = effortRow(8, DEFAULT_EFFORT_TABLE).color;
  return {
    dtSec,
    speedTarget: 45,
    effortColor: color,
    colorAtDepth: () => color,
    nextBlockInSec: null,
    effortGlow: 0.8,
    slopeTarget: 0,
    fovTarget: FOV_NORMAL,
    path: { curveX: flat, curveY: flat, slopeX: flat, slopeY: flat },
    workoutSec,
    segments: [],
    theme: { id: 'desert', chapters: CHAPTERS },
  };
}

/**
 * Decides for this device, or keeps `known` when it was measured on the same graphics card. The
 * answer is undefined when nothing could be learnt (stopped, tab hidden, no WebGL). `stop()` draws
 * nothing more from that moment, so a ride that starts meanwhile has the graphics card to itself.
 */
export function pickCinema(known: CinemaPick | undefined): {
  done: Promise<CinemaPick | undefined>;
  stop(): void;
} {
  let stopped = false;
  let cleanup: ((laterMs?: number) => void) | undefined;
  let finish: (v: boolean | undefined) => void = () => undefined;

  const measure = async (): Promise<boolean | undefined> => {
    const world: WorldRenderer = await WORLDS.desert();
    if (stopped) return undefined;
    const canvas = document.createElement('canvas');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    cleanup = (laterMs = 0) => {
      cleanup = undefined;
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      if (laterMs > 0) setTimeout(() => world.dispose(), laterMs);
      else world.dispose();
    };
    world.init(canvas, 'cinema');
    world.resize(window.innerWidth, window.innerHeight);
    const gl = canvas.getContext('webgl2');
    if (!gl) return undefined;
    const late = new Promise<'late'>((resolve) => {
      timer = setTimeout(() => resolve('late'), PREPARE_MAX_MS);
    });
    if ((await Promise.race([world.prepare?.(), late])) === 'late' || stopped) return undefined;

    return new Promise((resolve) => {
      finish = resolve;
      const costs: number[] = [];
      const gaps: number[] = [];
      const pixel = new Uint8Array(4);
      let start: number | undefined;
      let last = 0;
      let inScene = 0;
      let scene = 0;
      let hopeless = 0;
      const loop = (now: number): void => {
        start ??= now;
        const gap = last === 0 ? 0 : now - last;
        last = now;
        if (gap > PAUSE_MS) return resolve(undefined);
        const elapsed = now - start;
        if (elapsed >= BENCHMARK_MS) return resolve(judgeCinema(costs, gaps));
        const next = elapsed < BENCHMARK_MS / 2 ? 0 : 1;
        if (next !== scene) {
          scene = next;
          inScene = 0;
        }
        try {
          const before = performance.now();
          world.update(frameOf(Math.min(0.1, gap / 1000), scene === 0 ? 50 : 150));
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          const cost = performance.now() - before;
          // A lost context draws nothing in no time: those frames say nothing about the device.
          if (gl.isContextLost()) return resolve(undefined);
          inScene += 1;
          if (inScene > WARM_UP_FRAMES) {
            costs.push(cost);
            gaps.push(gap);
          }
          // the very first frame may still finish uploads; after it, slow is slow
          if (inScene > 1 && cost > HOPELESS_MS) hopeless += 1;
          if (hopeless >= HOPELESS_FRAMES) return resolve(false);
        } catch {
          // it cannot draw it at all, unless the context was taken away
          return resolve(gl.isContextLost() ? undefined : false);
        }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    });
  };

  const run = async (): Promise<CinemaPick | undefined> => {
    const info = collectDeviceInfo(browserDeviceEnv());
    if (!info.webgl2) return undefined;
    const gpu = info.gpuRenderer;
    if (known && (known.gpu === gpu || known.gpu === '')) return known;
    const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    if (plainlyLight(gpu === UNAVAILABLE ? '' : gpu, touch)) return { cinema: false, gpu };
    try {
      const cinema = await measure();
      return cinema === undefined || stopped ? undefined : { cinema, gpu };
    } catch (err) {
      console.warn('The Cinematic picture cannot be drawn here', err);
      return stopped ? undefined : { cinema: false, gpu };
    } finally {
      cleanup?.();
    }
  };

  return {
    done: run(),
    stop() {
      stopped = true;
      cleanup?.(RELEASE_MS);
      finish(undefined);
    },
  };
}
