import type { CSSProperties } from 'react';
import { effortRow, type EffortLevel } from '../../../domain/effort';
import type { Segment } from '../../../domain/segments';
import { useT } from '../../i18n';
import { formatClock } from '../format';
import { slopePolygons, stairPolygons } from '../../ui/ProfileChart';
import { axisWindow, ghostPolylines, type AxisMode, type AxisSpan, type GhostPoint } from './axis';
import hud from './hud.module.css';
import styles from './Timeline.module.css';

export interface TimelineProps {
  segments: readonly Segment[];
  elapsedSec: number;
  /** Zero-based index of the current block, for the "block n of m" caption. */
  blockIndex?: number;
  /** Workout name, first in the caption. */
  title?: string;
  /** Thin floor (Minimal): the caption keeps only the block and the time left. */
  mini?: boolean;
  /**
   * 'fixed' (default) shows the whole ride; 'follow' moves with it, one minute back and three
   * ahead (R9). A ride shorter than that window is always shown whole.
   */
  mode?: AxisMode;
  /** How much a following axis shows; one minute back and three ahead by default. */
  followSpan?: AxisSpan;
  /** Actual power over the ride so far, on the bars' 0-10 scale: the ghost line (R9). */
  ghost?: readonly GhostPoint[];
  /** false = only the bars: the layout writes the caption itself. */
  caption?: boolean;
  /** The effort level over each bar that is wide enough (following the ride only). */
  levels?: boolean;
  /** Shows the mode in the caption as a switch. */
  onToggleMode?: () => void;
  className?: string;
}

const MAX_EFFORT = 10;
/** Gap between bars, the same as `.bars` in Timeline.module.css. */
const BAR_GAP_PX = 2;
type BarState = 'past' | 'current' | 'future';

/**
 * The ghost line's pieces over one block: the points inside it plus one on each side, so the line
 * runs on to the block's edges (each piece is clipped to its own bar).
 */
function ghostPieces(points: readonly GhostPoint[], start: number, duration: number): string[] {
  const end = start + duration;
  const first = points.findIndex((p) => p.t >= start);
  if (first === -1) return [];
  let last = first;
  while (last + 1 < points.length && points[last + 1]!.t <= end) last += 1;
  const from = Math.max(0, first - 1);
  const to = Math.min(points.length - 1, last + 1);
  if (points[first]!.t > end && from === first - 1 && points[from]!.t < start) {
    // No point inside the block: only the stretch between its neighbours crosses it.
    return ghostPolylines(points.slice(from, first + 1), MAX_EFFORT);
  }
  return ghostPolylines(points.slice(from, to + 1), MAX_EFFORT);
}

/** Seconds of a bar that must be on screen for its level to fit over it. */
const LEVEL_MIN_SEC = 14;

/** The block's effort level, over the middle of what is still to ride of its bar on screen. */
function BarLevel({
  segment,
  x0,
  span,
  elapsedSec,
}: {
  segment: Segment;
  x0: number;
  span: number;
  elapsedSec: number;
}) {
  // Behind the playhead is the ghost line's place.
  const from = Math.max(segment.startSec, x0, elapsedSec);
  const to = Math.min(segment.startSec + segment.durationSec, x0 + span);
  if (to - from < LEVEL_MIN_SEC) return null;
  const mid = ((from + to) / 2 - segment.startSec) / segment.durationSec;
  return (
    <span className={styles.level} style={{ left: `${mid * 100}%` }} aria-hidden="true">
      {segment.effortStart}
    </span>
  );
}

