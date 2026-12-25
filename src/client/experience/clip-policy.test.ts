import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clipBlock,
  LOW_BATTERY,
  reportSlowClips,
  resetClipPolicyForTests,
  useClipPolicy,
  type ClipEnv,
} from './clip-policy';
import { COST_MAX_MS, createClipWatch, GAP_MAX_MS, HITCH_MS } from './clip-watch';

vi.mock('../data/useSettings', () => ({ useSettings: () => ({ settings: {}, loaded: true }) }));

const good: ClipEnv = {
  calm: false,
  reducedMotion: false,
  saveData: false,
  battery: { level: 0.8, charging: false },
  cores: 8,
  memoryGb: 8,
  lowQuality: false,
  slowBefore: false,
};

describe('clipBlock', () => {
  it('lets clips play on a healthy device, also when the browser tells nothing', () => {
    expect(clipBlock(good)).toBeUndefined();
    expect(
      clipBlock({ ...good, battery: undefined, cores: undefined, memoryGb: undefined }),
    ).toBeUndefined();
  });

  it.each([
    ['motion', { reducedMotion: true }],
    ['calm', { calm: true }],
    ['data', { saveData: true }],
    ['battery', { battery: { level: LOW_BATTERY, charging: false } }],
    ['weak', { lowQuality: true }],
    ['weak', { cores: 2 }],
    ['weak', { memoryGb: 2 }],
    ['slow', { slowBefore: true }],
  ] as const)('%s blocks them: %o', (why, env) => {
    expect(clipBlock({ ...good, ...env })).toBe(why);
  });

  it('a low battery on a charger is fine', () => {
    expect(clipBlock({ ...good, battery: { level: 0.05, charging: true } })).toBeUndefined();
  });
});

describe('useClipPolicy', () => {
  afterEach(() => act(resetClipPolicyForTests));

  it('the switch stops all motion and is remembered', () => {
    const { result, unmount } = renderHook(() => useClipPolicy());
    expect(result.current).toMatchObject({ motion: true, fixed: false });
    act(() => result.current.toggle());
    expect(result.current).toMatchObject({ motion: false, clips: false, block: 'calm' });
    unmount();
    const again = renderHook(() => useClipPolicy());
    expect(again.result.current.motion).toBe(false);
    act(() => again.result.current.toggle());
    expect(again.result.current.motion).toBe(true);
  });

  it('a device that was too slow keeps the stills, the rest still moves', () => {
    const { result } = renderHook(() => useClipPolicy());
    act(reportSlowClips);
    expect(result.current).toMatchObject({ motion: true, clips: false, block: 'slow' });
  });
});

describe('createClipWatch', () => {
  const play = (gap: number, cost: number, frames = 400): (number | 'slow')[] => {
    const watch = createClipWatch();
    const out: (number | 'slow')[] = [];
    for (let i = 0; i < frames && out.at(-1) !== 'slow'; i++) {
      const v = watch.onFrame(gap, cost);
      if (v !== undefined) out.push(v);
    }
    return out;
  };

  it('leaves a cheap clip alone', () => {
    expect(play(33, 3)).toEqual([]);
  });

  it('lowers the resolution twice, then gives up', () => {
    expect(play(GAP_MAX_MS + 5, 3)).toEqual([0.75, 0.5, 'slow']);
    expect(play(33, COST_MAX_MS + 5)).toEqual([0.75, 0.5, 'slow']);
  });

  it('gives up at the second visible hitch; the very first frame does not count', () => {
    const watch = createClipWatch();
    expect(watch.onFrame(33, HITCH_MS * 3)).toBeUndefined();
    expect(watch.onFrame(33, HITCH_MS + 1)).toBeUndefined();
    expect(watch.onFrame(33, HITCH_MS + 1)).toBe('slow');
  });

  it('a hidden tab says nothing about speed', () => {
    expect(play(5000, 3)).toEqual([]);
  });
});
