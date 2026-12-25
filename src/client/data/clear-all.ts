import { APP_ID } from '../../domain/export-bundle';
import type { Repositories } from '../../domain/repositories';

/**
 * Prefixes of the app's own browser keys. Only these are removed: on a shared origin (GitHub Pages)
 * other pages keep their own keys in the same storage.
 */
const OWN_KEY_PREFIXES = ['hypercycling.', 'spinning-tutor.', 'hc.', 'tour.'];

export function clearOwnKeys(storage: Storage): void {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
  for (const key of keys) {
    if (key !== null && OWN_KEY_PREFIXES.some((p) => key.startsWith(p))) storage.removeItem(key);
  }
}

/**
 * Removes every record and every browser key of the app. In test mode the repositories and the
 * storages are the demo profile's, so only that one is cleared.
 */
export async function clearAllData(
  repos: Repositories,
  storages: Storage[] = [localStorage, sessionStorage],
): Promise<void> {
  // First the atomic replace with nothing (the local server backs the database up before it) ...
  await repos.replaceAll({
    app: APP_ID,
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    workouts: [],
    players: [],
    planProgress: [],
    sessionLogs: [],
    soundtrackPlans: [],
    ownTracks: [],
    songFeedback: [],
    settings: null,
  });
  // ... then the ride recordings, which a backup bundle does not carry.
  for (const ride of await repos.rides.list()) await repos.rides.remove(ride.id);
  for (const storage of storages) clearOwnKeys(storage);
}
