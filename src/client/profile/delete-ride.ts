import { dropUnsavedRide } from '../summary/unsaved-rides';
import { recordEntry, removeEntry, type PlanProgress, type ProgressEntry } from '../../domain/plan';
import type { Repositories } from '../../domain/repositories';
import type { SessionLog } from '../../domain/session-log';
import { useLastResult } from '../training/last-result';

/** The entry is written right after the log; the clock may read a moment apart. */
const BEFORE_MS = 60_000;
/** "Count toward plan" can be switched on a while after the ride, from the open summary. */
const AFTER_MS = 3600_000;

/**
 * Whether this ride ticked off this plan session. New entries name the ride. Older ones do not:
 * then it is the last ride of that workout before the entry was written, within an hour, with the
 * same time ridden when the entry has it. Anything less certain is left alone.
 */
function isEntryOf(e: ProgressEntry, ride: SessionLog, logs: readonly SessionLog[]): boolean {
  if (e.status !== 'done') return false;
  if (e.logId !== undefined) return e.logId === ride.id;
  if (e.workoutId !== ride.workoutId) return false;
  if (e.riddenSec !== undefined && e.riddenSec !== ride.riddenSec) return false;
  const at = Date.parse(e.at);
  const end = Date.parse(ride.endedAt);
  const fits = (ms: number): boolean => ms <= at + BEFORE_MS && ms >= at - AFTER_MS;
  if (!fits(end)) return false;
  return !logs.some((l) => {
    const other = Date.parse(l.endedAt);
    return l.id !== ride.id && l.workoutId === ride.workoutId && fits(other) && other >= end;
  });
}

export interface PlanLink {
  progress: PlanProgress;
  entry: ProgressEntry;
}

/** The plan sessions this ride ticked off (normally none or one). */
export function planLinks(
  all: readonly PlanProgress[],
  ride: SessionLog,
  logs: readonly SessionLog[],
): PlanLink[] {
  return all.flatMap((progress) =>
    progress.entries.filter((e) => isEntryOf(e, ride, logs)).map((entry) => ({ progress, entry })),
  );
}

/**
 * Another ride that covers the plan session this ride ticked off, so the session stays done: the
 * same workout, ridden since the plan began, to its end (or for at least as long as the deleted
 * ride) and not already the one behind another plan session. The nearest in time wins.
 */
export function coveringRide(
  all: readonly PlanProgress[],
  { progress, entry }: PlanLink,
  ride: SessionLog,
  logs: readonly SessionLog[],
): SessionLog | undefined {
  // Counting the first ride can be what starts the plan, a moment after that ride.
  const since = Date.parse(progress.startedAt) - AFTER_MS;
  const end = Date.parse(ride.endedAt);
  const away = (l: SessionLog): number => Math.abs(Date.parse(l.endedAt) - end);
  return logs
    .filter(
      (l) =>
        l.id !== ride.id &&
        l.workoutId === entry.workoutId &&
        Date.parse(l.endedAt) >= since &&
        (l.completed || l.riddenSec >= ride.riddenSec) &&
        planLinks(all, l, logs).length === 0,
    )
    .sort((a, b) => away(a) - away(b))[0];
}

/**
 * Deletes one ride: its recording, its tick in the plan (handed over when another ride of the same
 * workout covers the session), then its line in the history. The history line goes last, so after
 * a failure the ride is still listed and can be deleted again. The copy kept for the summary (in
 * session storage, when it was left without "Done") goes too.
 */
export async function deleteRide(repos: Repositories, ride: SessionLog): Promise<void> {
  const [all, logs] = await Promise.all([repos.planProgress.list(), repos.sessionLogs.list()]);
  await repos.rides.remove(ride.id);
  const last = useLastResult.getState();
  if (last.result?.logId === ride.id) last.clear();
  for (const { progress, entry } of planLinks(all, ride, logs)) {
    // Read again: another entry of the same plan may just have been removed.
    const current = (await repos.planProgress.get(progress.id)) ?? progress;
    const other = coveringRide(all, { progress, entry }, ride, logs);
    await repos.planProgress.put(
      other
        ? recordEntry(current, {
            ...entry,
            at: other.endedAt,
            riddenSec: other.riddenSec,
            logId: other.id,
          })
        : removeEntry(current, entry),
    );
  }
  await repos.sessionLogs.remove(ride.id);
  // Saved only in part: the copy that waits for another try must not bring the ride back.
  dropUnsavedRide(ride.id);
}
