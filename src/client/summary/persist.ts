import { newId } from '../../domain/ids';
import {
  DEFAULT_PLAN_SETTINGS,
  recordEntry,
  removeEntry,
  type PlanProgress,
  type PlanSlot,
  type ProgressEntry,
} from '../../domain/plan';
import type { SessionLog } from '../../domain/session-log';
import { askForLastingStorage } from '../data/keep-data';
import { getRepositories } from '../data/repositories';
import type { LastResult } from '../training/last-result';
import { entryCycle, type CountTarget } from './model';
import { storeRide, unsavedRides, type UnsavedRide } from './unsaved-rides';

const logged = new WeakMap<LastResult, Promise<boolean>>();

export function buildSessionLog(result: LastResult, endedAt: string): SessionLog {
  return {
    id: result.logId ?? newId(),
    workoutId: result.workout.id,
    startedAt: result.startedAt,
    endedAt,
    riddenSec: result.riddenSec,
    completed: result.completed,
    playerIds: result.players.map((p) => p.id),
    config: result.config,
  };
}

/** The record of each result, made once: a retry keeps the id and the time the ride ended. */
const records = new WeakMap<LastResult, UnsavedRide>();

function recordOf(result: LastResult): UnsavedRide {
  let record = records.get(result);
  if (!record) {
    // After a reload the copy kept by the failed save is the ride as it was.
    record = unsavedRides().find((r) => r.log.id === result.logId) ?? {
      log: buildSessionLog(result, new Date().toISOString()),
      ...(result.ride ? { ride: result.ride } : {}),
      ...(result.resumedFrom ? { resumedFrom: result.resumedFrom } : {}),
    };
    records.set(result, record);
  }
  return record;
}

/**
 * Stores the session log and the recording, at most once per result (StrictMode and remounts call
 * this again and get the same promise). False when it failed: then the next call tries again, and
 * a copy is kept until it works (see unsaved-rides.ts).
 */
export function saveSessionLog(result: LastResult): Promise<boolean> {
  let saving = logged.get(result);
  if (!saving) {
    saving = storeRide(recordOf(result)).then((ok) => {
      if (ok) void askForLastingStorage();
      else logged.delete(result);
      return ok;
    });
    logged.set(result, saving);
  }
  return saving;
}

interface EntryState {
  /** Whether the done entry is currently written for this result. */
  applied: boolean;
  /** Entry the write replaced, restored when the toggle goes off. */
  previous: ProgressEntry | undefined;
  /** Slot the "on" write resolved; "off" reuses it and never recomputes. Unset until captured. */
  key: { week: number; slot: PlanSlot; cycle: number } | undefined;
  /** Writes run one after another so they land in toggle order. */
  queue: Promise<void>;
}

const entryStates = new WeakMap<LastResult, EntryState>();

function sameSlot(e: ProgressEntry, week: number, slot: string, cycle: number): boolean {
  return (e.cycle ?? 1) === cycle && e.week === week && e.slot === slot;
}

/**
 * Makes the plan progress match the toggle: on records a done entry, off puts back whatever the
 * entry replaced (or removes it). Does nothing when the state already matches. Resolves to whether
 * the plan matches the toggle; after a failed write the next call tries again.
 */
export function syncPlanEntry(
  result: LastResult,
  target: CountTarget,
  on: boolean,
): Promise<boolean> {
  let state = entryStates.get(result);
  if (!state) {
    state = { applied: false, previous: undefined, key: undefined, queue: Promise.resolve() };
    entryStates.set(result, state);
  }
  const st = state;
  const matches = (): boolean => st.applied === on;
  if (matches()) return st.queue.then(matches);
  st.applied = on;
  st.queue = st.queue.then(async () => {
    try {
      const repos = await getRepositories();
      const planId = target.plan.id;
      const at = new Date().toISOString();
      const progress: PlanProgress = (await repos.planProgress.get(planId)) ?? {
        id: planId,
        planId,
        startedAt: at,
        settings: DEFAULT_PLAN_SETTINGS,
        entries: [],
      };
      if (on) {
        const cycle = entryCycle(result, target.plan, progress);
        const key = { week: target.week, slot: target.slot, cycle };
        st.previous = progress.entries.find((e) => sameSlot(e, key.week, key.slot, cycle));
        st.key = key;
        await repos.planProgress.put(
          recordEntry(progress, {
            week: key.week,
            slot: key.slot,
            workoutId: result.workout.id,
            status: 'done',
            at,
            riddenSec: result.riddenSec,
            ...(cycle > 1 ? { cycle } : {}),
            ...(result.logId !== undefined ? { logId: result.logId } : {}),
          }),
        );
      } else if (st.key) {
        const removed = removeEntry(progress, st.key);
        await repos.planProgress.put(st.previous ? recordEntry(removed, st.previous) : removed);
      }
    } catch (err) {
      console.warn('Saving the plan progress failed', err);
      // Not written: unless a later toggle already changed it, the state is what it was.
      if (matches()) st.applied = !on;
    }
  });
  return st.queue.then(matches);
}
