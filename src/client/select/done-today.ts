import { useEffect, useState } from 'react';
import { getRepositories } from '../data/repositories';
import { countsAsRide } from './model';

interface LogLike {
  workoutId: string;
  endedAt: string;
  completed: boolean;
  riddenSec: number;
}

/** Same calendar day on this device's clock. */
function sameDay(iso: string, now: Date): boolean {
  const d = new Date(iso);
  return (
    !Number.isNaN(d.getTime()) &&
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

/**
 * Workouts ridden today ("✓ Done today" after "Done" on the summary, redesign v3): a finished
 * ride or 10+ minutes, as the rotation hint counts a ride.
 */
export function doneTodayIds(logs: readonly LogLike[], now: Date): Set<string> {
  const out = new Set<string>();
  for (const l of logs) if (countsAsRide(l) && sameDay(l.endedAt, now)) out.add(l.workoutId);
  return out;
}

/** The workouts ridden today on this device, read once per mount. */
export function useDoneToday(): ReadonlySet<string> {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const repos = await getRepositories();
        const logs = await repos.sessionLogs.list();
        if (live) setIds(doneTodayIds(logs, new Date()));
      } catch (err) {
        console.warn('Loading session logs failed', err);
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  return ids;
}
