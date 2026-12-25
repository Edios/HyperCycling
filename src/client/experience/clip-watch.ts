/**
 * Is a clip cheap enough for this device? Judged on what the menu feels: the time a frame takes
 * from the page, and whether frames come on time. First less resolution, then no clip at all.
 */

const WINDOW_FRAMES = 30;
/** The first frames build shaders and textures. */
const WARM_UP_FRAMES = 8;
/** One frame (after the first) that held the page this long is already a visible hitch. */
export const HITCH_MS = 120;
const MAX_HITCHES = 2;
/** Average time a frame may take from the page. */
export const COST_MAX_MS = 10;
/** Average time between frames; the clip asks for 33 ms. */
export const GAP_MAX_MS = 45;
/** A longer gap: the tab was hidden, which says nothing about speed. */
const PAUSE_MS = 1000;
const SCALES = [0.75, 0.5];

export interface ClipWatch {
  /** Every drawn frame: ms since the previous one and ms it took. A number = the new scale. */
  onFrame(gapMs: number, costMs: number): number | 'slow' | undefined;
  /** Out of sight: forget the window. */
  pause(): void;
}

export function createClipWatch(): ClipWatch {
  let seen = 0;
  let frames = 0;
  let gaps = 0;
  let costs = 0;
  let hitches = 0;
  let step = 0;
  const reset = (): void => {
    frames = 0;
    gaps = 0;
    costs = 0;
  };
  return {
    pause: reset,
    onFrame(gapMs, costMs) {
      seen += 1;
      if (gapMs > PAUSE_MS) {
        reset();
        return undefined;
      }
      if (seen > 1 && costMs > HITCH_MS) {
        hitches += 1;
        if (hitches >= MAX_HITCHES) return 'slow';
      }
      if (seen <= WARM_UP_FRAMES) return undefined;
      frames += 1;
      gaps += gapMs;
      costs += costMs;
      if (frames < WINDOW_FRAMES) return undefined;
      const bad = costs / frames > COST_MAX_MS || gaps / frames > GAP_MAX_MS;
      reset();
      if (!bad) return undefined;
      const scale = SCALES[step];
      step += 1;
      return scale ?? 'slow';
    },
  };
}
