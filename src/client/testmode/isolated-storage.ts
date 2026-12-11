/**
 * Test mode keeps its own copy of every localStorage key: the app reads and writes through a
 * Storage that puts a prefix in front of each key, so a test ride never touches the rider's ride
 * buffer, last result, music log or song library. Keys without the prefix (the rider's) are
 * invisible to it and `clear()` removes only the test keys.
 */

export const TEST_STORAGE_PREFIX = 'hypercycling.testProfile:';

export class PrefixedStorage implements Storage {
  constructor(
    private readonly real: Storage,
    private readonly prefix: string = TEST_STORAGE_PREFIX,
  ) {}

  private ownKeys(): string[] {
    const keys: string[] = [];
    for (let i = 0; i < this.real.length; i++) {
      const key = this.real.key(i);
      if (key !== null && key.startsWith(this.prefix)) keys.push(key.slice(this.prefix.length));
    }
    return keys;
  }

  get length(): number {
    return this.ownKeys().length;
  }

  key(index: number): string | null {
    return this.ownKeys()[index] ?? null;
  }

  getItem(key: string): string | null {
    return this.real.getItem(this.prefix + key);
  }

  setItem(key: string, value: string): void {
    this.real.setItem(this.prefix + key, String(value));
  }

  removeItem(key: string): void {
    this.real.removeItem(this.prefix + key);
  }

  clear(): void {
    for (const key of this.ownKeys()) this.real.removeItem(this.prefix + key);
  }

  [name: string]: unknown;
}

/**
 * Puts the prefixed storage in place of `window.localStorage`. Must run before any module reads
 * localStorage (see install.ts, the first import of main.tsx). False when the browser refused.
 */
export function installIsolatedStorage(win: Window = window): boolean {
  try {
    const real = win.localStorage;
    const isolated = new PrefixedStorage(real);
    Object.defineProperty(win, 'localStorage', {
      configurable: true,
      get: () => isolated,
    });
    return win.localStorage === isolated;
  } catch {
    return false;
  }
}
