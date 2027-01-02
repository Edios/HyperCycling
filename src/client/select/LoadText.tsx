import { useMemo } from 'react';
import type { Segment } from '../../domain/segments';
import { trainingLoad } from '../../domain/training-load';
import { useT } from '../i18n';
import styles from './WorkoutList.module.css';

/** "Load 52": the planned training load of a workout; nothing when it cannot be counted. */
export function LoadText({
  segments,
  className = styles.load,
}: {
  segments: readonly Segment[];
  className?: string | undefined;
}) {
  const t = useT();
  const load = useMemo(() => trainingLoad(segments), [segments]);
  if (!load) return null;
  return (
    <span
      className={className}
      data-testid="workout-load"
      title={t(load.complete ? 'free.loadHint' : 'free.loadHintTest')}
    >
      {t(load.complete ? 'free.load' : 'free.loadWithTest', { n: load.value })}
    </span>
  );
}
