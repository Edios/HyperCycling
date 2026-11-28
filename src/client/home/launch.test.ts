import { describe, expect, it, vi } from 'vitest';
import {
  applyLaunchRule,
  LAST_TAB_KEY,
  launchPath,
  readLastTab,
  rememberTab,
  RESTORE_WINDOW_MS,
  touchLastTab,
} from './launch';

function memoryStore(init: Record<string, string> = {}) {
  const data = new Map(Object.entries(init));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const T0 = Date.UTC(2026, 10, 28, 18, 0);
const MIN = 60_000;

describe('launchPath (30-minute rule)', () => {
  it('opens on Start the first time', () => {
    expect(launchPath(undefined, T0)).toBe('/');
  });

  it('restores the last tab within 30 minutes', () => {
    expect(launchPath({ path: '/freestyle', at: T0 }, T0 + 5 * MIN)).toBe('/freestyle');
    expect(launchPath({ path: '/plan', at: T0 }, T0 + RESTORE_WINDOW_MS - 1)).toBe('/plan');
  });

  it('opens on Start at 30 minutes and later', () => {
    expect(launchPath({ path: '/plan', at: T0 }, T0 + RESTORE_WINDOW_MS)).toBe('/');
    expect(launchPath({ path: '/plan', at: T0 }, T0 + 9 * 60 * MIN)).toBe('/');
  });

  it('opens on Start when the clock went back', () => {
    expect(launchPath({ path: '/plan', at: T0 }, T0 - MIN)).toBe('/');
  });
});

describe('last tab storage', () => {
  it('stores and reads the tab', () => {
    const s = memoryStore();
    rememberTab(s, '/experiences', T0);
    expect(readLastTab(s)).toEqual({ path: '/experiences', at: T0 });
  });

  it('touch moves the time and keeps the tab', () => {
    const s = memoryStore();
    rememberTab(s, '/plan', T0);
    touchLastTab(s, T0 + 40 * MIN);
    expect(readLastTab(s)).toEqual({ path: '/plan', at: T0 + 40 * MIN });
  });

  it('touch does nothing without a remembered tab', () => {
    const s = memoryStore();
    touchLastTab(s, T0);
    expect(readLastTab(s)).toBeUndefined();
  });

  it('ignores broken or foreign values', () => {
    expect(readLastTab(memoryStore({ [LAST_TAB_KEY]: '{oops' }))).toBeUndefined();
    expect(
      readLastTab(memoryStore({ [LAST_TAB_KEY]: JSON.stringify({ path: 'http://x', at: 1 }) })),
    ).toBeUndefined();
    expect(
      readLastTab(memoryStore({ [LAST_TAB_KEY]: JSON.stringify({ path: '/plan' }) })),
    ).toBeUndefined();
  });

  it('survives a store that throws', () => {
    const broken = {
      getItem: (): string | null => {
        throw new Error('denied');
      },
      setItem: (): void => {
        throw new Error('denied');
      },
    };
    expect(() => rememberTab(broken, '/plan', T0)).not.toThrow();
    expect(readLastTab(broken)).toBeUndefined();
  });
});

describe('applyLaunchRule', () => {
  const loc = (hash: string) => ({ hash, pathname: '/app/', search: '' });

  it('a launch at the app address within 30 minutes goes to the last tab', () => {
    const s = memoryStore();
    rememberTab(s, '/freestyle', T0);
    const hist = { state: null, replaceState: vi.fn() };
    applyLaunchRule(loc(''), hist, s, T0 + 5 * MIN);
    expect(hist.replaceState).toHaveBeenCalledWith(null, '', '/app/#/freestyle');
  });

  it('a launch after 30 minutes stays on Start', () => {
    const s = memoryStore();
    rememberTab(s, '/freestyle', T0);
    const hist = { state: null, replaceState: vi.fn() };
    applyLaunchRule(loc('#'), hist, s, T0 + 31 * MIN);
    expect(hist.replaceState).not.toHaveBeenCalled();
  });

  it('a link to a screen keeps its route', () => {
    const s = memoryStore();
    rememberTab(s, '/freestyle', T0);
    const hist = { state: null, replaceState: vi.fn() };
    applyLaunchRule(loc('#/'), hist, s, T0 + MIN);
    applyLaunchRule(loc('#/settings'), hist, s, T0 + MIN);
    expect(hist.replaceState).not.toHaveBeenCalled();
  });
});
