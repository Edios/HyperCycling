import type { SessionRuntime } from './session-store';

/**
 * "Ride again" on the summary (redesign v3, user journeys "again", option A): the same workout
 * with the same settings, straight into the countdown. The ride screen keeps its runtime here as
 * it ends; the summary loads it again. Memory only: after a reload the summary falls back to the
 * setup screen, and nothing ever starts by itself.
 */
let kept: SessionRuntime | undefined;
let autostart = false;

/** Called as a ride ends with a summary. */
export function keepForAgain(runtime: SessionRuntime): void {
  kept = runtime;
}

/** The kept runtime when it is this workout's. */
export function againRuntime(workoutId: string): SessionRuntime | undefined {
  return kept?.workout.id === workoutId ? kept : undefined;
}

/** The next ride screen starts its countdown at once (the rider pressed "Ride again"). */
export function requestAutostart(): void {
  autostart = true;
}

/** True once after `requestAutostart`. */
export function consumeAutostart(): boolean {
  const v = autostart;
  autostart = false;
  return v;
}

export function resetRideAgainForTests(): void {
  kept = undefined;
  autostart = false;
}
