import { resolveResistanceMode } from '../../domain/settings';
import { memo, useMemo, type KeyboardEvent } from 'react';
import { flattenWorkout } from '../../domain/segments';
import type { Workout } from '../../domain/workout';
import { localizedText } from '../data/localized';
import { useSettings } from '../data/useSettings';
import { useLang, useT } from '../i18n';
import { EffortRing } from '../brand/EffortRing';
import { ProfileChart } from '../ui/ProfileChart';
import { LoadText } from './LoadText';
import { difficultyOf, minutesOf, primaryTag, tagEffectKey, tagKey } from './model';
import styles from './WorkoutList.module.css';

/** Ten ticks, the first `value` lit. */
export function DifficultyTicks({ value }: { value: number }) {
  const t = useT();
  return (
    <span className={styles.ticks} role="img" aria-label={t('free.difficulty', { n: value })}>
      {Array.from({ length: 10 }, (_, i) => (
        <i key={i} className={i < value ? styles.tickOn : undefined} />
      ))}
    </span>
  );
}

export const WorkoutRow = memo(function WorkoutRow({
  workout,
  selected,
  onSelect,
}: {
  workout: Workout;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const t = useT();
  const [lang] = useLang();
  const { settings } = useSettings();
  const name = localizedText(workout, lang).name;
  const segments = useMemo(
    () => flattenWorkout(workout, settings.effortTable, resolveResistanceMode(settings)),
    [workout, settings],
  );
  const difficulty = difficultyOf(segments);
  return (
    <div
      role="option"
      id={`wk-${workout.id}`}
      aria-selected={selected}
      data-testid="workout-card"
      data-selected={selected}
      className={`${styles.row} ${selected ? styles.sel : ''}`}
      onClick={() => onSelect(workout.id)}
    >
      <span className={styles.ring}>
        <EffortRing effort={difficulty} size={44} label={t('free.difficulty', { n: difficulty })} />
      </span>
      <div className={styles.head}>
        <span className={styles.name}>
          {name}
          {workout.source.kind === 'user' && (
            <span className={styles.badge} data-testid="mine-badge">
              {t('free.mineBadge')}
            </span>
          )}
        </span>
        <span
          className={styles.cat}
          data-testid="workout-kind"
          title={`${t(tagKey(primaryTag(workout)))} · ${t(tagEffectKey(primaryTag(workout)))}`}
        >
          {t(tagKey(primaryTag(workout)))}
          <span className={styles.effect}> · {t(tagEffectKey(primaryTag(workout)))}</span>
        </span>
        <div className={styles.stripRow}>
          <div className={styles.strip} data-testid="workout-strip">
            <ProfileChart segments={segments} height="1rem" solid />
          </div>
          <LoadText segments={segments} />
        </div>
      </div>
      <span className={styles.dur}>
        <span className={styles.durNum}>{minutesOf(workout)}</span>
        <small> {t('common.min')}</small>
      </span>
    </div>
  );
});

/**
 * Hairline-separated list of workouts; focus stays on the listbox and the active row follows.
 * A row (redesign v3): effort ring, name, kind and effect, a profile strip, and the minutes.
 */
export function WorkoutList({
  workouts,
  activeId,
  onSelect,
  onKeyDown,
  label,
}: {
  workouts: readonly Workout[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
  /** Accessible name; a group's title when the list is one of several. */
  label?: string;
}) {
  const t = useT();
  const active = activeId !== null && workouts.some((w) => w.id === activeId);
  return (
    <div
      role="listbox"
      tabIndex={0}
      aria-label={label ?? t('free.listLabel')}
      aria-activedescendant={active ? `wk-${activeId}` : undefined}
      className={styles.list}
      onKeyDown={onKeyDown}
    >
      {workouts.map((w) => (
        <WorkoutRow key={w.id} workout={w} selected={w.id === activeId} onSelect={onSelect} />
      ))}
    </div>
  );
}
