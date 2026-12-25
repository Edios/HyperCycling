import { useEffect, useRef } from 'react';
import { buildWorldFrame } from '../world/frame';
import { createPathModel } from '../world/path-model';
import type { WorldRenderer } from '../world/world';
import { WORLDS } from '../world/worlds';
import { clipFrame, type ClipFeed, type Shot } from './clip-feed';
import { reportSlowClips } from './clip-policy';
import { createClipWatch } from './clip-watch';
import { softwareDrawing } from './gpu';
import styles from './LiveClip.module.css';

export interface LiveClipProps {
  feed: ClipFeed;
  /** Played one after another, then from the start. Keep the same array while it is unchanged. */
  shots: readonly Shot[];
  /** The scene about to show: put its still picture underneath, the clip fades through it. */
  onLook?(look: string): void;
  /** Wait before anything is loaded, so passing over a door costs nothing. */
  delayMs?: number;
}

/** Enough for a clip, half the work of a full 60. */
const FRAME_MS = 1000 / 30;
/** Fade to the still under the clip and back; also in the CSS. */
const FADE_MS = 350;
/** Frames drawn unseen after a jump, while the world settles in the new place. */
const SETTLE_FRAMES = 3;
const MAX_DT_SEC = 0.1;
/** Shaders that never report ready must not leave the clip waiting for good. */
const PREPARE_MAX_MS = 8000;

/** Runs when the browser has nothing better to do (Safari has no idle callback: next task). */
function whenIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(run, { timeout: 2000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(run, 0);
  return () => clearTimeout(id);
}

/**
 * A short moving fragment of a ride, drawn by the ride's own world engine. It lies over a still
 * picture of the same scene and only ever adds to it: it starts when the browser is idle, stops
 * when the tab or the clip is out of sight, and gives up for this visit on a device that cannot
 * draw it with ease. Nothing waits for it.
 */
export function LiveClip({ feed, shots, onLook, delayMs = 400 }: LiveClipProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const jumpRef = useRef<(() => void) | undefined>(undefined);
  const latest = useRef({ shots, onLook });
  useEffect(() => {
    const before = latest.current.shots;
    latest.current = { shots, onLook };
    if (before !== shots) jumpRef.current?.();
  }, [shots, onLook]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let cancelled = false;
    let raf = 0;
    let world: WorldRenderer | undefined;
    let cancelIdle = (): void => undefined;
    const cleanups: (() => void)[] = [];

    const giveUp = (why: string, err?: unknown): void => {
      if (cancelled) return;
      if (err !== undefined) console.warn(`Experience clip stopped: ${why}`, err);
      stop();
      reportSlowClips();
    };
    const stop = (): void => {
      cancelled = true;
      cancelAnimationFrame(raf);
      cancelIdle();
      jumpRef.current = undefined;
      for (const c of cleanups.splice(0)) c();
      canvas.dataset.shown = 'false';
      world?.dispose();
      world = undefined;
    };

    const begin = async (): Promise<void> => {
      if (softwareDrawing()) return giveUp('no graphics card');
      const w = await WORLDS[feed.world]();
      if (cancelled) return;
      cancelIdle = whenIdle(() => {
        try {
          run(w);
        } catch (err) {
          w.dispose();
          giveUp('the world did not start', err);
        }
      });
    };

    const run = (w: WorldRenderer): void => {
      if (cancelled) return;
      const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      const started = performance.now();
      w.init(canvas, touch ? 'low' : 'high');
      world = w;
      const resize = (): void => w.resize(canvas.clientWidth, canvas.clientHeight);
      resize();
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(resize);
        ro.observe(canvas);
        cleanups.push(() => ro.disconnect());
      }
      let inView = true;
      if (typeof IntersectionObserver !== 'undefined') {
        const io = new IntersectionObserver((entries) => {
          inView = entries.at(-1)?.isIntersecting ?? true;
        });
        io.observe(canvas);
        cleanups.push(() => io.disconnect());
      }
      const onLost = (e: Event): void => {
        e.preventDefault();
        giveUp('context lost');
      };
      canvas.addEventListener('webglcontextlost', onLost);
      cleanups.push(() => canvas.removeEventListener('webglcontextlost', onLost));

      const path = createPathModel({ rand: Math.random });
      const watch = createClipWatch();
      let index = 0;
      let sec = latest.current.shots[0]?.fromSec ?? 0;
      let settle = SETTLE_FRAMES;
      let last = started;
      /** Set while fading out: when to cut to the next shot. */
      let cutAt: number | undefined;

      const draw = (dtSec: number): void => {
        const input = clipFrame(feed, sec);
        path.onFrame({
          dist: w.distance,
          speed: w.speed,
          workoutSec: sec,
          segments: input.segments,
          segmentIndex: input.state.segmentIndex,
          running: true,
        });
        w.update(buildWorldFrame(input, { dtSec, speed: w.speed, path }));
      };
      /** Fades out over the still of the shot `to`, then cuts to it. */
      const go = (to: number, now: number): void => {
        const { shots: list, onLook: tell } = latest.current;
        index = list.length > 0 ? to % list.length : 0;
        const shot = list[index];
        if (!shot) return;
        tell?.(shot.look);
        canvas.dataset.shown = 'false';
        cutAt = now + FADE_MS;
      };
      jumpRef.current = () => go(0, performance.now());

      const loop = (now: number): void => {
        raf = requestAnimationFrame(loop);
        const gap = now - last;
        if (gap < FRAME_MS - 4) return;
        last = now;
        if (!inView) {
          watch.pause();
          return;
        }
        const dtSec = Math.min(MAX_DT_SEC, Math.max(0, gap / 1000));
        sec += dtSec;
        if (cutAt !== undefined && now >= cutAt) {
          cutAt = undefined;
          sec = latest.current.shots[index]?.fromSec ?? sec;
          settle = SETTLE_FRAMES;
        }
        const before = performance.now();
        try {
          draw(dtSec);
        } catch (err) {
          giveUp('a frame failed', err);
          return;
        }
        const verdict = watch.onFrame(gap, performance.now() - before);
        if (verdict === 'slow') return giveUp('too slow');
        if (verdict !== undefined) w.setRenderScale?.(verdict);
        if (cutAt !== undefined) return;
        if (settle > 0) {
          settle -= 1;
          if (settle === 0) canvas.dataset.shown = 'true';
        }
        const shot = latest.current.shots[index];
        if (shot && sec - shot.fromSec >= shot.lengthSec) go(index + 1, now);
      };
      // The shaders are built beside the page; the clip only starts when they are ready.
      const start = (): void => {
        if (cancelled) return;
        latest.current.onLook?.(latest.current.shots[0]?.look ?? '');
        last = performance.now();
        raf = requestAnimationFrame(loop);
      };
      void Promise.race([
        w.prepare?.(),
        new Promise((done) => setTimeout(done, PREPARE_MAX_MS)),
      ]).then(start, start);
    };

    const timer = setTimeout(() => {
      cancelIdle = whenIdle(() => {
        begin().catch((err: unknown) => giveUp('the world could not be loaded', err));
      });
    }, delayMs);
    cleanups.push(() => clearTimeout(timer));
    return stop;
  }, [feed, delayMs]);

  // A new canvas per ride: a disposed renderer leaves its canvas with a lost context.
  return (
    <canvas
      key={feed.theme.id}
      ref={canvasRef}
      className={styles.clip}
      data-testid="experience-clip"
      data-shown="false"
      aria-hidden="true"
    />
  );
}
