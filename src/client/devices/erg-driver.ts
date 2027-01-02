/**
 * ERG driver: turns the workout's moment into Control Point commands for the connected trainer.
 * Runs on its own 1 s interval (and on every trainer notification), never on the render loop, so
 * the target still changes at a block boundary in a hidden tab.
 *
 * - After every (re)connect: Request Control → Start/Resume → the current target (pitfall 1.8).
 *   Errors on Start are logged and do not block (pitfall table 2).
 * - Control refused (0x05) or lost (status 0xFF): one more Request Control, then "blocked" with
 *   a message; two timeouts with the link up → one forced reconnect (oss-trainer-pitfalls #2).
 * - Last target wins: at most one command in flight; the next tick computes a fresh target.
 * - Sprint blocks (D2) ride on fixed resistance; the cadence guard (D4) is optional.
 * - The measured part of an FTP test rides on free resistance the rider sets, never on ERG.
 * - The rider can switch ERG off (free ride, flat road) and adjust ±5 %.
 */

import {
  requestControl,
  reset,
  setIndoorBikeSimulation,
  setTargetPower,
  setTargetResistance,
  startOrResume,
  stopOrPause,
  type ControlPointResponse,
} from '../../domain/ble/ftms';
import {
  BIAS_STEP_PCT,
  clampBias,
  clampFreeResistance,
  controlModeFor,
  ERG_CAP_PCT,
  ergTargetWatts,
  FREE_START_PCT,
  FREE_STEP_PCT,
  freeResistanceGrade,
  GUARD_IDLE,
  guardFactor,
  rampValue,
  sanePowerRange,
  shouldWrite,
  snapPowerWatts,
  SPRINT_RESISTANCE_PCT,
  startEntryRamp,
  startRamp,
  stepGuard,
  type ControlMode,
  type GuardState,
  type Ramp,
} from '../../domain/erg';
import { intensityAt, type Segment } from '../../domain/segments';
import type { TrainerSettings } from '../../domain/settings';
import type { DeviceStore } from './device-store';
import type { FtmsTrainer } from './trainer';

/** What the workout wants right now; null = no ride (setup, summary). */
export interface ErgMoment {
  segment: Segment;
  segmentIndex: number;
  elapsedInSegSec: number;
  /** Countdown, paused and finished are not running. */
  running: boolean;
  finished: boolean;
  ftp: number;
}

export type ErgStatus =
  /** No trainer, or not connected. */
  | 'idle'
  /** The trainer cannot take power targets, or its minimum exceeds the rider’s cap. */
  | 'unsupported'
  /** The rider switched ERG off: free ride on a flat road. */
  | 'manual'
  /** Taking control (Request Control, Start). */
  | 'starting'
  | 'erg'
  /** Sprint block on fixed resistance. */
  | 'resistance'
  /** FTP test block: no target, the rider sets the resistance. */
  | 'free'
  | 'paused'
  /** Another app holds the trainer. */
  | 'blocked'
  /** The rider's FTP is outside 50–600 W: no ERG until it is fixed (likely a typo). */
  | 'ftpInvalid';

export interface ErgSnapshot {
  status: ErgStatus;
  enabled: boolean;
  biasPct: number;
  /** Last target written (W), null in resistance / manual / idle. */
  targetW: number | null;
  /** The rider's resistance (%) in an FTP test block, also while paused there; null elsewhere. */
  freePct: number | null;
  /** The cadence guard lowered the target. */
  guardActive: boolean;
}

export interface ErgDriver {
  getSnapshot(): ErgSnapshot;
  subscribe(listener: () => void): () => void;
  setEnabled(on: boolean): void;
  /** ±1 step of 5 % of the target; in an FTP test block, of the free resistance. */
  nudge(steps: number): void;
  /** After "blocked": try to take control again. */
  retry(): void;
  /**
   * The rider goes on without the trainer: Stop and Reset release its load, and nothing takes
   * control or sets a load until this is off again.
   */
  setHeld(on: boolean): void;
  /** Runs one decision step now (also called by the interval and on trainer data). */
  step(): Promise<void>;
  /** End this driver and release the trainer with Stop and Reset (pitfall 1.10). */
  finish(): Promise<void>;
  dispose(): void;
}

