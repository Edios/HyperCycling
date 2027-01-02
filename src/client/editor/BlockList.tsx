import { useEffect, useRef, type Dispatch } from 'react';
import { effortRow, type EffortTable } from '../../domain/effort';
import type { RepeatBlock, Workout } from '../../domain/workout';
import { useT } from '../i18n';
import { formatClock } from '../training/format';
import { Icon } from '../ui/Icon';
import { blockTitle } from './block-text';
import type { EditorAction } from './editor-state';
import { blockTotalSec, intensityEffort, type Leaf } from './model';
import styles from './BlockList.module.css';

export interface BlockListProps {
  workout: Workout;
  selectedId: string | undefined;
  readOnly: boolean;
  table: EffortTable;
  dispatch: Dispatch<EditorAction>;
}

/** The workout as a list: one row per block, a series as a frame with its blocks inside. */
export function BlockList({ workout, selectedId, readOnly, table, dispatch }: BlockListProps) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  // The selected row stays in view, also when the panel takes more of a phone's screen.
  useEffect(() => {
    const list = root.current;
    if (!selectedId || !list) return undefined;
    const show = (): void =>
      [...list.querySelectorAll<HTMLElement>('[data-row]')]
        .find((el) => el.dataset.row === selectedId)
        ?.scrollIntoView?.({ block: 'nearest' });
    show();
    if (typeof ResizeObserver === 'undefined' || !list.parentElement) return undefined;
    const observer = new ResizeObserver(show);
    observer.observe(list.parentElement);
    return () => observer.disconnect();
  }, [selectedId]);

  const pick = (id: string): void =>
    dispatch({ type: 'select', id: id === selectedId ? undefined : id });

  const row = (b: Leaf) => {
    const from = intensityEffort(b.kind === 'steady' ? b.intensity : b.from, table);
    const to = b.kind === 'steady' ? from : intensityEffort(b.to, table);
    const song = workout.musicCues.find((c) => c.blockId === b.id);
    const on = b.id === selectedId;
    const title = blockTitle(t, workout, b, table);
    const effort = b.kind === 'ramp' ? `${from}–${to}` : String(from);
    // One sentence for a screen reader: the columns alone would run together.
    const spoken = [
      title,
      formatClock(b.durationSec),
      `${t('editor.inspector.effort')} ${effort}`,
      b.rpm === undefined ? '' : `${b.rpm} ${t('editor.inspector.rpmUnit')}`,
      b.position ? t(`editor.inspector.${b.position}`) : '',
      b.cue ?? '',
      song ? t('editor.inspector.track') : '',
    ];
    return (
      <button
        key={b.id}
        type="button"
        data-testid="block-row"
        data-row={b.id}
        aria-pressed={on}
        aria-label={spoken.filter(Boolean).join(', ')}
        className={`${styles.row} ${on ? styles.on : ''}`}
        style={{ ['--c' as string]: effortRow(from > to ? from : to, table).color }}
        onClick={() => pick(b.id)}
      >
        <span className={styles.effort}>
          {b.kind === 'ramp' ? <small>{effort}</small> : effort}
        </span>
        <span className={styles.time}>{formatClock(b.durationSec)}</span>
        <span className={styles.main}>
          <span className={styles.name}>{title}</span>
          {b.cue && <small>{b.cue}</small>}
        </span>
        <span className={styles.side}>
          {song && <Icon name="music" size={16} />}
          {b.position && <span>{t(`editor.inspector.${b.position}`)}</span>}
          {b.rpm !== undefined && <span>{t('editor.rpmShort', { n: b.rpm })}</span>}
        </span>
      </button>
    );
  };

  const series = (b: RepeatBlock) => {
    const on = b.id === selectedId;
    const label = t('editor.inspector.times');
    const step = (dir: 1 | -1): void =>
      dispatch({ type: 'updateBlock', id: b.id, patch: { times: b.times + dir } });
    return (
      <div
        key={b.id}
        data-testid="block-series"
        data-row={b.id}
        className={`${styles.series} ${on ? styles.on : ''}`}
      >
        <div className={styles.seriesHead}>
          <div className={styles.times}>
            <button
              type="button"
              aria-label={t('editor.stepLess', { what: label })}
              disabled={readOnly || b.times <= 2}
              onClick={() => step(-1)}
            >
              −
            </button>
            <b data-testid="series-times">{b.times}×</b>
            <button
              type="button"
              aria-label={t('editor.stepMore', { what: label })}
              disabled={readOnly || b.times >= 50}
              onClick={() => step(1)}
            >
              +
            </button>
          </div>
          <button
            type="button"
            className={styles.seriesName}
            aria-pressed={on}
            onClick={() => pick(b.id)}
          >
            {t('editor.seriesName')}
            <small>{t('editor.seriesTotal', { time: formatClock(blockTotalSec(b)) })}</small>
          </button>
        </div>
        {b.blocks.map(row)}
      </div>
    );
  };

  return (
    <div
      ref={root}
      className={styles.list}
      role="group"
      aria-label={t('editor.blocks')}
      data-testid="block-list"
      data-tour="list"
    >
      {workout.blocks.map((b) => (b.kind === 'repeat' ? series(b) : row(b)))}
    </div>
  );
}
