import { afterEach, describe, expect, it } from 'vitest';
import {
  MUSIC_CLOCK_KEY,
  musicClockEnabled,
  musicClockParam,
  SCENE_KIT_KEY,
  sceneKitEnabled,
  setFlag,
} from './flags';

describe('musicClock flag', () => {
  afterEach(() => {
    localStorage.removeItem(MUSIC_CLOCK_KEY);
    window.history.replaceState(null, '', '/');
  });

  it('reads ?musicClock before or inside the hash route', () => {
    expect(musicClockParam('', '')).toBeUndefined();
    expect(musicClockParam('?musicClock', '')).toBe(true);
    expect(musicClockParam('', '#/train?musicClock=1')).toBe(true);
    expect(musicClockParam('?musicClock=0', '')).toBe(false);
    expect(musicClockParam('?musicClock=maybe', '')).toBeUndefined();
  });

  it('is off by default, remembered once turned on, and off again with =0', () => {
    expect(musicClockEnabled()).toBe(false);
    window.history.replaceState(null, '', '/?musicClock=1');
    expect(musicClockEnabled()).toBe(true);
    window.history.replaceState(null, '', '/');
    expect(musicClockEnabled()).toBe(true);
    window.history.replaceState(null, '', '/?musicClock=0');
    expect(musicClockEnabled()).toBe(false);
    window.history.replaceState(null, '', '/');
    expect(musicClockEnabled()).toBe(false);
  });
});

describe('sceneKit flag', () => {
  afterEach(() => {
    localStorage.removeItem(SCENE_KIT_KEY);
    window.history.replaceState(null, '', '/');
  });

  it('works like the music clock, on its own key', () => {
    expect(sceneKitEnabled()).toBe(false);
    window.history.replaceState(null, '', '/#/train?sceneKit=1');
    expect(sceneKitEnabled()).toBe(true);
    expect(musicClockEnabled()).toBe(false);
    window.history.replaceState(null, '', '/');
    expect(sceneKitEnabled()).toBe(true);
    expect(setFlag('sceneKit', false)).toBe(true);
    expect(sceneKitEnabled()).toBe(false);
  });
});
