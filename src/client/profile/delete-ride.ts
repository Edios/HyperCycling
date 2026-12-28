import { dropUnsavedRide } from '../summary/unsaved-rides';
import { type PlanProgress, type ProgressEntry } from '../../domain/plan';
import type { Repositories } from '../../domain/repositories';
import type { SessionLog } from '../../domain/session-log';
import { useLastResult } from '../training/last-result';

/** The entry is written right after the log; the clock may read a moment apart. */
const BEFORE_MS = 60_000;
/** "Count toward plan" can be switched on a while after the ride, from the open summary. */
const AFTER_MS = 3600_000;

interface TimedLog {
  log: SessionLog;
  end: number;
  order: number;
}

interface PlanChange {
  progress: PlanProgress;
  entry: ProgressEntry;
  replacement?: SessionLog;
}

/** Finds the first item at or after the boundary in a time sorted list. */
function boundary<T>(items: readonly T[], before: (item: T) => boolean): number {
  let low = 0;
  let high = items.length;
  while (low < high) {
    const mid = low + Math.floor((high - low) / 2);
    if (before(items[mid]!)) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** Resolves plan links and replacements from one snapshot, shared by preview and deletion. */
export function ridePlanChanges(
  all: readonly PlanProgress[],
  ride: SessionLog,
  logs: readonly SessionLog[],
): PlanChange[] {
  const byWorkout = new Map<string, TimedLog[]>();
  logs.forEach((log, order) => {
    const end = Date.parse(log.endedAt);
    if (!Number.isFinite(end)) return;
    const group = byWorkout.get(log.workoutId) ?? [];
    group.push({ log, end, order });
    byWorkout.set(log.workoutId, group);
  });
  for (const group of byWorkout.values()) group.sort((a, b) => a.end - b.end);

  const rideEnd = Date.parse(ride.endedAt);
  const occupied = new Set<string>();
  const changes: PlanChange[] = [];
  for (const progress of all) {
    for (const entry of progress.entries) {
      if (entry.status !== 'done') continue;
      if (entry.logId !== undefined) {
        occupied.add(entry.logId);
        if (entry.logId === ride.id) changes.push({ progress, entry });
        continue;
      }

      // A legacy entry can match only the latest ride in its window. An equal timestamp
      // on a different ride makes the match ambiguous, even if its ridden time differs.
      const at = Date.parse(entry.at);
      if (!Number.isFinite(at)) continue;
      const group = byWorkout.get(entry.workoutId) ?? [];
      const i = boundary(group, (item) => item.end <= at + BEFORE_MS) - 1;
      const latest = group[i];
      const previous = group[i - 1];
      if (
        latest &&
        latest.end >= at - AFTER_MS &&
        latest.end !== previous?.end &&
        (entry.riddenSec === undefined || entry.riddenSec === latest.log.riddenSec)
      ) {
        occupied.add(latest.log.id);
      }

      // Use the selected ride's own data, even if the history was refreshed since it was opened.
      const competitor = latest?.log.id === ride.id ? previous : latest;
      if (
        entry.workoutId === ride.workoutId &&
        (entry.riddenSec === undefined || entry.riddenSec === ride.riddenSec) &&
        rideEnd >= at - AFTER_MS &&
        rideEnd <= at + BEFORE_MS &&
        (!competitor || competitor.end < rideEnd)
      ) {
        changes.push({ progress, entry });
      }
    }
  }

  // For each workout, cache the nearest eligible ride for every possible cutoff in its
  // sorted history. Each plan can then apply its start time with a single binary search.
  const candidates = new Map<string, { end: number; best: TimedLog }[]>();
  for (const change of changes) {
    const { progress, entry } = change;
    let choices = candidates.get(entry.workoutId);
    if (!choices) {
      choices = [];
      let best: TimedLog | undefined;
      const group = byWorkout.get(entry.workoutId) ?? [];
      for (let i = group.length - 1; i >= 0; i--) {
        const item = group[i]!;
        const log = item.log;
        if (
          log.id === ride.id ||
          occupied.has(log.id) ||
          !(log.completed || log.riddenSec >= ride.riddenSec)
        ) {
          continue;
        }
        const distance = Math.abs(item.end - rideEnd);
        const bestDistance = best ? Math.abs(best.end - rideEnd) : Infinity;
        if (
          !best ||
          distance < bestDistance ||
          ((distance === bestDistance || Number.isNaN(distance)) && item.order < best.order)
        ) {
          best = item;
        }
        choices.push({ end: item.end, best });
      }
      choices.reverse();
      candidates.set(entry.workoutId, choices);
    }
    // The first ride can start the plan a moment after the ride itself.
    const since = Date.parse(progress.startedAt) - AFTER_MS;
    if (Number.isFinite(since)) {
      const match = choices[boundary(choices, (item) => item.end < since)];
      if (match) {
        change.replacement = match.best.log;
      }
    }
  }
  return changes;
}

/** Same slot identity as recordEntry and removeEntry, including legacy entries without a cycle. */
const slotKey = (entry: ProgressEntry): string => `${entry.cycle ?? 1}:${entry.week}:${entry.slot}`;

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
  // Update each plan once. Keep untouched entries in order, then append the last
  // replacement for each affected slot in the same order as individual updates.
  const byPlan = new Map<PlanProgress, Map<string, ProgressEntry | undefined>>();
  for (const { progress, entry, replacement } of ridePlanChanges(all, ride, logs)) {
    const updates = byPlan.get(progress) ?? new Map<string, ProgressEntry | undefined>();
    const key = slotKey(entry);
    updates.delete(key);
    updates.set(
      key,
      replacement
        ? {
            ...entry,
            at: replacement.endedAt,
            riddenSec: replacement.riddenSec,
            logId: replacement.id,
          }
        : undefined,
    );
    byPlan.set(progress, updates);
  }
  for (const [progress, updates] of byPlan) {
    const current = (await repos.planProgress.get(progress.id)) ?? progress;
    const entries = current.entries.filter((entry) => !updates.has(slotKey(entry)));
    for (const entry of updates.values()) if (entry) entries.push(entry);
    await repos.planProgress.put({ ...current, entries });
  }
  await repos.sessionLogs.remove(ride.id);
  // Saved only in part: the copy that waits for another try must not bring the ride back.
  dropUnsavedRide(ride.id);
}
