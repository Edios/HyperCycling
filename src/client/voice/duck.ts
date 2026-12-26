/** How far the music goes down under the voice, and how fast it goes down and comes back. */
export const DUCK_SHARE = 0.4;
const DOWN_MS = 300;
const UP_MS = 600;
const STEP_MS = 60;

export interface Duck {
  down(): void;
  up(): void;
  /** Back to normal at once (the ride screen closes). */
  reset(): void;
}

/** Ramps the music's share of its volume; `apply` gets 0.4..1. */
export function createDuck(apply: (share: number) => void): Duck {
  let share = 1;
  let timer: ReturnType<typeof setInterval> | undefined;
  const stop = (): void => {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  };
  const ramp = (to: number, ms: number): void => {
    stop();
    if (share === to) return;
    const step = ((1 - DUCK_SHARE) * STEP_MS) / ms;
    timer = setInterval(() => {
      share = to < share ? Math.max(to, share - step) : Math.min(to, share + step);
      if (Math.abs(share - to) < 0.001) {
        share = to;
        stop();
      }
      apply(share);
    }, STEP_MS);
  };
  return {
    down: () => ramp(DUCK_SHARE, DOWN_MS),
    up: () => ramp(1, UP_MS),
    reset() {
      stop();
      if (share !== 1) apply((share = 1));
    },
  };
}
