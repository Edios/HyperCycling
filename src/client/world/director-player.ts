import type { MusicClock } from '../../domain/music-clock';
import {
  announceAt,
  newShot,
  sceneAt,
  shotAt,
  type DirectorPlan,
  type PlanAnnounce,
  type PlanScene,
  type Shot,
} from '../../domain/director';

/** The picture may run this much faster or slower than real time to get back in step. */
const MAX_STEER = 0.04;
/** Further off than this the picture jumps to the ride's time (a skipped block, a hidden tab). */
export const SNAP_SEC = 0.3;
/** The ride's time not moving for this long means it stands. */
const STALL_SEC = 0.4;

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

export interface FrameClock {
  /** `raw` = the time to follow, `ms` = the animation frame's own timestamp. Returns smooth time. */
  step(raw: number, ms: number, running: boolean): number;
}

/**
 * A clock for the picture. The ride's and the player's times are read somewhere inside a frame, so
 * they come in uneven steps and a camera driven by them trembles. This one runs on the frame
 * timestamps, which are even, and is steered gently towards the time it follows.
 */
export function createFrameClock(): FrameClock {
  let t = 0;
  let lastMs: number | null = null;
  let lastRaw: number | null = null;
  let err = 0;
  let still = 0;
  return {
    step(raw, ms, running) {
      const dt = lastMs === null ? 0 : Math.max(0, (ms - lastMs) / 1000);
      still = raw === lastRaw ? still + dt : 0;
      const first = lastMs === null;
      lastMs = ms;
      lastRaw = raw;
      const gap = raw - (t + dt);
      if (first || !running || still > STALL_SEC || Math.abs(gap) > SNAP_SEC) {
        err = 0;
        t = raw;
        return t;
      }
      err += (gap - err) * Math.min(1, dt * 2); // averages the uneven steps out
      t += dt * (1 + clamp(err * 0.6, -MAX_STEER, MAX_STEER));
      return t;
    },
  };
}

/**
 * How far the beat that is heard is ahead of the script's beat, seconds (at most half a beat either
 * way); 0 without a music clock or when another song plays than the scene was written for.
 */
export function beatOffset(
  scene: PlanScene,
  rideSec: number,
  music: MusicClock | undefined,
): number {
  if (!music || Math.abs(music.bpm / scene.bpm - 1) > 0.01) return 0;
  const written = (rideSec - scene.downbeatAt) / scene.beatSec;
  const d = music.beat + music.beatPhase - written;
  return (d - Math.round(d)) * scene.beatSec;
}

/** What the script asks of the world in this frame (one object, reused between frames). */
export interface DirectorFrame {
  scenes: readonly PlanScene[];
  /** Smooth ride time, on the beat of the song when its beat is known. */
  timeSec: number;
  running: boolean;
  shot: Shot;
  speed: number;
  /** Road covered since the start of the ride, by the script. */
  distance: number;
  announce: PlanAnnounce | undefined;
  /** Road covered when the announced effort starts. */
  announceDistance: number;
  /** Zone colour of the announced effort (set by the canvas, which knows the rider's colours). */
  announceColor?: string | undefined;
}

export interface DirectorPlayer {
  step(
    plan: DirectorPlan,
    input: { rideSec: number; running: boolean; music?: MusicClock | undefined },
    ms: number,
  ): DirectorFrame;
}

export function createDirectorPlayer(): DirectorPlayer {
  const clock = createFrameClock();
  let offset = 0;
  let lastMs: number | null = null;
  const out: DirectorFrame = {
    scenes: [],
    timeSec: 0,
    running: false,
    shot: newShot(),
    speed: 0,
    distance: 0,
    announce: undefined,
    announceDistance: 0,
  };
  return {
    step(plan, { rideSec, running, music }, ms) {
      const dt = lastMs === null ? 0 : Math.max(0, (ms - lastMs) / 1000);
      lastMs = ms;
      const ride = clock.step(rideSec, ms, running);
      const scene = sceneAt(plan.scenes, ride);
      if (running) {
        const want = scene ? beatOffset(scene, ride, music) : 0;
        offset += clamp(want - offset, -MAX_STEER * dt, MAX_STEER * dt);
      }
      const t = Math.max(0, ride + offset);
      out.scenes = plan.scenes;
      out.timeSec = t;
      out.running = running;
      shotAt(plan.moves, t, out.shot);
      out.speed = plan.speedAt(t);
      out.distance = plan.distanceAt(t);
      out.announce = announceAt(plan.announces, t);
      out.announceDistance = out.announce ? plan.distanceAt(out.announce.atSec) : 0;
      return out;
    },
  };
}

/** Further off the script's road than this, the world takes a new starting point instead. */
const REBASE_UNITS = 60;

export interface RoadFollower {
  /** Moves the rider; returns the speed. */
  step(frame: DirectorFrame, dtSec: number, speed: number, dist: number): number;
  /** Place on the world's road that belongs to a distance of the script. */
  placeOf(distance: number): number;
}

/**
 * Keeps the world's own road in step with the script, so that a gate placed on it is reached when
 * its effort starts. The world still starts and stops softly; what a stop leaves over is made up
 * by riding a little faster or slower.
 */
export function createRoadFollower(): RoadFollower {
  let base: number | null = null;
  return {
    step(frame, dtSec, speed, dist) {
      if (base === null || Math.abs(base + frame.distance - dist) > REBASE_UNITS) {
        base = dist - frame.distance;
      }
      const behind = base + frame.distance - dist;
      const target = frame.running
        ? frame.speed + clamp(behind * 0.5, -0.15 * frame.speed, 0.15 * frame.speed)
        : 0;
      return speed + (target - speed) * Math.min(1, dtSec * (frame.running ? 3 : 1.5));
    },
    placeOf: (distance) => (base ?? 0) + distance,
  };
}
