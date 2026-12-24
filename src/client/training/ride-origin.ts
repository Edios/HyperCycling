import { sectionOf, type SectionId } from '../ui/nav-tabs';

/**
 * Where a ride came from (redesign v3, user journeys "after" and "quit", option A): "Done" on the
 * summary and "Leave without saving" in the pause go back to the tab the ride was started from.
 * The app shell keeps the last main-tab path of this browser tab here; the setup, ride and summary
 * screens belong to no tab, so they never overwrite it.
 */
export const RIDE_ORIGIN_KEY = 'hc.rideOrigin';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** The session store of this browser tab, or nothing (blocked storage). */
export function originStore(): Store | undefined {
  try {
    return typeof sessionStorage === 'undefined' ? undefined : sessionStorage;
  } catch {
    return undefined;
  }
}

type OriginId = Exclude<SectionId, 'me'>;

/** A ride never starts from the screens under "Me" (settings, people, help). */
function originOf(pathname: string): OriginId | undefined {
  const section = sectionOf(pathname);
  return section === 'me' ? undefined : section;
}

/** Remembers a main-tab path (e.g. '/plan', '/editor/abc'); any other path is ignored. */
export function rememberOrigin(store: Store | undefined, pathname: string): void {
  if (!store || originOf(pathname) === undefined) return;
  try {
    store.setItem(RIDE_ORIGIN_KEY, pathname);
  } catch {
    // A full or blocked store: "Done" then falls back to the ride's own kind.
  }
}

/** The remembered main-tab path, if it still is one. */
export function readOrigin(store: Store | undefined): string | undefined {
  try {
    const v = store?.getItem(RIDE_ORIGIN_KEY);
    return typeof v === 'string' && v.startsWith('/') && originOf(v) !== undefined ? v : undefined;
  } catch {
    return undefined;
  }
}

export interface BackTarget {
  to: string;
  tab: OriginId;
}

/**
 * Where to go back after a ride: the remembered tab, else (a link straight to the setup, another
 * browser tab) the ride's own kind: an Experience, a plan, or the Freestyle list.
 */
export function backTarget(
  origin: string | undefined,
  ride: { experience: boolean; plan: boolean },
): BackTarget {
  const tab = origin === undefined ? undefined : originOf(origin);
  if (origin !== undefined && tab !== undefined) return { to: origin, tab };
  if (ride.experience) return { to: '/experiences', tab: 'exp' };
  if (ride.plan) return { to: '/plan', tab: 'plan' };
  return { to: '/freestyle', tab: 'free' };
}
