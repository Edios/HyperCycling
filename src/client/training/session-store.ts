import { create } from 'zustand';
import { newId } from '../../domain/ids';
import type { Player } from '../../domain/player';
import type { PlanSlot } from '../../domain/plan';
import type { Segment } from '../../domain/segments';
import {
  createSessionEngine,
  restoreSessionEngine,
  type EngineEvent,
  type EngineSnapshot,
  type EngineState,
  type SessionEngine,
  type StartHold,
} from '../../domain/session-engine';
import type { ActiveSession, SessionOptions } from '../../domain/session-log';
import type { SessionConfig } from '../../domain/settings';
import type { Workout } from '../../domain/workout';
import { getRepositories } from '../data/repositories';
import { createAutosave, type Autosave } from './autosave';
import { createWakeLock, type WakeLockController } from './wake-lock';

export { createAutosave } from './autosave';
export type { Autosave, AutosaveOptions } from './autosave';

/**
 * Choices that apply to this ride only (set on Setup, changed in the quick settings). They never
 * write the saved Settings; a missing field falls back to the Settings default.
 */
export type { SessionOptions };

export interface SessionRuntime {
  workout: Workout;
  /** Already flattened with the effort table from settings. */
  segments: Segment[];
  config: SessionConfig;
  /** Session-only beeps / cues / world; see SessionOptions. */
  options?: SessionOptions;
  players: Player[];
  plan?: { planId: string; week: number; slot: PlanSlot; cycle?: number };
  /** Id of its line in the history. `load` gives a new ride its own; a resumed one keeps it. */
  rideId?: string;
}

export interface SessionStore {
  runtime?: SessionRuntime;
  state: EngineState;
  muted: boolean;
  /** With a snapshot the engine is restored paused. */
  load(r: SessionRuntime, snapshot?: EngineSnapshot): void;
  /** `hold` lets the start wait a few seconds after the countdown (see StartHold). */
  start(countdownSec?: number, hold?: StartHold): void;
  /** Skips what is left of the countdown and of the wait after it. */
  startNow(): void;
  pause(): void;
  resume(): void;
  next(): void;
  prev(): void;
  /** Unloads the runtime and discards the active session. */
  stop(): void;
  toggleMute(): void;
  /** Swaps the session config live (background, layout...); the engine and its time are untouched. */
  setConfig(config: SessionConfig): void;
  /** Who rides, picked during the ride; the engine and its time are untouched. */
  setPlayers(players: Player[]): void;
  /** Merges session-only options (beeps, cues, world); the saved Settings are never written. */
  setOptions(patch: SessionOptions): void;
  tick(): EngineEvent[];
  /** Tells the engine that the app is awake; ticks only when that showed that it had slept. */
  heartbeat(): void;
}

const IDLE_STATE: EngineState = {
  status: 'idle',
  segmentIndex: 0,
  workoutElapsedSec: 0,
  segmentElapsedSec: 0,
  segmentRemainingSec: 0,
};

// ---- injectable clock (test hook) -------------------------------------------------------------

let clock: () => number = () => performance.now();
export function setSessionClock(fn: () => number): void {
  clock = fn;
}
export function resetSessionClock(): void {
  clock = () => performance.now();
}

// ---- side effects (wake lock + persistence), replaceable in tests -----------------------------

export interface SessionSideEffects {
  wakeLock: WakeLockController;
  save(a: ActiveSession): Promise<void>;
  clear(): Promise<void>;
}

let engine: SessionEngine | undefined;
let overrides: SessionSideEffects | null = null;
let defaultWakeLock: WakeLockController | undefined;
let autosave: Autosave | undefined;

/** Test hook: pass `null` to restore the real wake lock and repositories. */
export function configureSessionSideEffects(fx: SessionSideEffects | null): void {
  overrides = fx;
  disposeAutosave();
}

function wakeLock(): WakeLockController {
  if (overrides) return overrides.wakeLock;
  defaultWakeLock ??= createWakeLock();
  return defaultWakeLock;
}

/** All persistence runs on one chain so a late save can never land after a clear. */
let chain: Promise<void> = Promise.resolve();
/** Bumped whenever pending saves must be dropped (dispose, stop, finish, load). */
let generation = 0;

function enqueue(op: () => Promise<void>, label: string): Promise<void> {
  const run = async (): Promise<void> => {
    try {
      await op();
    } catch (err) {
      console.warn(label + ' failed', err);
    }
  };
  chain = chain.then(run);
  return chain;
}

function rawSave(fx: SessionSideEffects | null, a: ActiveSession): Promise<void> {
  if (fx) return fx.save(a);
  return getRepositories().then((r) => r.activeSession.put(a));
}

function rawClear(fx: SessionSideEffects | null): Promise<void> {
  if (fx) return fx.clear();
  return getRepositories().then((r) => r.activeSession.clear());
}

function save(a: ActiveSession): Promise<void> {
  const gen = generation;
  const fx = overrides;
  return enqueue(async () => {
    if (gen === generation) await rawSave(fx, a);
  }, 'Autosave');
}