export interface ErgDriverOptions {
  store: DeviceStore;
  moment: () => ErgMoment | null;
  settings: () => TrainerSettings;
  now?: () => number;
  tickMs?: number;
  /** No trainer data for this long during a ride forces a reconnect (pitfall 1.5). */
  watchdogMs?: number;
  /**
   * The trainer reported it was stopped on the device (status 0x02 or the safety key 0x03): the
   * ride should pause; ERG does not come back until the rider resumes it.
   */
  onDeviceStop?: (reason: 'stopped' | 'safetyKey') => void;
}

/** FTP outside this range is treated as a typo: no ERG targets from it (review #113). */
export const FTP_MIN_W = 50;
export const FTP_MAX_W = 600;
/** A 0x02 status this soon after our own Stop/Pause is our own. */
const OWN_STOP_MS = 2000;
/** Time for the first packet after a resume, before the watchdog may act. */
const RESUME_GRACE_MS = 5000;
/** Repeated failures to take control wait 1, 2, 4 … up to 30 s between attempts. */
const RETRY_MAX_MS = 30_000;

const FLAT_ROAD = { windMps: 0, gradePct: 0, crr: 0.004, cwKgPerM: 0.51 };

export function createErgDriver({
  store,
  moment,
  settings,
  now = () => Date.now(),
  tickMs = 1000,
  watchdogMs = 12_000,
  onDeviceStop,
}: ErgDriverOptions): ErgDriver {
  const listeners = new Set<() => void>();
  let snapshot: ErgSnapshot = {
    status: 'idle',
    enabled: true,
    biasPct: 0,
    targetW: null,
    freePct: null,
    guardActive: false,
  };
  let trainer: FtmsTrainer | null = null;
  let offTrainer: (() => void)[] = [];
  let controlled = false;
  // Request Control may have reached the trainer even if its reply was lost.
  let needsReset = false;
  let blocked = false;
  let refusals = 0;
  let timeouts = 0;
  let inFlight: Promise<void> | null = null;
  let terminal = false;
  let finishing: Promise<void> | null = null;
  let lastW: number | null = null;
  let lastAtMs: number | null = null;
  let lastSegment = -1;
  let lastFtp: number | null = null;
  let freePct = FREE_START_PCT;
  let lastFreePct: number | null = null;
  let lastMode: ControlMode | 'manual' | 'paused' | null = null;
  let ramp: Ramp | null = null;
  let guard: GuardState = GUARD_IDLE;
  let unsupported = false;
  let held = false;
  /** While held: this link got its Stop and Reset. */
  let released = false;
  // Stopped on the device: wait for the ride to be paused and resumed by the rider.
  let deviceStopped = false;
  let pausedSinceStop = false;
  // Our own Stop/Pause also makes the trainer report 0x02, before or after its 0x80 answer:
  // a 0x02 within OWN_STOP_MS of our command is not a stop on the device (review #115).
  let ownStopUntil = 0;
  let failures = 0;
  let nextAttemptMs = 0;
  /** Start of the current running stretch (start or resume of the ride); null while not running. */
  let ridingSinceMs: number | null = null;
  /** Running silence before the last pause; counts only while `atMs` is still the latest packet. */
  let carriedSilence = { atMs: 0, ms: 0 };

  function publish(patch: Partial<ErgSnapshot>): void {
    const next = { ...snapshot, ...patch };
    if (
      next.status === snapshot.status &&
      next.enabled === snapshot.enabled &&
      next.biasPct === snapshot.biasPct &&
      next.targetW === snapshot.targetW &&
      next.freePct === snapshot.freePct &&
      next.guardActive === snapshot.guardActive
    )
      return;
    snapshot = next;
    for (const l of listeners) l();
  }

  function loseControl(): void {
    controlled = false;
    lastW = null;
    lastAtMs = null;
    lastMode = null;
    ramp = null;
  }

  function follow(): void {
    const next = store.trainer();
    if (next === trainer) return;
    for (const off of offTrainer) off();
    offTrainer = [];
    trainer = next;
    loseControl();
    needsReset = false;
    unsupported = false;
    blocked = false;
    refusals = 0;
    if (!trainer) return;
    offTrainer.push(
      trainer.connection.subscribe((s) => {
        // A new link: the trainer forgot who controls it and the target (pitfall 1.8).
        if (s.state !== 'connected') {
          loseControl();
          needsReset = false;
          released = false;
        }
        void step();
      }),
      trainer.onStatus((s) => {
        if (s.kind === 'controlPermissionLost') {
          store.log.add('trainer', 'state', 'ERG: control lost (0xFF)');
          loseControl();
          needsReset = false;
        } else if (
          !terminal &&
          ((s.kind === 'unknown' && s.code === 0x03) ||
            (s.kind === 'stoppedOrPaused' && now() >= ownStopUntil))
        ) {
          // Stopped on the device (safety key 0x03, or stop/pause there 0x02): pause the ride and
          // do not take ERG back until the rider resumes (review #113).
          const reason = s.kind === 'stoppedOrPaused' ? 'stopped' : 'safetyKey';
          store.log.add('trainer', 'state', `ERG: stopped on the device (${reason})`);
          loseControl();
          deviceStopped = true;
          pausedSinceStop = false;
          onDeviceStop?.(reason);
        }
      }),
      trainer.onData(() => void step()),
    );
  }

  async function send(bytes: Uint8Array, cleanup = false): Promise<ControlPointResponse | null> {
    if (!trainer || (terminal && !cleanup)) return null;
    try {
      const res = await trainer.command(bytes);
      timeouts = 0;
      return res;
    } catch (error) {
      const name = (error as Error).name;
      store.log.add('trainer', 'error', `ERG ${name}: ${(error as Error).message}`);
      if (name === 'ControlPointTimeoutError') {
        timeouts += 1;
        // Some trainers accept control only on a fresh connection (oss-trainer-pitfalls #2). At the
        // end of the ride, dropping the link is the last way to free a trainer that stopped answering.
        if (timeouts >= 2) {
          timeouts = 0;
          forceReconnect('two Control Point timeouts');
        }
      }
      loseControl();
      return null;
    }
  }

  function forceReconnect(reason: string): void {
    const gatt = trainer?.connection.device.gatt;
    if (!gatt?.connected) return;
    store.log.add('trainer', 'state', `ERG: forcing a reconnect (${reason})`);
    // The connection sees a dropped link and runs its usual reconnect cycle.
    gatt.disconnect();
  }

  /** Stop, then Reset: the trainer drops the ERG load and gives control back (pitfall 1.10). */
  async function stopAndReset(): Promise<boolean> {
    ownStopUntil = now() + OWN_STOP_MS;
    await send(stopOrPause('stop'), true);
    const res = await send(reset(), true);
    loseControl();
    if (res?.result === 'success') needsReset = false;
    return res?.result === 'success';
  }

  async function requestTrainerControl(): Promise<ControlPointResponse | null> {
    if (terminal) return null;
    needsReset = true;
    const res = await send(requestControl());
    if (res && res.result !== 'success') needsReset = false;
    return res;
  }

  /** Riding without the trainer: once per link, repeated (more and more rarely) until it worked. */
  async function release(t: number): Promise<void> {
    publish({ status: 'idle', targetW: null, guardActive: false });
    if (released || t < nextAttemptMs) return;
    // Only who has control may stop it; Start is left out, so the trainer stays free.
    const allowed = controlled || (await requestTrainerControl())?.result === 'success';
    if (allowed && (await stopAndReset())) {
      released = true;
      failures = 0;
      return;
    }
    failures += 1;
    nextAttemptMs = now() + Math.min(RETRY_MAX_MS, 1000 * 2 ** (failures - 1));
  }

  async function takeControl(): Promise<boolean> {
    publish({ status: 'starting' });
    const res = await requestTrainerControl();
    if (terminal || !res) return false;
    if (res.result !== 'success') {
      refusals += 1;
      if (refusals >= 2) {
        blocked = true;
        publish({ status: 'blocked', targetW: null });
      }
      return false;
    }
    refusals = 0;
    const start = await send(startOrResume());
    if (terminal) return false;
    if (start && start.result !== 'success') {
      store.log.add('trainer', 'state', `ERG: Start answered ${start.result}, going on`);
    }
    controlled = true;
    // A late 0xFF from before this takeover may have cleared it while Start was in flight.
    needsReset = true;
    lastW = null;
    lastAtMs = null;
    lastMode = null;
    return true;
  }

  /** FTP test block: the rider's resistance; a road grade where the trainer has no levels. */
  async function rideFree(): Promise<void> {
    if (lastMode !== 'free' || lastFreePct !== freePct) {
      const pct = freePct;
      const hasLevels = trainer?.features()?.supportsResistance !== false;
      let res = hasLevels ? await send(setTargetResistance(pct)) : null;
      if (terminal || (hasLevels && !res)) return;
      if (res?.result !== 'success' && res?.result !== 'controlNotPermitted') {
        res = await send(
          setIndoorBikeSimulation({ ...FLAT_ROAD, gradePct: freeResistanceGrade(pct) }),
        );
        if (terminal || !res) return;
      }
      if (res.result === 'controlNotPermitted') {
        loseControl();
        publish({ status: 'starting', targetW: null, guardActive: false });
        return;
      }
      // Even when refused, do not repeat it every second: the next change tries again.
      if (res.result !== 'success') {
        store.log.add('trainer', 'state', `ERG: free resistance answered ${res.result}`);
      }
      lastMode = 'free';
      lastFreePct = pct;
      lastW = null;
      ramp = null;
    }
    publish({ status: 'free', targetW: null, guardActive: false });
  }

  async function decide(): Promise<void> {
    follow();
    const connected = trainer?.connection.status().state === 'connected';
    if (!trainer || !connected) {
      publish({ status: 'idle', targetW: null, guardActive: false });
      return;
    }
    const features = trainer.features();
    if (unsupported || (features && !features.supportsTargetPower)) {
      publish({ status: 'unsupported', targetW: null });
      return;
    }
    if (blocked) {
      publish({ status: 'blocked', targetW: null });
      return;
    }
    const m = moment();
    if (terminal) return;
    if (m?.finished) {
      // Finish waits for this decision to return before releasing the trainer.
      void finish();
      return;
    }
    const t = now();
    const free = m?.segment.freeTest === true && !m.finished;
    publish({ freePct: free ? freePct : null });

    // Watchdog: connected but silent while riding. Paused time is not silence (some trainers stop
    // sending when the cranks stop), but the silent riding time adds up across pauses: auto-pause
    // comes before the limit, so otherwise a dead data stream would never be reconnected. After a
    // resume the trainer gets a few seconds (less than auto-pause takes) to send again.
    const latest = trainer.latest();
    const carriedMs = latest && carriedSilence.atMs === latest.atMs ? carriedSilence.ms : 0;
    const silentMs =
      latest && ridingSinceMs !== null
        ? carriedMs + Math.max(0, t - Math.max(latest.atMs, ridingSinceMs))
        : carriedMs;
    if (!m?.running) {
      if (latest && ridingSinceMs !== null) carriedSilence = { atMs: latest.atMs, ms: silentMs };
      ridingSinceMs = null;
    } else {
      ridingSinceMs ??= t;
      if (silentMs > watchdogMs && t - ridingSinceMs >= RESUME_GRACE_MS) {
        forceReconnect('no data');
        return;
      }
    }

    if (held) {
      await release(t);
      return;
    }
    if (!m) {
      publish({ status: controlled ? 'paused' : 'idle', targetW: null });
      return;
    }
    if (!free && (m.ftp < FTP_MIN_W || m.ftp > FTP_MAX_W)) {
      publish({ status: 'ftpInvalid', targetW: null });
      return;
    }
    // Another rider on the trainer: without the last one's ±5 % steps, and with a soft ramp.
    const newRider = lastFtp !== null && lastFtp !== m.ftp;
    lastFtp = m.ftp;
    if (newRider) publish({ biasPct: 0 });
    if (deviceStopped) {
      if (!m.running) pausedSinceStop = true;
      if (!(m.running && pausedSinceStop)) {
        publish({ status: 'paused', targetW: null });
        return;
      }
      deviceStopped = false;
    }
    const mode = controlModeFor(m.segment, settings().sprintMode);
    const reportedRange = sanePowerRange(trainer.powerRange());
    const range = {
      ...reportedRange,
      max: Math.min(reportedRange.max, (m.ftp * ERG_CAP_PCT) / 100),
    };
    if (snapshot.enabled && mode === 'erg' && range.min > range.max) {
      if (controlled) await stopAndReset();
      publish({ status: 'unsupported', targetW: null, guardActive: false });
      return;
    }

    if (!controlled) {
      if (t < nextAttemptMs) return;
      const acquired = await takeControl();
      if (terminal) return;
      if (!acquired) {
        failures += 1;
        nextAttemptMs = t + Math.min(RETRY_MAX_MS, 1000 * 2 ** (failures - 1));
        return;
      }
      failures = 0;
      nextAttemptMs = 0;
    }

    // An FTP test block is free resistance whether ERG is on or off.
    if (!snapshot.enabled && !free) {
      if (lastMode === 'paused' && m.running) await send(startOrResume());
      if (terminal) return;
      if (lastMode !== 'manual') {
        const res = await send(setIndoorBikeSimulation(FLAT_ROAD));
        if (terminal) return;
        if (res) lastMode = 'manual';
      }
      publish({ status: 'manual', targetW: null, guardActive: false });
      return;
    }

    if (!m.running) {
      if (lastMode !== 'paused') {
        ownStopUntil = now() + OWN_STOP_MS;
        const res = await send(stopOrPause('pause'));
        if (terminal) return;
        if (res) lastMode = 'paused';
        lastW = null;
      }
      publish({ status: 'paused', targetW: null });
      return;
    }
    if (lastMode === 'paused') {
      await send(startOrResume());
      lastMode = null;
    }

    if (terminal || held) return;
    const boundary = m.segmentIndex !== lastSegment;
    if (mode === 'free') {
      await rideFree();
      return;
    }
    if (mode === 'resistance') {
      if (lastMode !== 'resistance' || boundary) {
        const res = await send(setTargetResistance(SPRINT_RESISTANCE_PCT));
        if (terminal) return;
        if (res) {
          // Even when refused, do not repeat it every second; the block ends soon.
          if (res.result !== 'success') {
            store.log.add('trainer', 'state', `ERG: resistance answered ${res.result}`);
          }
          lastMode = 'resistance';
          lastSegment = m.segmentIndex;
          lastW = null;
        }
      }
      publish({ status: 'resistance', targetW: null, guardActive: false });
      return;
    }

    const trainerSettings = settings();
    guard = trainerSettings.cadenceGuard
      ? stepGuard(guard, latest?.data.cadenceRpm ?? null, t)
      : GUARD_IDLE;
    const { ftpPct } = intensityAt(m.segment, m.elapsedInSegSec);
    const workoutW = ergTargetWatts({ ftp: m.ftp, ftpPct, biasPct: snapshot.biasPct, range });
    if (workoutW === null) return;
    const goal = snapPowerWatts(workoutW * guardFactor(guard, t), range);
    if (boundary || newRider || lastMode !== 'erg') {
      // No previous target (new control, after a pause, a reconnect or ERG back on): an entry
      // ramp from the measured power, never the full target at once (review #113 B3).
      const fresh = latest && t - latest.atMs <= 3000 ? (latest.data.powerW ?? null) : null;
      ramp = lastW === null ? startEntryRamp(fresh, goal, t) : startRamp(lastW, goal, m.ftp, t);
    } else if (ramp && ramp.toW !== goal) {
      ramp = { ...ramp, toW: goal };
    }
    // The ramp can start at the previous rider’s target, above the current rider’s cap.
    const target = ramp ? snapPowerWatts(rampValue(ramp, t), range) : goal;
    // The last step of a ramp is always written, even if it is only 1–2 W from the previous one.
    const rampEnds = ramp !== null && target === ramp.toW && lastW !== target;
    if (ramp && target === ramp.toW) ramp = null;
    if (
      shouldWrite({
        lastW,
        lastAtMs,
        nextW: target,
        nowMs: t,
        ftp: m.ftp,
        boundary: boundary || rampEnds || (lastW !== null && lastW > range.max),
      }) ||
      lastMode !== 'erg'
    ) {
      const res = await send(setTargetPower(target));
      if (terminal) return;
      if (res?.result === 'success') {
        lastW = target;
        lastAtMs = t;
        lastMode = 'erg';
        lastSegment = m.segmentIndex;
      } else if (res?.result === 'notSupported') {
        unsupported = true;
        publish({ status: 'unsupported', targetW: null });
        return;
      } else if (res?.result === 'controlNotPermitted') {
        loseControl();
      }
    }
    publish({
      status: controlled ? 'erg' : 'starting',
      targetW: lastW,
      guardActive: guard.phase === 'active' || guard.phase === 'recovering',
    });
  }

  async function step(): Promise<void> {
    if (terminal || inFlight) return; // last wins: the next tick computes a fresh target
    // Track this decision before it runs: a snapshot listener may call finish synchronously.
    inFlight = Promise.resolve().then(() => {
      if (!terminal) return decide();
    });
    try {
      await inFlight;
    } finally {
      inFlight = null;
    }
    await finishing;
  }

  function finish(): Promise<void> {
    if (finishing) return finishing;
    terminal = true;
    finishing = (async () => {
      // Even a failed decision must not skip the release.
      if (inFlight) await inFlight.catch(() => undefined);
      if (needsReset) await stopAndReset();
      loseControl();
    })().then(() => {
      publish({ status: 'idle', targetW: null, freePct: null, guardActive: false });
    });
    return finishing;
  }

  const offStore = store.subscribe(() => void step());
  const timer = setInterval(() => void step(), tickMs);

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setEnabled(on) {
      publish({ enabled: on });
      // Back to ERG: the next step writes the current target at once.
      if (on) lastMode = null;
      void step();
    },
    nudge(steps) {
      if (snapshot.freePct !== null) {
        freePct = clampFreeResistance(freePct + steps * FREE_STEP_PCT);
        publish({ freePct });
        void step();
        return;
      }
      publish({ biasPct: clampBias(snapshot.biasPct + steps * BIAS_STEP_PCT) });
      void step();
    },
    setHeld(on) {
      if (held === on) return;
      held = on;
      released = false;
      failures = 0;
      nextAttemptMs = 0;
      void step();
    },
    retry() {
      blocked = false;
      refusals = 0;
      failures = 0;
      nextAttemptMs = 0;
      loseControl();
      void step();
    },
    step,
    finish,
    dispose() {
      terminal = true;
      clearInterval(timer);
      offStore();
      for (const off of offTrainer) off();
      offTrainer = [];
      listeners.clear();
    },
  };
}
