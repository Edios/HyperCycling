import type { Segment } from './segments';

export type EngineStatus = 'idle' | 'countdown' | 'running' | 'paused' | 'finished';

export interface EngineState {
  status: EngineStatus;
  segmentIndex: number;
  /** Position in the workout; skipping a block moves it. */
  workoutElapsedSec: number;
  /**
   * Time really ridden: running time only, so a skipped block adds nothing and a repeated one
   * counts again. The engine always sets it; optional for states built by hand (previews).
   */
  riddenSec?: number;
  segmentElapsedSec: number;
  segmentRemainingSec: number;
  /** Seconds left while status === 'countdown'. */
  startCountdown?: number;
  /** The countdown is over, but the start waits (see `StartHold`): seconds left at most. */
  startHold?: number;
}

/** Lets the start wait a little after the countdown, for something worth waiting for (music). */
export interface StartHold {
  /** The ride starts after this many seconds of waiting whatever happens. */
  maxSec: number;
  /** Asked on every tick from the end of the countdown; the first `false` starts the ride. */
  wanted(): boolean;
}

export type EngineEvent =
  /** skipped = true when caused by next/prev/seek or a long gap. */
  | { type: 'segmentChanged'; from: number; to: number; skipped: boolean }
  | { type: 'countdownTick'; n: 3 | 2 | 1; phase: 'start' | 'segmentEnd' }
  /** The device slept: the ride was paused at the last moment the app was awake. */
  | { type: 'suspended' }
  | { type: 'finished' };

export interface EngineSnapshot {
  segmentIndex: number;
  workoutElapsedSec: number;
  /** Time really ridden; absent in records saved before it existed (the position stands in). */
  riddenSec?: number;
  status: 'paused' | 'running';
}

export interface SessionEngine {
  /** Counts down (`countdownSec` overrides the default for this start), then runs. */
  start(countdownSec?: number, hold?: StartHold): void;
  /** Ends a running countdown (and its hold): the next tick starts the workout. */
  startNow(): void;
  pause(): void;
  resume(): void;
  next(): void;
  prev(): void;
  seek(segmentIndex: number): void;
  /** Call every animation frame; returns events since the previous tick. */
  tick(): EngineEvent[];
  getState(): EngineState;
  snapshot(): EngineSnapshot;
  /** False when idle/countdown or finished: a snapshot would be meaningless and must not be persisted. */
  canResume(): boolean;
}

export interface SessionEngineOptions {
  /** Default 3. */
  startCountdownSec?: number;
  /** Default 2. A longer silence between ticks is applied without beeps. */
  gapThresholdSec?: number;
  /** Default `SUSPEND_GAP_SEC`. A silence longer than this was not ridden. */
  suspendGapSec?: number;
}

/**
 * The page was not running at all for this long: the computer slept, or the browser froze the tab.
 * A hidden tab is not that: its timers still run at least once a minute, and the ride goes on.
 */
export const SUSPEND_GAP_SEC = 120;

const COUNTDOWN_NS = [3, 2, 1] as const;

function isCountdownN(n: number): n is 3 | 2 | 1 {
  return n === 3 || n === 2 || n === 1;
}

/**
 * Time model: workout time is the sum of intervals during which the engine was running, measured
 * with the injected clock (integer milliseconds internally). Countdown and pause add nothing.
 * Every call, `getState` included, shows that the app is awake; a silence longer than
 * `suspendGapSec` pauses the ride where the silence began.
 */
