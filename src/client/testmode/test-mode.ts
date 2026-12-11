/**
 * Test mode (T1): an opt-in switch per device for checking every way of riding within an hour.
 * While it is on, the app runs on a separate demo profile (its own IndexedDB database and its own
 * localStorage keys, see isolated-storage.ts), simulated Bluetooth devices replace the real ones
 * and the ride clock can run ten times faster. The rider's own data is never read or written.
 *
 * The switch lives in the browser's real localStorage under {@link TEST_MODE_KEY}; it is read once
 * at start-up and changed only by a full reload, so a running app never mixes the two profiles.
 */

export const TEST_MODE_KEY = 'hypercycling.testMode';
/** The demo profile's database (the rider's is `spinning-tutor`). */
export const TEST_DB_NAME = 'hypercycling-test-profile';
/** Where the app opens after the switch: the Scenarios page. */
export const TEST_HOME = '#/test';

let active = false;
/** The browser's own localStorage, kept before the isolated one replaces it. */
let realStorage: Storage | undefined;

/** Reads the switch; false when storage is blocked. */
export function readTestModeFlag(storage: Pick<Storage, 'getItem'> | undefined): boolean {
  try {
    return storage?.getItem(TEST_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Called once by install.ts when the profile was isolated successfully. */
export function markTestModeActive(real: Storage): void {
  active = true;
  realStorage = real;
}

/** Whether this page runs on the demo profile. */
export function isTestMode(): boolean {
  return active;
}

function reloadAt(hash: string): void {
  location.hash = hash;
  location.reload();
}

/** Turns test mode on for this device and reloads on the Scenarios page. */
export function enterTestMode(storage: Storage = localStorage): void {
  storage.setItem(TEST_MODE_KEY, '1');
  reloadAt(TEST_HOME);
}

/** Back to the rider's own profile: the switch goes, the demo data stays for the next time. */
export function exitTestMode(): void {
  try {
    (realStorage ?? localStorage).removeItem(TEST_MODE_KEY);
  } catch {
    // storage blocked: nothing was on
  }
  reloadAt('#/settings?section=about');
}

/** Test seam. */
export function resetTestModeForTests(): void {
  active = false;
  realStorage = undefined;
}
