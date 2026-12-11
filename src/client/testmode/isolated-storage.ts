/**
 * Test mode keeps its own copy of every localStorage and sessionStorage key: the app reads and
 * writes through a Storage that puts a prefix in front of each key, so a test ride never touches
 * the rider's music log, song library or HUD layouts (localStorage), nor the ride buffer of an
 * unfinished ride, the last result or the ride's origin tab (sessionStorage, which survives the
 * reload into and out of test mode). Keys without the prefix (the rider's) are invisible to it
 * and `clear()` removes only the test keys.
 *
 * Not covered: `public/intro-boot.js` runs before the app and may write when the brand intro last
 * played (`hypercycling.intro.last`) to the real localStorage. That is cosmetic, not rider data.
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

export type StorageName = 'localStorage' | 'sessionStorage';
export const ISOLATED_STORAGES: readonly StorageName[] = ['localStorage', 'sessionStorage'];

/**
 * Puts a prefixed storage in place of `window.localStorage` and `window.sessionStorage`. Must run
 * before any module reads them (see install.ts, the first import of main.tsx). All or nothing:
 * when the browser refuses one swap, the ones already made are undone and it returns false.
 */
export function installIsolatedStorage(win: Window = window): boolean {
  const done: { name: StorageName; real: Storage }[] = [];
  try {
    for (const name of ISOLATED_STORAGES) {
      const real = win[name];
      const isolated = new PrefixedStorage(real);
      Object.defineProperty(win, name, { configurable: true, get: () => isolated });
      if (win[name] !== isolated) throw new Error(`${name} was not replaced`);
      done.push({ name, real });
    }
    return true;
  } catch {
    for (const { name, real } of done) {
      try {
        Object.defineProperty(win, name, { configurable: true, get: () => real });
      } catch {
        // as it was
      }
    }
    return false;
  }
}