function build(
  segments: Segment[],
  nowMs: () => number,
  opts: SessionEngineOptions,
  initialElapsedMs: number | null,
  initialRiddenMs = 0,
): SessionEngine {
  if (segments.length === 0) throw new Error('Session engine needs at least one segment');

  const last = segments.length - 1;
  const defaultCountdownSec = opts.startCountdownSec ?? 3;
  let countdownSec = defaultCountdownSec;
  let countdownMs = countdownSec * 1000;
  const gapMs = (opts.gapThresholdSec ?? 2) * 1000;
  const suspendMs = (opts.suspendGapSec ?? SUSPEND_GAP_SEC) * 1000;
  const startMsOf = segments.map((s) => Math.round(s.startSec * 1000));
  const endMsOf = segments.map((s) => Math.round((s.startSec + s.durationSec) * 1000));
  const totalMs = endMsOf[last] ?? 0;

  let status: EngineStatus = initialElapsedMs === null ? 'idle' : 'paused';
  /** Workout ms accumulated before `runStart`. */
  let accMs = initialElapsedMs === null ? 0 : Math.min(Math.max(initialElapsedMs, 0), totalMs);
  /** Ridden ms before `runStart`: like `accMs`, but jumps do not touch it. */
  let riddenAccMs = initialRiddenMs;
  /** Clock value at which the current running interval began (null unless running). */
  let runStart: number | null = null;
  let countdownStart = 0;
  let hold: StartHold | undefined;
  /** The countdown is over and the start waits for `hold`. */
  let holding = false;
  let lastCountdownN: number | null = null;
  let lastTickNow = 0;
  let lastIndex = indexAtMs(accMs);
  let jumped = false;
  let finishPending = false;
  let lastAwake = nowMs();
  let suspendPending = false;
  let endTrackIndex = -1;
  const endEmitted = new Set<number>();

  /** The clock, after dealing with a sleep since the last call. */
  function currentMs(): number {
    const now = nowMs();
    if (now - lastAwake > suspendMs) suspendAt(lastAwake);
    lastAwake = now;
    return now;
  }

  function suspendAt(at: number): void {
    if (status === 'countdown') {
      if (holding || at < countdownStart + countdownMs) {
        status = 'idle'; // like a cancelled countdown
        holding = false;
        lastCountdownN = null;
        return;
      }
      status = 'running';
      accMs = 0;
      runStart = countdownStart + countdownMs;
    }
    // Already at the end when the silence began: the ride is finished, not cut short.
    if (status !== 'running' || elapsedMsAt(at) >= totalMs) return;
    riddenAccMs = riddenMsAt(at);
    accMs = elapsedMsAt(at);
    runStart = null;
    status = 'paused';
    suspendPending = true;
  }

  function indexAtMs(ms: number): number {
    let lo = 0;
    let hi = last;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((startMsOf[mid] ?? 0) <= ms) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  function elapsedMsAt(now: number): number {
    const live = runStart === null ? accMs : accMs + (now - runStart);
    return Math.min(Math.max(live, 0), totalMs);
  }

  /** Ridden time: what was kept plus the current interval, which ends with the workout. */
  function riddenMsAt(now: number): number {
    return riddenAccMs + (elapsedMsAt(now) - accMs);
  }

  /** In whole ms, so adding up the intervals leaves no rounding dust. */
  function riddenSecAt(now: number): number {
    return Math.round(riddenMsAt(now)) / 1000;
  }

  /** Marks segmentEnd ticks that cannot be heard any more for a given remaining time. */
  function markPassed(remainingMs: number): void {
    for (const n of COUNTDOWN_NS) if (n * 1000 >= remainingMs) endEmitted.add(n);
  }

  function resetEndTracking(index: number, elapsedMs: number): void {
    endTrackIndex = index;
    endEmitted.clear();
    markPassed((endMsOf[index] ?? 0) - elapsedMs);
  }

  function jumpTo(index: number): void {
    const target = Math.min(Math.max(index, 0), last);
    const now = currentMs();
    riddenAccMs = riddenMsAt(now);
    accMs = startMsOf[target] ?? 0;
    if (runStart !== null) runStart = now;
    jumped = true;
    resetEndTracking(target, accMs);
  }

  function finishNow(): void {
    riddenAccMs = riddenMsAt(currentMs());
    status = 'finished';
    accMs = totalMs;
    runStart = null;
    finishPending = true;
  }

  const isActive = (): boolean => status === 'running' || status === 'paused';

  function currentIndex(now: number): number {
    return indexAtMs(elapsedMsAt(now));
  }

  return {
    start(seconds = defaultCountdownSec, startHold) {
      if (status !== 'idle') return;
      hold = startHold;
      holding = false;
      countdownSec = seconds;
      countdownMs = seconds * 1000;
      const now = currentMs();
      status = 'countdown';
      countdownStart = now;
      lastCountdownN = null;
      lastTickNow = now;
    },

    startNow() {
      const now = currentMs();
      if (status !== 'countdown') return;
      countdownStart = now - countdownMs;
      hold = undefined;
      holding = false;
    },

    pause() {
      if (status === 'countdown') {
        status = 'idle';
        holding = false;
        lastCountdownN = null;
        return;
      }
      const now = currentMs();
      if (status !== 'running' || runStart === null) return;
      const elapsed = elapsedMsAt(now);
      if (elapsed >= totalMs) {
        finishNow();
        return;
      }
      riddenAccMs = riddenMsAt(now);
      accMs = elapsed;
      runStart = null;
      status = 'paused';
    },

    resume() {
      if (status !== 'paused') return;
      const now = currentMs();
      runStart = now;
      lastTickNow = now;
      status = 'running';
    },

    next() {
      if (!isActive()) return;
      const idx = currentIndex(currentMs());
      if (idx >= last) finishNow();
      else jumpTo(idx + 1);
    },

    prev() {
      if (!isActive()) return;
      const now = currentMs();
      const elapsed = elapsedMsAt(now);
      const idx = indexAtMs(elapsed);
      const intoSegment = elapsed - (startMsOf[idx] ?? 0);
      jumpTo(intoSegment > 3000 ? idx : Math.max(idx - 1, 0));
    },

    seek(segmentIndex) {
      if (!isActive() || !Number.isFinite(segmentIndex)) return;
      jumpTo(Math.trunc(segmentIndex));
    },

    tick() {
      const now = currentMs();
      if (status === 'idle' || (status === 'finished' && !finishPending)) return [];
      const events: EngineEvent[] = [];
      const gap =
        suspendPending ||
        ((status === 'running' || status === 'countdown') && now - lastTickNow > gapMs);
      lastTickNow = now;

      if (status === 'countdown') {
        const into = now - countdownStart;
        if (into < countdownMs) {
          const n = countdownSec - Math.floor(into / 1000);
          if (n !== lastCountdownN) {
            lastCountdownN = n;
            if (isCountdownN(n)) events.push({ type: 'countdownTick', n, phase: 'start' });
          }
          return events;
        }
        const maxHoldMs = hold ? hold.maxSec * 1000 : 0;
        if (into < countdownMs + maxHoldMs && hold?.wanted()) {
          holding = true;
          return events;
        }
        status = 'running';
        accMs = 0;
        // Waiting is not riding: the clock starts when the wait ends, at the latest at its limit.
        runStart =
          countdownStart + (holding ? Math.min(into, countdownMs + maxHoldMs) : countdownMs);
        holding = false;
        resetEndTracking(0, 0);
      }

      const elapsed = elapsedMsAt(now);
      const idx = indexAtMs(elapsed);
      const changed = idx !== lastIndex;

      if (status === 'running' && elapsed >= totalMs) finishNow();

      if (status === 'running' && !gap && !changed && idx < last) {
        if (endTrackIndex !== idx) resetEndTracking(idx, elapsed);
        const remaining = (endMsOf[idx] ?? 0) - elapsed;
        for (const n of COUNTDOWN_NS) {
          if (remaining <= n * 1000 && remaining > (n - 1) * 1000 && !endEmitted.has(n)) {
            endEmitted.add(n);
            events.push({ type: 'countdownTick', n, phase: 'segmentEnd' });
          }
        }
      } else if (changed || gap) {
        // Silent catch-up: no beeps for the skipped span.
        resetEndTracking(idx, elapsed);
      }

      if (changed) {
        events.push({ type: 'segmentChanged', from: lastIndex, to: idx, skipped: jumped || gap });
        lastIndex = idx;
      }
      jumped = false;

      if (suspendPending) {
        suspendPending = false;
        events.push({ type: 'suspended' });
      }
      if (finishPending) {
        finishPending = false;
        events.push({ type: 'finished' });
      }
      return events;
    },

    getState() {
      const now = currentMs();
      if (status === 'idle' || status === 'countdown') {
        const first = segments[0];
        const state: EngineState = {
          status,
          segmentIndex: 0,
          workoutElapsedSec: 0,
          riddenSec: 0,
          segmentElapsedSec: 0,
          segmentRemainingSec: first ? first.durationSec : 0,
        };
        if (holding && hold) {
          const left = countdownStart + countdownMs + hold.maxSec * 1000 - now;
          state.startHold = Math.min(Math.max(Math.ceil(left / 1000), 1), hold.maxSec);
        } else if (status === 'countdown') {
          const n = countdownSec - Math.floor(Math.max(now - countdownStart, 0) / 1000);
          state.startCountdown = Math.min(Math.max(n, 1), countdownSec);
        }
        return state;
      }
      const elapsed = elapsedMsAt(now);
      const idx = indexAtMs(elapsed);
      const segStart = startMsOf[idx] ?? 0;
      const segEnd = endMsOf[idx] ?? 0;
      return {
        status,
        segmentIndex: idx,
        workoutElapsedSec: elapsed / 1000,
        riddenSec: riddenSecAt(now),
        segmentElapsedSec: (elapsed - segStart) / 1000,
        segmentRemainingSec: (segEnd - elapsed) / 1000,
      };
    },

    canResume() {
      return status === 'running' || status === 'paused';
    },

    snapshot() {
      const now = currentMs();
      const started = status !== 'idle' && status !== 'countdown';
      const elapsed = started ? elapsedMsAt(now) : 0;
      return {
        segmentIndex: indexAtMs(elapsed),
        workoutElapsedSec: elapsed / 1000,
        riddenSec: started ? riddenSecAt(now) : 0,
        status: status === 'running' ? 'running' : 'paused',
      };
    },
  };
}

export function createSessionEngine(
  segments: Segment[],
  nowMs: () => number,
  opts: SessionEngineOptions = {},
): SessionEngine {
  return build(segments, nowMs, opts, null);
}

/** Always restores as 'paused'; the segment is derived from time, `snap.segmentIndex` is ignored. */
export function restoreSessionEngine(
  segments: Segment[],
  nowMs: () => number,
  snap: EngineSnapshot,
  opts: SessionEngineOptions = {},
): SessionEngine {
  const toMs = (sec: number): number =>
    Number.isFinite(sec) && sec > 0 ? Math.round(sec * 1000) : 0;
  const elapsedMs = toMs(snap.workoutElapsedSec);
  const riddenMs = snap.riddenSec === undefined ? elapsedMs : toMs(snap.riddenSec);
  return build(segments, nowMs, opts, elapsedMs, riddenMs);
}
