/**
 * The app updates itself only in a safe moment; every other case keeps the "new version" notice.
 * Safe means all of: Start or a workout list, no ride loaded (running or paused), no Bluetooth
 * device in use, no unsaved work or open dialog, this is the only open window of the app, the
 * rider just came back or has not touched it for a minute, and this version was not tried before.
 */

import { sharedDeviceStore } from '../devices/device-store';
import { useSessionStore } from '../training/session-store';
import { applyUpdate, usePwaStore } from './pwa-store';
import { hasUnsavedWork } from './unsaved-work';

/** Start and the workout lists. Anything else (ride, setup, summary, editor, wizards) waits. */
const SAFE_PATHS = new Set(['/', '/plan', '/freestyle', '/experiences']);

export const IDLE_MS = 60_000;
/** How long after coming back to the app an update may still happen without the idle minute. */
export const RETURN_MS = 10_000;
export const CHECK_EVERY_MS = 60 * 60 * 1000;
const TICK_MS = 5000;
const REPLY_MS = 3000;
const TRIED_KEY = 'hc.autoUpdate.tried';

export interface UpdateContext {
  path: string;
  visible: boolean;
  rideLoaded: boolean;
  deviceActive: boolean;
  unsavedWork: boolean;
  /** An open dialog, or a text field being filled in. */
  busyUi: boolean;
}

/** Why the app must not reload itself now; undefined when nothing stands in the way. */
export function updateBlocker(c: UpdateContext): keyof UpdateContext | undefined {
  if (!SAFE_PATHS.has(c.path)) return 'path';
  if (!c.visible) return 'visible';
  if (c.rideLoaded) return 'rideLoaded';
  if (c.deviceActive) return 'deviceActive';
  if (c.unsavedWork) return 'unsavedWork';
  if (c.busyUi) return 'busyUi';
  return undefined;
}

/** Just back in the app and nothing touched since, or nothing touched for a minute. */
export function isCalm(now: number, lastInputAt: number, returnedAt: number | undefined): boolean {
  if (now - lastInputAt >= IDLE_MS) return true;
  return returnedAt !== undefined && now - returnedAt <= RETURN_MS && lastInputAt <= returnedAt;
}

/** Remembers the version; false when it was tried before or cannot be remembered. */
export function rememberAttempt(version: string, store: () => Storage): boolean {
  try {
    const raw: unknown = JSON.parse(store().getItem(TRIED_KEY) ?? '[]');
    const tried = Array.isArray(raw) ? raw : [];
    if (tried.includes(version)) return false;
    store().setItem(TRIED_KEY, JSON.stringify([...tried, version].slice(-10)));
    // A store that silently drops writes would allow a reload loop.
    return store().getItem(TRIED_KEY)?.includes(JSON.stringify(version)) === true;
  } catch {
    return false;
  }
}

export interface WorkerStatus {
  version: string;
  /** Open windows of the app, this one included. */
  windows: number;
}

/** Asks the waiting worker; undefined when it does not answer. */
export function askWorker(worker: ServiceWorker): Promise<WorkerStatus | undefined> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const done = (status: WorkerStatus | undefined): void => {
      clearTimeout(timer);
      port1.close();
      resolve(status);
    };
    const timer = setTimeout(() => done(undefined), REPLY_MS);
    port1.onmessage = (e: MessageEvent<WorkerStatus>) => done(e.data);
    worker.postMessage('hc-status', [port2]);
  });
}

function readContext(): UpdateContext {
  const devices = sharedDeviceStore().getState();
  const active = (status: string): boolean =>
    status === 'connecting' || status === 'connected' || status === 'reconnecting';
  const focused = document.activeElement;
  return {
    path: location.hash.replace(/^#/, '').split('?')[0] || '/',
    visible: document.visibilityState === 'visible',
    rideLoaded: useSessionStore.getState().runtime !== undefined,
    deviceActive: active(devices.trainer.status) || active(devices.hr.status),
    unsavedWork: hasUnsavedWork(),
    busyUi:
      document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]') !== null ||
      (focused instanceof HTMLTextAreaElement && focused.value !== '') ||
      (focused instanceof HTMLInputElement &&
        ['text', 'search', 'number', 'email', 'password', 'url'].includes(focused.type) &&
        focused.value !== ''),
  };
}

const INPUT_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll', 'input'] as const;

/** Starts the hourly check and the safe self-update; returns the function that stops both. */
export function startAutoUpdate(
  registration: Pick<ServiceWorkerRegistration, 'update'>,
  ask: (worker: ServiceWorker) => Promise<WorkerStatus | undefined> = askWorker,
): () => void {
  let lastInputAt = Date.now();
  let returnedAt: number | undefined;
  let asking = false;

  const attempt = async (): Promise<void> => {
    const waiting = usePwaStore.getState().waiting;
    const calm = (): boolean => isCalm(Date.now(), lastInputAt, returnedAt);
    if (asking || !waiting || !calm() || updateBlocker(readContext())) return;
    const stillSafe = (): boolean => updateBlocker(readContext()) === undefined;
    // Taken over earlier at a bad moment: only the reload is left.
    if (usePwaStore.getState().taken) {
      applyUpdate(stillSafe);
      return;
    }
    asking = true;
    try {
      const status = await ask(waiting);
      // Everything may have changed while the worker answered.
      if (!status || status.windows !== 1) return;
      if (usePwaStore.getState().waiting !== waiting) return;
      if (!calm() || updateBlocker(readContext())) return;
      if (!rememberAttempt(status.version, () => localStorage)) return;
      applyUpdate(stillSafe);
    } finally {
      asking = false;
    }
  };

  const onInput = (): void => {
    lastInputAt = Date.now();
  };
  const onVisibility = (): void => {
    if (document.visibilityState !== 'visible') return;
    returnedAt = Date.now();
    void attempt();
  };
  for (const type of INPUT_EVENTS) {
    window.addEventListener(type, onInput, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', onVisibility);
  const unsubscribe = usePwaStore.subscribe((s, prev) => {
    if (s.waiting !== prev.waiting || s.taken !== prev.taken) void attempt();
  });
  const tick = setInterval(() => void attempt(), TICK_MS);
  const check = setInterval(() => {
    if (useSessionStore.getState().runtime) return; // nothing is downloaded during a ride
    void registration.update().catch(() => undefined);
  }, CHECK_EVERY_MS);
  void attempt();

  return () => {
    for (const type of INPUT_EVENTS) window.removeEventListener(type, onInput, { capture: true });
    document.removeEventListener('visibilitychange', onVisibility);
    unsubscribe();
    clearInterval(tick);
    clearInterval(check);
  };
}
