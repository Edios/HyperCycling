import { z } from 'zod';

/**
 * Scene Kit SK3, camera rigs: how the camera sits and moves during a chapter of an Experience
 * (`ThemeChapter.camera`, only with the `sceneKit` flag). A rig is a few numbers per frame (a
 * `CameraPose`) that the Scenes world eases toward; pure and deterministic.
 *
 * - `low`: close to the road, everything feels faster.
 * - `high`: above the road, the whole line of the road in view.
 * - `fly-up`: at the chapter start the camera rises high over the road and settles back.
 * - `sway`: a slow, small drift and roll, like a camera on the rider's rhythm.
 * - `tilt`: on a climb the camera looks up toward the top and drops a little.
 * Reduced motion keeps only the still rigs (`low`, `high`).
 */
export const CAMERA_RIGS = ['low', 'high', 'fly-up', 'sway', 'tilt'] as const;
export type CameraRig = (typeof CAMERA_RIGS)[number];

/** An unknown rig (a newer file in an older app) is no rig. */
export const cameraRigSchema = z.enum(CAMERA_RIGS).optional().catch(undefined);

/** What a rig adds to the camera: height and lateral offset (world units), look-up (units at the aim point) and roll (radians). */
export interface CameraPose {
  height: number;
  lateral: number;
  lookUp: number;
  roll: number;
}

export const NO_POSE: Readonly<CameraPose> = { height: 0, lateral: 0, lookUp: 0, roll: 0 };

/** The rigs that do not move (they stay in reduced motion). */
export const STILL_RIGS: readonly CameraRig[] = ['low', 'high'];

export const RIG_LOW = -2.2;
export const RIG_HIGH = 5;
export const FLY_HEIGHT = 14;
export const FLY_RISE_SEC = 8;
export const FLY_FALL_SEC = 10;
export const SWAY_HZ = 0.18;
export const SWAY_ROLL = 0.035;
export const SWAY_LATERAL = 0.8;
export const TILT_LOOK_UP = 7;
export const TILT_DROP = 0.5;

export interface RigInput {
  rig: CameraRig | undefined;
  /** Seconds since the chapter started. */
  chapterSec: number;
  /** Ride time in seconds (the sway runs on it). */
  timeSec: number;
  /** 0..1: how steep the climb ahead is (0 = flat or downhill). */
  climb: number;
  reducedMotion: boolean;
}

const smooth01 = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/** The pose a rig asks for now, written into `out` (nothing is allocated). */
export function cameraRigAt(input: RigInput, out: CameraPose): CameraPose {
  out.height = 0;
  out.lateral = 0;
  out.lookUp = 0;
  out.roll = 0;
  const { rig } = input;
  if (!rig || (input.reducedMotion && !STILL_RIGS.includes(rig))) return out;
  switch (rig) {
    case 'low':
      out.height = RIG_LOW;
      break;
    case 'high':
      out.height = RIG_HIGH;
      break;
    case 'fly-up': {
      const u = input.chapterSec;
      out.height =
        FLY_HEIGHT * smooth01(u / FLY_RISE_SEC) * (1 - smooth01((u - FLY_RISE_SEC) / FLY_FALL_SEC));
      break;
    }
    case 'sway': {
      const w = 2 * Math.PI * SWAY_HZ * input.timeSec;
      out.roll = SWAY_ROLL * Math.sin(w);
      out.lateral = SWAY_LATERAL * Math.sin(w * 0.67 + 1);
      break;
    }
    case 'tilt': {
      const k = Math.min(1, Math.max(0, input.climb));
      out.lookUp = TILT_LOOK_UP * k;
      out.height = -TILT_DROP * k;
      break;
    }
  }
  return out;
}
