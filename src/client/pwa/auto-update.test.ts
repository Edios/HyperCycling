import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sharedDeviceStore, type DevicesState } from '../devices/device-store';
import { useSessionStore, type SessionRuntime } from '../training/session-store';
import {
  CHECK_EVERY_MS,
  IDLE_MS,
  isCalm,
  rememberAttempt,
  RETURN_MS,
  startAutoUpdate,
  type WorkerStatus,
} from './auto-update';
import { usePwaStore } from './pwa-store';
import { holdUnsavedWork } from './unsaved-work';

const idleDevices: DevicesState = {
  supported: true,
  trainer: { status: 'none' },
  hr: { status: 'none' },
};

let stop: (() => void) | undefined;
let cleanup: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  location.hash = '#/';
  usePwaStore.setState({ waiting: undefined });
  useSessionStore.setState({ runtime: undefined });
  vi.spyOn(sharedDeviceStore(), 'getState').mockReturnValue(idleDevices);
});

afterEach(() => {
  stop?.();
  stop = undefined;
  cleanup.forEach((f) => f());
  cleanup = [];
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const update = vi.fn(() => Promise.resolve(undefined as never));

/** A waiting worker under a calm (idle) app; returns its postMessage. */
async function run(
  status: WorkerStatus | undefined = { version: 'v2', windows: 1 },
  wait = IDLE_MS + 5000,
) {
  const post = vi.fn();
  usePwaStore.setState({ waiting: { postMessage: post } as unknown as ServiceWorker });
  stop = startAutoUpdate({ update }, () => Promise.resolve(status));
  await vi.advanceTimersByTimeAsync(wait);
  return post;
}

describe('safe self-update', () => {
  it.each(['#/', '#/plan', '#/freestyle', '#/experiences', ''])(
    'updates on Start and the workout lists (%s)',
    async (hash) => {
      location.hash = hash;
      expect(await run()).toHaveBeenCalledExactlyOnceWith('hc-skip-waiting');
    },
  );

  it.each([
    '#/train',
    '#/setup/x',
    '#/summary',
    '#/editor/new',
    '#/settings',
    '#/music',
    '#/soundtrack/x',
    '#/plans/wizard',
  ])('never elsewhere (%s)', async (hash) => {
    location.hash = hash;
    expect(await run()).not.toHaveBeenCalled();
  });

  it('never while a ride is loaded, running or paused', async () => {
    useSessionStore.setState({ runtime: {} as SessionRuntime });
    expect(await run()).not.toHaveBeenCalled();
  });

  it.each([
    ['trainer', 'connected'],
    ['trainer', 'connecting'],
    ['hr', 'connected'],
    ['hr', 'reconnecting'],
  ] as const)('never with the %s %s', async (kind, status) => {
    vi.spyOn(sharedDeviceStore(), 'getState').mockReturnValue({
      ...idleDevices,
      [kind]: { status },
    });
    expect(await run()).not.toHaveBeenCalled();
  });

  it('never with unsaved work', async () => {
    cleanup.push(holdUnsavedWork());
    expect(await run()).not.toHaveBeenCalled();
  });

  it('never under an open dialog or over typed text', async () => {
    document.body.innerHTML = '<div role="dialog"></div>';
    const post = await run();
    expect(post).not.toHaveBeenCalled();
    document.body.innerHTML = '<input type="search" value="hill">';
    document.querySelector('input')!.focus();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(post).not.toHaveBeenCalled();
  });

  it('never while the app is hidden', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    expect(await run()).not.toHaveBeenCalled();
  });

  it('never with a second window open', async () => {
    expect(await run({ version: 'v2', windows: 2 })).not.toHaveBeenCalled();
  });

  it('never when the worker does not answer', async () => {
    const post = vi.fn();
    usePwaStore.setState({ waiting: { postMessage: post } as unknown as ServiceWorker });
    stop = startAutoUpdate({ update }, () => Promise.resolve(undefined));
    await vi.advanceTimersByTimeAsync(IDLE_MS + 5000);
    expect(post).not.toHaveBeenCalled();
  });

  it('waits for a minute without a touch', async () => {
    const post = await run(undefined, IDLE_MS - 5000);
    window.dispatchEvent(new Event('pointerdown'));
    await vi.advanceTimersByTimeAsync(IDLE_MS - 1000);
    expect(post).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(6000);
    expect(post).toHaveBeenCalledOnce();
  });

  it('updates at once on coming back to the app', async () => {
    const post = await run(undefined, 1000);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(post).toHaveBeenCalledOnce();
  });

  it('reloads by itself at most once per version', async () => {
    const post = await run();
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(post).toHaveBeenCalledOnce();
    // After the reload the same version still waits (the take-over failed): no second try.
    stop?.();
    expect(await run()).not.toHaveBeenCalled();
    stop?.();
    expect(await run({ version: 'v3', windows: 1 })).toHaveBeenCalledOnce();
  });

  it('looks for a new version every hour, not during a ride', async () => {
    update.mockClear();
    stop = startAutoUpdate({ update });
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS);
    expect(update).toHaveBeenCalledOnce();
    useSessionStore.setState({ runtime: {} as SessionRuntime });
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS);
    expect(update).toHaveBeenCalledOnce();
  });
});

describe('isCalm', () => {
  it('needs an idle minute, or a fresh return without a touch', () => {
    expect(isCalm(IDLE_MS, 0, undefined)).toBe(true);
    expect(isCalm(IDLE_MS - 1, 0, undefined)).toBe(false);
    expect(isCalm(5000, 1000, 4000)).toBe(true);
    expect(isCalm(5000, 4500, 4000)).toBe(false);
    expect(isCalm(4000 + RETURN_MS + 1, 1000, 4000)).toBe(false);
  });
});

describe('rememberAttempt', () => {
  it('refuses when storage cannot keep the version', () => {
    const broken = () => {
      throw new Error('blocked');
    };
    expect(rememberAttempt('v1', broken)).toBe(false);
    const deaf = { getItem: () => null, setItem: () => undefined } as unknown as Storage;
    expect(rememberAttempt('v1', () => deaf)).toBe(false);
  });
});
