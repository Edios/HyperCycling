/**
 * Launch rule (redesign v3, user journeys question 1, option C): the app opens on Start; reopened
 * within 30 minutes it goes back to the last main tab, so a short break loses nothing while a
 * new day starts at today's ride. The logo always leads to Start.
 */

export const LAST_TAB_KEY = 'hc.lastTab';
export const RESTORE_WINDOW_MS = 30 * 60 * 1000;

export interface LastTab {
  /** Route of the tab (e.g. '/plan'). */
  path: string;
  /** When the app was last in use (ms since epoch). */
  at: number;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function readLastTab(store: Store): LastTab | undefined {
  try {
    const raw = store.getItem(LAST_TAB_KEY);
    if (!raw) return undefined;
    const v = JSON.parse(raw) as Partial<LastTab>;
    if (typeof v.path !== 'string' || !v.path.startsWith('/') || typeof v.at !== 'number') {
      return undefined;
    }
    return { path: v.path, at: v.at };
  } catch {
    return undefined;
  }
}

function write(store: Store, v: LastTab): void {
  try {
    store.setItem(LAST_TAB_KEY, JSON.stringify(v));
  } catch {
    // Private mode or a full store: the app then simply opens on Start.
  }
}

/** Remembers the main tab the rider is on. */
export function rememberTab(store: Store, path: string, now: number): void {
  write(store, { path, at: now });
}

/** Marks the app as in use right now (on leaving it), keeping the remembered tab. */
export function touchLastTab(store: Store, now: number): void {
  const last = readLastTab(store);
  if (last) write(store, { ...last, at: now });
}

/** Where a fresh launch lands: the last tab if the app was used under 30 minutes ago, else Start. */
export function launchPath(last: LastTab | undefined, now: number): string {
  if (!last) return '/';
  const age = now - last.at;
  return age >= 0 && age < RESTORE_WINDOW_MS ? last.path : '/';
}

/**
 * Applied once before the first render. Only a launch at the app's own address (no route in the
 * hash, as the installed app and a typed URL open) follows the rule; a link to a screen, a
 * reload of one or the Spotify return keeps its route.
 */
export function applyLaunchRule(
  loc: Pick<Location, 'hash' | 'pathname' | 'search'>,
  hist: Pick<History, 'replaceState' | 'state'>,
  store: Store,
  now: number,
): void {
  if (loc.hash !== '' && loc.hash !== '#') return;
  const target = launchPath(readLastTab(store), now);
  if (target === '/') return;
  hist.replaceState(hist.state, '', `${loc.pathname}${loc.search}#${target}`);
}
