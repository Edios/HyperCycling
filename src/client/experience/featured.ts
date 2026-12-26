import { useEffect, useState } from 'react';
import { EXPERIENCE_LEVELS, type Experience } from '../../domain/experience';
import { getRepositories } from '../data/repositories';

interface LogLike {
  workoutId: string;
  completed: boolean;
}

/** Workouts ridden to the end at least once, at any time. */
export function completedIds(logs: readonly LogLike[]): Set<string> {
  return new Set(logs.filter((l) => l.completed).map((l) => l.workoutId));
}

/** Newest first by `updatedAt`; of the same day the shorter one, then the easier one. */
function byNewest(a: Experience, b: Experience): number {
  const rank = (e: Experience): number => EXPERIENCE_LEVELS.indexOf(e.level);
  return (
    Date.parse(b.updatedAt) - Date.parse(a.updatedAt) ||
    a.lengthMin - b.lengthMin ||
    rank(a) - rank(b)
  );
}

/**
 * The Experience offered by default: the newest one the rider has not completed yet, or the newest
 * of all when every one is done. Undefined only for an empty list.
 */
export function featuredExperience(
  list: readonly Experience[],
  completed: ReadonlySet<string>,
): Experience | undefined {
  const sorted = [...list].sort(byNewest);
  return sorted.find((e) => !completed.has(e.workoutRef.id)) ?? sorted[0];
}

/** The completed workouts from the ride history, read once per mount; undefined while loading. */
export function useCompletedWorkouts(): ReadonlySet<string> | undefined {
  const [ids, setIds] = useState<ReadonlySet<string>>();
  useEffect(() => {
    let live = true;
    void (async () => {
      let done = new Set<string>();
      try {
        const repos = await getRepositories();
        done = completedIds(await repos.sessionLogs.list());
      } catch (err) {
        console.warn('Loading session logs failed', err);
      }
      if (live) setIds(done);
    })();
    return () => {
      live = false;
    };
  }, []);
  return ids;
}