/** Group P, the floor: workout name, block n of m, elapsed and remaining, and the whole timeline. */
export function Timeline({
  segments,
  elapsedSec,
  blockIndex,
  title,
  mini = false,
  mode = 'fixed',
  followSpan,
  ghost,
  onToggleMode,
  caption = true,
  levels = false,
  className,
}: TimelineProps) {
  const t = useT();
  const total = segments.reduce((sum, s) => sum + s.durationSec, 0);
  const safeElapsed = Number.isFinite(elapsedSec) ? elapsedSec : 0;
  const clamped = Math.min(Math.max(safeElapsed, 0), total);
  const { x0, span } = axisWindow(mode, clamped, total, followSpan);
  const follow = span > 0 && span < total;
  // The bars are separated by gaps and share only the width left after them, so the playhead
  // follows the same layout (the gaps before its bar plus its share of the rest). A plain
  // percentage of the whole width drifts off the bars, worse with many short blocks.
  const frac = total > 0 ? clamped / total : 0;
  const barIdx = Math.max(
    0,
    segments.findLastIndex((s) => s.startSec <= clamped),
  );
  // Following, the bars are a strip wider than the axis moved under it: the playhead stays at one
  // minute from the left edge (until the end of the ride comes into view).
  const cursorLeft = follow
    ? `${((clamped - x0) / span) * 100}%`
    : `calc(${barIdx * BAR_GAP_PX}px + ${frac} * (100% - ${Math.max(0, segments.length - 1) * BAR_GAP_PX}px))`;
  const stripStyle: CSSProperties | undefined = follow
    ? { width: `${(total / span) * 100}%`, transform: `translateX(${(-x0 / total) * 100}%)` }
    : undefined;
  const hasGhost = ghost !== undefined && ghost.length > 1 && span > 0;
  const blockText =
    blockIndex === undefined
      ? undefined
      : t('training.blockOf', { n: blockIndex + 1, total: segments.length });
  const sep = <span className={styles.sep} aria-hidden="true" />;
  const modeLabel = t(mode === 'follow' ? 'training.axis.follow' : 'training.axis.fixed');

  return (
    <div
      data-testid="timeline"
      data-g="P"
      data-mini={mini || undefined}
      data-mode={mode}
      data-window={follow ? `${Math.round(x0)}-${Math.round(x0 + span)}` : undefined}
      className={`${hud.sec} ${styles.root}${className ? ` ${className}` : ''}`}
    >
      {caption && (
        <div className={`${styles.meta} ${styles.wrap}`}>
          {!mini && title ? <b className={styles.title}>{title}</b> : <span />}
          <span className={styles.facts}>
            {blockText !== undefined && (
              <>
                <span data-testid="block-counter">{blockText}</span>
                {sep}
              </>
            )}
            {!mini && (
              <>
                <span>
                  {t('training.elapsedOf', {
                    elapsed: formatClock(Math.floor(clamped)),
                    total: formatClock(total),
                  })}
                </span>
                {sep}
              </>
            )}
            <span>{t('training.remaining', { time: formatClock(total - clamped) })}</span>
            {onToggleMode && (
              <button
                type="button"
                className={styles.mode}
                data-testid="axis-mode"
                data-mode={mode}
                title={t('training.axis.toggle')}
                aria-label={`${t('training.axis.toggle')}: ${modeLabel}`}
                // No focus on click: Space must keep pausing the ride, not press this again.
                onMouseDown={(e) => e.preventDefault()}
                onClick={onToggleMode}
              >
                {modeLabel}
              </button>
            )}
          </span>
        </div>
      )}
      <div className={styles.track} data-levels={(levels && follow) || undefined}>
        <div className={styles.viewport}>
          <div className={styles.bars} style={stripStyle} data-testid="timeline-bars">
            {segments.map((s) => {
              const end = s.startSec + s.durationSec;
              const state: BarState =
                end <= safeElapsed ? 'past' : s.startSec <= safeElapsed ? 'current' : 'future';
              const stepped = s.steps && s.steps.length > 1 ? s.steps : undefined;
              const topLevel = stepped
                ? Math.max(...stepped.map((x) => x.effort))
                : s.effortStart >= s.effortEnd
                  ? s.effortStart
                  : s.effortEnd;
              const poly = stepped
                ? stairPolygons(stepped, s.durationSec, topLevel)
                : slopePolygons(s.effortStart, s.effortEnd);
              const zone = effortRow(topLevel as EffortLevel).color;
              const style: CSSProperties & Record<'--c', string> = {
                '--c': zone,
                flexGrow: s.durationSec,
                height: `${(topLevel / MAX_EFFORT) * 100}%`,
              };
              return (
                <div
                  key={s.index}
                  data-state={state}
                  className={`${styles.bar} ${state === 'future' ? '' : styles[state]}`}
                  style={style}
                >
                  <b data-fill className={styles.fill} style={{ clipPath: poly.fill }} />
                  <b className={styles.edge} style={{ clipPath: poly.edge }} />
                  {levels && follow && (
                    <BarLevel segment={s} x0={x0} span={span} elapsedSec={clamped} />
                  )}
                </div>
              );
            })}
          </div>
          {hasGhost && (
            <div
              className={styles.ghostRow}
              style={stripStyle}
              aria-hidden="true"
              data-testid="ghost-line"
              data-points={ghost?.length}
            >
              {segments.map((s) => {
                const lines = ghost ? ghostPieces(ghost, s.startSec, s.durationSec) : [];
                return (
                  <div
                    key={s.index}
                    data-ghost-cell
                    className={styles.ghostCell}
                    style={{ flexGrow: s.durationSec }}
                  >
                    {lines.length > 0 && (
                      <svg
                        viewBox={`${s.startSec} 0 ${s.durationSec} 100`}
                        preserveAspectRatio="none"
                        data-block={s.index}
                      >
                        {lines.map((pts, i) => (
                          <g key={i}>
                            <polyline points={pts} className={styles.ghostHalo} />
                            <polyline points={pts} className={styles.ghostLine} />
                          </g>
                        ))}
                      </svg>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div data-cursor className={styles.cursor} style={{ left: cursorLeft }} />
      </div>
    </div>
  );
}
