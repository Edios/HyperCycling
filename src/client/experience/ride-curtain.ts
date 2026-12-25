import { useSyncExternalStore } from 'react';

/**
 * The way from the last chapter picture into the ride: the picture stays over the app while the
 * ride opens under it, then fades. It is only a picture: it takes no clicks, nothing waits for it,
 * and it goes away by itself even if the ride never opens (see RideCurtain.tsx).
 */
export interface Curtain {
  /** Address of the scene's still picture. */
  picture: string;
  workoutId: string;
}

let current: Curtain | undefined;
const listeners = new Set<() => void>();
const tell = (): void => listeners.forEach((l) => l());

export function raiseCurtain(c: Curtain): void {
  current = c;
  tell();
}

export function dropCurtain(): void {
  if (!current) return;
  current = undefined;
  tell();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export const useCurtain = (): Curtain | undefined => useSyncExternalStore(subscribe, () => current);
