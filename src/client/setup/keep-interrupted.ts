import { rideIdOf, type ActiveSession, type SessionLog } from '../../domain/session-log';
import { getRepositories } from '../data/repositories';

/** The history line of a ride that was interrupted and never resumed; undefined if nothing was ridden. */
export function interruptedLog(active: ActiveSession): SessionLog | undefined {
  // Records from before the time ridden was stored have only the position.
  const riddenSec = active.snapshot.riddenSec ?? active.snapshot.workoutElapsedSec;
  if (riddenSec <= 0) return undefined;
  return {
    // The ride's own id: a second try, or the tab it is still open in, never doubles the ride.
    id: rideIdOf(active),
    workoutId: active.workoutId,
    startedAt: new Date(Date.parse(active.savedAt) - riddenSec * 1000).toISOString(),
    endedAt: active.savedAt,
    riddenSec,
    completed: false,
    playerIds: active.config.playerIds,
    config: active.config,
  };
}

/** Clears the stored session unless another tab stored a newer one since `active` was read. */
export async function clearIfUnchanged(active: ActiveSession): Promise<void> {
  const repos = await getRepositories();
  const current = await repos.activeSession.get();
  if (current?.savedAt === active.savedAt) await repos.activeSession.clear();
}

/**
 * Moves an interrupted ride to the history as unfinished. Rejects when the history could not be
 * written; the stored session is then still there. The ride may have gone on, or ended, in another
 * tab meanwhile: its longer line in the history and its newer session stay as they are.
 */
export async function keepInterrupted(active: ActiveSession): Promise<void> {
  const repos = await getRepositories();
  const log = interruptedLog(active);
  const known = log && (await repos.sessionLogs.get(log.id));
  if (log && !(known && known.riddenSec >= log.riddenSec)) await repos.sessionLogs.put(log);
  await clearIfUnchanged(active);
}
