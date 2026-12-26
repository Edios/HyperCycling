import type { RideRecord } from '../../domain/ride';
import { rideIdOf, type ActiveSession, type SessionLog } from '../../domain/session-log';
import { getRepositories } from '../data/repositories';

/** A finished ride on its way to the history: its line and, with sensors, its recording. */
export interface UnsavedRide {
  log: SessionLog;
  ride?: RideRecord;
}

/**
 * Whether a stored session is this finished ride: the last autosave of it stays behind when the
 * storage failed at the end of the ride.
 */
export function isSessionOf({ log }: UnsavedRide, active: ActiveSession): boolean {
  if (rideIdOf(active) === log.id) return true;
  // Records from before the ride had an id: the same workout, stored while the ride lasted.
  if (active.rideId !== undefined || active.workoutId !== log.workoutId) return false;
  const at = Date.parse(active.savedAt);
  return at >= Date.parse(log.startedAt) && at <= Date.parse(log.endedAt);
}

/** Removed by "Clear all data" like every key with this prefix; isolated in test mode. */
export const UNSAVED_RIDES_KEY = 'hypercycling.unsavedRides';

/** Rides the browser storage did not take: kept while the app stays open. */
const inMemory = new Map<string, UnsavedRide>();
/** Writes going on now, by ride id. */
const inFlight = new Map<string, Promise<boolean>>();

function readStored(): UnsavedRide[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(UNSAVED_RIDES_KEY) ?? '[]');
    if (!Array.isArray(value)) return [];
    return value.filter(
      (v: Partial<UnsavedRide> | null): v is UnsavedRide => typeof v?.log?.id === 'string',
    );
  } catch {
    return [];
  }
}

function writeStored(rides: UnsavedRide[]): boolean {
  try {
    if (rides.length === 0) localStorage.removeItem(UNSAVED_RIDES_KEY);
    else localStorage.setItem(UNSAVED_RIDES_KEY, JSON.stringify(rides));
    return true;
  } catch (err) {
    console.warn('Keeping an unsaved ride failed', err);
    return false;
  }
}

export function unsavedRides(): UnsavedRide[] {
  return [...readStored(), ...inMemory.values()];
}

/** Whether a copy of this ride outlives closing the app. */
export function survivesClosing(id: string): boolean {
  return readStored().some((r) => r.log.id === id);
}

/** Keeps a ride until it is in the history. */
function keep(item: UnsavedRide): void {
  const { id } = item.log;
  if (writeStored([...readStored().filter((r) => r.log.id !== id), item])) inMemory.delete(id);
  else inMemory.set(id, item);
}

/** Saved, or deleted by the rider: the copy goes. */
export function dropUnsavedRide(id: string): void {
  inMemory.delete(id);
  const stored = readStored();
  const rest = stored.filter((r) => r.log.id !== id);
  if (rest.length < stored.length) writeStored(rest);
}

export function clearUnsavedRides(): void {
  inMemory.clear();
  writeStored([]);
}

/**
 * Writes one ride to the history. The copy is made first and dropped only after every write
 * worked, so neither an error nor a tab closed half way loses the ride. Repeating it is harmless:
 * the records keep their id. A ride being written already is not written twice at once.
 */
export function storeRide(item: UnsavedRide): Promise<boolean> {
  const { id } = item.log;
  let writing = inFlight.get(id);
  if (!writing) {
    writing = writeRide(item).finally(() => inFlight.delete(id));
    inFlight.set(id, writing);
  }
  return writing;
}

async function writeRide(item: UnsavedRide): Promise<boolean> {
  const { log, ride } = item;
  keep(item);
  try {
    const repos = await getRepositories();
    // Another tab may have ridden on and saved more of this ride: a shorter copy never replaces it.
    const known = await repos.sessionLogs.get(log.id);
    if (!known || known.riddenSec <= log.riddenSec) {
      await repos.sessionLogs.put(log);
      // The ride stays on this device only (health data): never in the backup export.
      if (ride) await repos.rides.put({ ...ride, id: log.id, sessionLogId: log.id });
    }
    // Still stored as interrupted: the next start would offer it, or list it a second time.
    const active = await repos.activeSession.get();
    if (active && isSessionOf(item, active)) await repos.activeSession.clear();
  } catch (err) {
    console.warn('Saving the ride failed', err);
    return false;
  }
  dropUnsavedRide(log.id);
  return true;
}

/**
 * Tries every kept ride again, one after another. A first save that is still going on (the summary
 * was left at once) is not counted as saved late.
 */
export async function storeUnsavedRides(): Promise<{ saved: number; failed: number }> {
  const out = { saved: 0, failed: 0 };
  for (const item of unsavedRides()) {
    const firstSave = inFlight.has(item.log.id);
    if (!(await storeRide(item))) out.failed += 1;
    else if (!firstSave) out.saved += 1;
  }
  return out;
}
