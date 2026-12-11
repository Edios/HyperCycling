/**
 * The first import of main.tsx (ES modules run in import order): when this device has test mode
 * on, every later localStorage and sessionStorage read and write goes to the demo profile's own
 * keys. Nothing else is imported here, so no module can read the rider's storage before the switch.
 */
import { installIsolatedStorage } from './isolated-storage';
import { markTestModeActive, readTestModeFlag } from './test-mode';

function install(): void {
  let real: Storage;
  try {
    real = window.localStorage;
  } catch {
    return; // storage blocked: no switch to read
  }
  if (!readTestModeFlag(real)) return;
  // Without isolated storages the demo could write over the rider's keys: stay off then.
  if (installIsolatedStorage(window)) markTestModeActive(real);
}

if (typeof window !== 'undefined') install();

export { isTestMode } from './test-mode';
