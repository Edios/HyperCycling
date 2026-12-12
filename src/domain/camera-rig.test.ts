import { describe, expect, it } from 'vitest';
import {
  cameraRigAt,
  cameraRigSchema,
  FLY_FALL_SEC,
  FLY_HEIGHT,
  FLY_RISE_SEC,
  NO_POSE,
  RIG_HIGH,
  RIG_LOW,
  SWAY_ROLL,
  type CameraPose,
  type RigInput,
} from './camera-rig';

const input = (over: Partial<RigInput>): RigInput => ({
  rig: undefined,
  chapterSec: 0,
  timeSec: 0,
  climb: 0,
  reducedMotion: false,
  ...over,
});
const pose = (over: Partial<RigInput>): CameraPose => cameraRigAt(input(over), { ...NO_POSE });

describe('camera rigs', () => {
  it('no rig is no pose; low and high sit under and over the usual height', () => {
    expect(pose({})).toEqual(NO_POSE);
    expect(pose({ rig: 'low' }).height).toBe(RIG_LOW);
    expect(pose({ rig: 'high' }).height).toBe(RIG_HIGH);
  });

  it('fly-up rises over the first seconds of a chapter and settles back', () => {
    const at = (s: number) => pose({ rig: 'fly-up', chapterSec: s }).height;
    expect(at(0)).toBe(0);
    expect(at(FLY_RISE_SEC)).toBeCloseTo(FLY_HEIGHT);
    expect(at(FLY_RISE_SEC / 2)).toBeGreaterThan(0);
    expect(at(FLY_RISE_SEC / 2)).toBeLessThan(FLY_HEIGHT);
    expect(at(FLY_RISE_SEC + FLY_FALL_SEC)).toBeCloseTo(0);
    expect(at(120)).toBe(0);
    // smooth: never a jump between two frames
    for (let t = 0; t < 20; t += 1 / 60) {
      expect(Math.abs(at(t + 1 / 60) - at(t))).toBeLessThan(0.2);
    }
  });

  it('sway rolls and drifts slowly and stays small', () => {
    let maxRoll = 0;
    for (let t = 0; t < 60; t += 0.1) {
      const p = pose({ rig: 'sway', timeSec: t });
      maxRoll = Math.max(maxRoll, Math.abs(p.roll));
    }
    expect(maxRoll).toBeLessThanOrEqual(SWAY_ROLL + 1e-9);
    expect(maxRoll).toBeGreaterThan(SWAY_ROLL * 0.9);
  });

  it('tilt looks up the steeper the climb is', () => {
    expect(pose({ rig: 'tilt', climb: 0 }).lookUp).toBe(0);
    expect(pose({ rig: 'tilt', climb: 1 }).lookUp).toBeGreaterThan(
      pose({ rig: 'tilt', climb: 0.4 }).lookUp,
    );
    expect(pose({ rig: 'tilt', climb: 3 }).lookUp).toBe(pose({ rig: 'tilt', climb: 1 }).lookUp);
  });

  it('reduced motion keeps only the still rigs; the pose is written into the given object', () => {
    for (const rig of ['fly-up', 'sway', 'tilt'] as const) {
      expect(pose({ rig, chapterSec: 8, timeSec: 3, climb: 1, reducedMotion: true })).toEqual(
        NO_POSE,
      );
    }
    expect(pose({ rig: 'low', reducedMotion: true }).height).toBe(RIG_LOW);
    const out = { ...NO_POSE };
    expect(cameraRigAt(input({ rig: 'high' }), out)).toBe(out);
  });

  it('an unknown rig from a newer file is no rig', () => {
    expect(cameraRigSchema.parse('sway')).toBe('sway');
    expect(cameraRigSchema.parse('orbit')).toBeUndefined();
  });
});
