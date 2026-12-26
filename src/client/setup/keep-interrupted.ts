import type { ActiveSession, SessionLog } from '../../domain/session-log';
import { getRepositories } from '../data/repositories';

/** The history line of a ride that was interrupted and never resumed; undefined if nothing was ridden. */
export function interruptedLog(active: ActiveSession): SessionLog | undefined {
  // Records from before the time ridden was stored have only the position.
  const riddenSec = active.snapshot.riddenSec ?? active.snapshot.workoutElapsedSec;
  if (riddenSec <= 0) return undefined;
  return {
    // The same record always gives the same line: a second try (or tab) never doubles the ride.
    id: `interrupted-${active.savedAt}`,
    workoutId: active.workoutId,
    startedAt: new Date(Date.parse(active.savedAt) - riddenSec * 1000).toISOString(),
    endedAt: active.savedAt,
    riddenSec,
    completed: false,
    playerIds: active.config.playerIds,
    config: active.config,
  };
}

/**
 * Moves an interrupted ride to the history as unfinished. Rejects when the history could not be
 * written; the stored session is then still there.
 */
export async function keepInterrupted(active: ActiveSession): Promise<void> {
  const repos = await getRepositories();
  const log = interruptedLog(active);
  if (log) await repos.sessionLogs.put(log);
  await repos.activeSession.clear();
}
