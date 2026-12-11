/**
 * Start-up of test mode, loaded only when it is on (main.tsx): the simulated devices replace
 * Bluetooth and the ride clock runs at the chosen speed (×10 unless the tester picked ×1).
 */
import { setSessionClock } from '../training/session-store';
import { installSimulators } from './simulators';
import { attachClock, createScaledClock, parseSpeed, SPEED_KEY } from './time-scale';

export function bootTestMode(): void {
  installSimulators();
  const clock = createScaledClock(() => performance.now());
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(SPEED_KEY);
  } catch {
    // the default speed
  }
  attachClock(clock, parseSpeed(stored));
  setSessionClock(clock.now);
}
