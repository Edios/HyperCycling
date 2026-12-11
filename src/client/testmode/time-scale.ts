/**
 * The ride clock of test mode: ten times faster (a 45-minute class in 4.5 minutes) or real time.
 * The clock stays continuous when the speed changes mid-ride: the virtual time goes on from where
 * it was, only its pace changes. Only the session engine runs on it (setSessionClock); the music
 * and the devices keep real time.
 */
import { create } from 'zustand';

export const SPEEDS = [1, 10] as const;
export type Speed = (typeof SPEEDS)[number];
export const DEFAULT_SPEED: Speed = 10;
/** Kept in the test profile's (isolated) localStorage. */
export const SPEED_KEY = 'hypercycling.test.speed';

export interface ScaledClock {
  now(): number;
  setSpeed(speed: number): void;
  speed(): number;
}

export function createScaledClock(real: () => number, initialSpeed = 1): ScaledClock {
  let speed = initialSpeed;
  let baseReal = real();
  let baseVirtual = baseReal;
  const now = (): number => baseVirtual + (real() - baseReal) * speed;
  return {
    now,
    setSpeed(next) {
      const at = now();
      baseReal = real();
      baseVirtual = at;
      speed = next;
    },
    speed: () => speed,
  };
}

export function parseSpeed(raw: string | null | undefined): Speed {
  return SPEEDS.find((s) => String(s) === raw) ?? DEFAULT_SPEED;
}

export const useTestSpeed = create<{ speed: Speed }>(() => ({ speed: DEFAULT_SPEED }));

let clock: ScaledClock | undefined;

/** Called by install.ts: the session clock becomes `clock.now`, at the stored speed. */
export function attachClock(scaled: ScaledClock, speed: Speed): void {
  clock = scaled;
  scaled.setSpeed(speed);
  useTestSpeed.setState({ speed });
}

/** Changes the pace now (also during a ride) and remembers it. */
export function setTestSpeed(speed: Speed, storage: Pick<Storage, 'setItem'> = localStorage): void {
  clock?.setSpeed(speed);
  useTestSpeed.setState({ speed });
  try {
    storage.setItem(SPEED_KEY, String(speed));
  } catch {
    // not remembered: still applied
  }
}