function clearActive(): Promise<void> {
  generation++; // drop saves that have not started yet
  const fx = overrides;
  return enqueue(() => rawClear(fx), 'Clearing active session');
}

function disposeAutosave(): void {
  generation++;
  autosave?.dispose();
  autosave = undefined;
}

function getAutosave(): Autosave {
  autosave ??= createAutosave({
    save,
    clear: clearActive,
    canResume: () => engine?.canResume() ?? false,
  });
  return autosave;
}

/**
 * Before the page is reloaded after a crash: pauses the ride in progress and stores it, resolving
 * once everything queued is written. Without a ride it only waits for the queue.
 */
export function keepActiveSession(): Promise<void> {
  const s = useSessionStore.getState();
  if (s.state.status === 'running')
    s.pause(); // saves too
  else if (engine?.canResume()) getAutosave().onEvent(s);
  return chain;
}

// ---- event bus ---------------------------------------------------------------------------------

type Listener = (e: EngineEvent, s: EngineState) => void;
const listeners = new Set<Listener>();

export function subscribeSessionEvents(cb: Listener): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

// ---- store -------------------------------------------------------------------------------------

export const useSessionStore = create<SessionStore>((set, get) => {
  const sync = (): void => {
    if (engine) set({ state: engine.getState() });
  };
  /** Wake lock follows the engine: held while counting down or running. */
  const syncWakeLock = (): void => {
    const status = engine?.getState().status;
    if (status === 'countdown' || status === 'running') void wakeLock().acquire();
    else void wakeLock().release();
  };
  const after = (immediateSave: boolean): void => {
    sync();
    syncWakeLock();
    if (immediateSave) getAutosave().onEvent(get());
  };

  return {
    runtime: undefined,
    state: IDLE_STATE,
    muted: false,

    load(r, snapshot) {
      if (engine) {
        // Unload the previous session cleanly. Resuming from a snapshot keeps the stored record.
        engine = undefined;
        disposeAutosave();
        void wakeLock().release();
        if (!snapshot) void clearActive();
      }
      engine = snapshot
        ? restoreSessionEngine(r.segments, clock, snapshot)
        : createSessionEngine(r.segments, clock);
      const rideId = (snapshot && r.rideId) || newId();
      set({ runtime: { ...r, rideId }, state: engine.getState() });
    },

    start(countdownSec, hold) {
      if (!engine) return;
      engine.start(countdownSec, hold);
      after(false);
    },

    startNow() {
      if (!engine) return;
      engine.startNow();
      after(false);
    },

    pause() {
      if (!engine) return;
      engine.pause();
      after(true);
    },

    resume() {
      if (!engine) return;
      engine.resume();
      after(false);
    },

    next() {
      if (!engine) return;
      engine.next();
      after(true);
    },

    prev() {
      if (!engine) return;
      engine.prev();
      after(true);
    },

    stop() {
      const hadRuntime = engine !== undefined;
      engine = undefined;
      disposeAutosave();
      set({ runtime: undefined, state: IDLE_STATE });
      void wakeLock().release();
      if (hadRuntime) void clearActive();
    },

    toggleMute() {
      set((s) => ({ muted: !s.muted }));
    },

    setConfig(config) {
      const runtime = get().runtime;
      if (!runtime) return;
      set({ runtime: { ...runtime, config } });
      // The stored record carries the config too: keep a later resume on the same background.
      if (engine?.canResume()) getAutosave().onEvent(get());
    },

    setPlayers(players) {
      const runtime = get().runtime;
      if (!runtime) return;
      const config = { ...runtime.config, playerIds: players.map((p) => p.id) };
      set({ runtime: { ...runtime, players, config } });
      // Kept in the stored record: a resumed ride has the same riders.
      if (engine?.canResume()) getAutosave().onEvent(get());
    },

    setOptions(patch) {
      const runtime = get().runtime;
      if (!runtime) return;
      set({ runtime: { ...runtime, options: { ...runtime.options, ...patch } } });
      // Kept in the stored record so a later resume rides with the same beeps / cues / world.
      if (engine?.canResume()) getAutosave().onEvent(get());
    },

    tick() {
      if (!engine) return [];
      const events = engine.tick();
      sync();
      const state = get().state;
      const finished = events.some((e) => e.type === 'finished');
      const suspended = events.some((e) => e.type === 'suspended');
      if (suspended || state.status === 'idle') syncWakeLock();
      try {
        for (const e of events) {
          for (const l of [...listeners]) {
            try {
              l(e, state);
            } catch (err) {
              console.error('Session event listener failed', err);
            }
          }
        }
      } finally {
        if (finished) {
          disposeAutosave();
          void wakeLock().release();
          void clearActive();
        }
      }
      if (!finished) {
        if (suspended || events.some((e) => e.type === 'segmentChanged'))
          getAutosave().onEvent(get());
        else getAutosave().onTick(get());
      }
      return events;
    },

    heartbeat() {
      const known = get().state.status;
      if (engine && engine.getState().status !== known) get().tick();
    },
  };
});
