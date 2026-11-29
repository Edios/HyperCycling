import { describe, expect, it } from 'vitest';
import { backTarget, readOrigin, rememberOrigin, RIDE_ORIGIN_KEY } from './ride-origin';

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  } as Storage;
}

describe('rememberOrigin / readOrigin', () => {
  it('keeps the last main-tab path, with its own sub-path', () => {
    const s = memory();
    rememberOrigin(s, '/plan');
    expect(readOrigin(s)).toBe('/plan');
    rememberOrigin(s, '/editor/abc');
    expect(readOrigin(s)).toBe('/editor/abc');
    rememberOrigin(s, '/');
    expect(readOrigin(s)).toBe('/');
  });

  it('screens outside the tabs (setup, summary, settings) never overwrite it', () => {
    const s = memory();
    rememberOrigin(s, '/freestyle');
    for (const p of ['/setup/w1', '/summary', '/settings', '/players']) rememberOrigin(s, p);
    expect(readOrigin(s)).toBe('/freestyle');
  });

  it('ignores a stored value that is no tab, and a missing or failing store', () => {
    const s = memory();
    s.setItem(RIDE_ORIGIN_KEY, '/summary');
    expect(readOrigin(s)).toBeUndefined();
    s.setItem(RIDE_ORIGIN_KEY, 'https://example.com/plan');
    expect(readOrigin(s)).toBeUndefined();
    expect(readOrigin(undefined)).toBeUndefined();
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    } as unknown as Storage;
    expect(() => rememberOrigin(broken, '/plan')).not.toThrow();
    expect(readOrigin(broken)).toBeUndefined();
  });
});

describe('backTarget', () => {
  const free = { experience: false, plan: false };

  it('goes back to the tab the ride came from', () => {
    expect(backTarget('/', free)).toEqual({ to: '/', tab: 'home' });
    expect(backTarget('/plan', { experience: false, plan: true })).toEqual({
      to: '/plan',
      tab: 'plan',
    });
    expect(backTarget('/freestyle', free)).toEqual({ to: '/freestyle', tab: 'free' });
    expect(backTarget('/experiences', { experience: true, plan: false })).toEqual({
      to: '/experiences',
      tab: 'exp',
    });
    expect(backTarget('/editor/abc', free)).toEqual({ to: '/editor/abc', tab: 'editor' });
  });

  it('the tab wins over the kind of ride (a plan ride started on Start goes back to Start)', () => {
    expect(backTarget('/', { experience: false, plan: true }).to).toBe('/');
  });

  it('without a remembered tab it follows the kind of ride', () => {
    expect(backTarget(undefined, { experience: true, plan: false }).to).toBe('/experiences');
    expect(backTarget(undefined, { experience: false, plan: true }).to).toBe('/plan');
    expect(backTarget(undefined, free).to).toBe('/freestyle');
    expect(backTarget('/summary', free).to).toBe('/freestyle');
  });
});
