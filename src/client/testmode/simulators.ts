/**
 * Simulated devices of test mode: the byte-level FTMS trainer (watts, cadence, ERG) and heart rate
 * strap from domain/ble behind a fake `navigator.bluetooth`, fed by a pretend rider who follows
 * the ride (virtual-rider.ts). Loaded only when test mode is on (main.tsx), before the device
 * store first looks at Bluetooth, so the app connects to them exactly as to real devices.
 */
import { FakeHrSensor } from '../../domain/ble/fake-hr';
import { FakeTrainer } from '../../domain/ble/fake-trainer';
import { FakeBluetooth } from '../devices/fake-bluetooth';
import { useSessionStore } from '../training/session-store';
import { cadenceAt, nextBpm, RESTING_BPM, type RideMoment } from './virtual-rider';

/** How often the simulators send a reading (a trainer sends about 4 per second, a strap 1). */
const PUMP_MS = 500;

function currentMoment(): RideMoment {
  const { runtime, state } = useSessionStore.getState();
  const segment = runtime?.segments[state.segmentIndex];
  return {
    rpm: segment?.rpm,
    effort: segment?.effortStart,
    riding: state.status === 'running',
  };
}

let installed: FakeBluetooth | undefined;

/** Puts the simulators in place of Bluetooth; returns the fake (one per page). */
export function installSimulators(win: Window = window): FakeBluetooth {
  if (installed) return installed;
  let bpm = RESTING_BPM;
  let lastBpmAt: number | undefined;
  const trainer = new FakeTrainer({
    seed: 7,
    cadenceRpm: (tMs) => cadenceAt(currentMoment(), tMs),
    freeRidePowerW: 140,
  });
  const hr = new FakeHrSensor({
    bpm: (tMs) => {
      bpm = nextBpm(bpm, currentMoment(), lastBpmAt === undefined ? 0 : tMs - lastBpmAt);
      lastBpmAt = tMs;
      return bpm;
    },
  });
  const fake = new FakeBluetooth({ trainer, hr, responseDelayMs: 40 });
  Object.defineProperty(win.navigator, 'bluetooth', { value: fake, configurable: true });
  win.setInterval(() => fake.pump(win.performance.now()), PUMP_MS);
  installed = fake;
  return fake;
}
