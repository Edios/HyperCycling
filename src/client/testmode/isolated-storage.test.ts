import { beforeEach, describe, expect, it } from 'vitest';
import { installIsolatedStorage, PrefixedStorage, TEST_STORAGE_PREFIX } from './isolated-storage';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    clear: () => map.clear(),
  };
}

describe('PrefixedStorage', () => {
  let real: Storage;
  let isolated: PrefixedStorage;
  beforeEach(() => {
    real = memoryStorage();
    real.setItem('hypercycling.rideBuffer', 'rider');
    isolated = new PrefixedStorage(real);
  });

  it("never sees the rider's keys", () => {
    expect(isolated.getItem('hypercycling.rideBuffer')).toBeNull();
    expect(isolated.length).toBe(0);
    expect(isolated.key(0)).toBeNull();
  });

  it('writes under the prefix and reads its own keys back', () => {
    isolated.setItem('hypercycling.rideBuffer', 'demo');
    expect(isolated.getItem('hypercycling.rideBuffer')).toBe('demo');
    expect(real.getItem('hypercycling.rideBuffer')).toBe('rider');
    expect(real.getItem(TEST_STORAGE_PREFIX + 'hypercycling.rideBuffer')).toBe('demo');
    expect(isolated.length).toBe(1);
    expect(isolated.key(0)).toBe('hypercycling.rideBuffer');
  });

  it('removes and clears only its own keys', () => {
    isolated.setItem('a', '1');
    isolated.setItem('b', '2');
    isolated.removeItem('a');
    expect(isolated.getItem('a')).toBeNull();
    isolated.clear();
    expect(isolated.length).toBe(0);
    expect(real.getItem('hypercycling.rideBuffer')).toBe('rider');
    expect(real.length).toBe(1);
  });
});

describe('installIsolatedStorage', () => {
  it('replaces window.localStorage with the prefixed one', () => {
    const real = memoryStorage();
    const win = {} as Window;
    Object.defineProperty(win, 'localStorage', { configurable: true, get: () => real });
    expect(installIsolatedStorage(win)).toBe(true);
    win.localStorage.setItem('k', 'v');
    expect(real.getItem(TEST_STORAGE_PREFIX + 'k')).toBe('v');
    expect(real.getItem('k')).toBeNull();
  });

  it('reports failure when the property cannot be replaced', () => {
    const win = {} as Window;
    Object.defineProperty(win, 'localStorage', { configurable: false, value: memoryStorage() });
    expect(installIsolatedStorage(win)).toBe(false);
  });
});
