import type { Repositories } from '../../domain/repositories';
import { fitsSegmentBudget } from '../../domain/workout';
import { isTestMode, TEST_DB_NAME } from '../testmode/test-mode';

let instance: Promise<Repositories> | undefined;

async function create(): Promise<Repositories> {
  // Test mode rides on a demo profile in its own database, in every build (also the one with a
  // local server): the rider's data is never read or written while it is on.
  if (isTestMode()) {
    const { createIndexedDbRepositories } = await import('../../storage/indexeddb');
    return createIndexedDbRepositories(TEST_DB_NAME);
  }
  // Dynamic imports keep the unused implementation out of the bundle for each build.
  if (import.meta.env.VITE_STORAGE === 'indexeddb') {
    const { createIndexedDbRepositories } = await import('../../storage/indexeddb');
    return createIndexedDbRepositories();
  }
  const { createHttpRepositories } = await import('../../storage/http');
  return createHttpRepositories(location.origin);
}

/** Older databases may already contain oversized workouts. Keep them available in exports. */
function guardWorkoutReads(repos: Repositories): Repositories {
  const workouts = repos.workouts;
  return {
    ...repos,
    workouts: {
      ...workouts,
      list: async () => (await workouts.list()).filter(fitsSegmentBudget),
      get: async (id) => {
        const w = await workouts.get(id);
        return w && fitsSegmentBudget(w) ? w : undefined;
      },
    },
  };
}

/**
 * Process-wide repositories chosen by `VITE_STORAGE` (`indexeddb`, otherwise the local HTTP API);
 * the demo profile's database in test mode.
 */
export function getRepositories(): Promise<Repositories> {
  instance ??= create().then(guardWorkoutReads).catch((err: unknown) => {
    instance = undefined; // allow a retry after a failed open
    throw err;
  });
  return instance;
}

export function resetRepositoriesForTests(): void {
  instance = undefined;
}
