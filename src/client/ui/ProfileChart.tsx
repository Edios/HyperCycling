import type { CSSProperties } from 'react';
import { effortRow, type EffortLevel } from '../../domain/effort';
import type { Segment } from '../../domain/segments';
import styles from './ProfileChart.module.css';

export interface ProfileChartProps {
  segments: readonly Segment[];
  /** Height in px, or any CSS length. */
  height: number | string;
  /** Seconds already ridden; bars that end before it are dimmed. */
  pastSec?: number;
  /** Thicker top edge, used on the large hero charts. */
  thick?: boolean;
  /** Filled bars in the effort colours (Start and Workouts), without the glow. */
  solid?: boolean;
}

const MAX_EFFORT = 10;

/** Clip a bar (full height = its taller end) to the slope from `from` to `to` (efforts 1..10). */
export function slopePolygons(
  from: number,
  to: number,
  edge = '3px',
): { fill: string; edge: string } {
  const top = Math.max(from, to);
  const yFrom = (1 - from / top) * 100;
  const yTo = (1 - to / top) * 100;
  return {
    fill: `polygon(0 ${yFrom}%, 100% ${yTo}%, 100% 100%, 0 100%)`,
    edge: `polygon(0 ${yFrom}%, 100% ${yTo}%, 100% calc(${yTo}% + ${edge}), 0 calc(${yFrom}% + ${edge}))`,
  };
}

/** Staircase for a stepped ramp: one horizontal run per step (efforts 1..10, bar height = `top`). */
export function stairPolygons(
  steps: readonly { offsetSec: number; durationSec: number; effort: number }[],
  durationSec: number,
  top: number,
  edge = '3px',
): { fill: string; edge: string } {
  const pct = (v: number): string => `${Math.round(v * 1000) / 1000}%`;
  const upper: [string, string][] = [];
  for (const st of steps) {
    const y = pct((1 - st.effort / top) * 100);
    upper.push([pct((st.offsetSec / durationSec) * 100), y]);
    upper.push([pct(((st.offsetSec + st.durationSec) / durationSec) * 100), y]);
  }
  const fillPts = [...upper, ['100%', '100%'], ['0%', '100%']].map(([x, y]) => `${x} ${y}`);
  const back = [...upper].reverse().map(([x, y]) => `${x} calc(${y} + ${edge})`);
  const edgePts = [...upper.map(([x, y]) => `${x} ${y}`), ...back];
  return { fill: `polygon(${fillPts.join(', ')})`, edge: `polygon(${edgePts.join(', ')})` };
}

const MAX_PROFILE_BARS = 256;
type ProfileBar = Pick<
  Segment,
  'index' | 'startSec' | 'durationSec' | 'effortStart' | 'effortEnd' | 'steps'
>;

function peakEffort(bar: ProfileBar): EffortLevel {
  return bar.steps?.length
    ? (Math.max(...bar.steps.map((step) => step.effort)) as EffortLevel)
    : bar.effortStart >= bar.effortEnd
      ? bar.effortStart
      : bar.effortEnd;
}

/** Combine adjacent bars in dense profiles, preserving duration, peak effort and the ridden boundary. */
function profileBars(segments: readonly Segment[], pastSec: number): readonly ProfileBar[] {
  if (segments.length <= MAX_PROFILE_BARS) return segments;
  // Reserve one bar for a group that crosses the ridden boundary.
  const groupSize = Math.ceil(segments.length / (MAX_PROFILE_BARS - 1));
  const bars: ProfileBar[] = [];
  let bar: ProfileBar | undefined;
  let past = false;
  segments.forEach((s, i) => {
    const isPast = s.startSec + s.durationSec <= pastSec;
    const effort = peakEffort(s);
    if (!bar || i % groupSize === 0 || past !== isPast) {
      bar = {
        index: s.index,
        startSec: s.startSec,
        durationSec: s.durationSec,
        effortStart: effort,
        effortEnd: effort,
      };
      bars.push(bar);
      past = isPast;
    } else {
      bar.durationSec += s.durationSec;
      if (effort > bar.effortStart) bar.effortStart = bar.effortEnd = effort;
    }
  });
  return bars;
}

/** Contour profile of a workout, colored by peak effort. */
export function ProfileChart({
  segments,
  height,
  pastSec = 0,
  thick = false,
  solid = false,
}: ProfileChartProps) {
  const edgeSize = thick ? '3px' : '2px';
  return (
    <div
      data-testid="profile-chart"
      aria-hidden="true"
      className={solid ? `${styles.chart} ${styles.solid}` : styles.chart}
      style={{ height: typeof height === 'number' ? `${height}px` : height }}
    >
      {profileBars(segments, pastSec).map((s) => {
        const topLevel = peakEffort(s);
        const poly =
          s.steps && s.steps.length > 1
            ? stairPolygons(s.steps, s.durationSec, topLevel, edgeSize)
            : slopePolygons(s.effortStart, s.effortEnd, edgeSize);
        const past = s.startSec + s.durationSec <= pastSec;
        const style: CSSProperties & Record<'--c', string> = {
          '--c': effortRow(topLevel).color,
          flexGrow: s.durationSec,
          height: `${(topLevel / MAX_EFFORT) * 100}%`,
        };
        return (
          <div
            key={s.index}
            data-bar
            data-past={past}
            className={`${styles.bar} ${past ? styles.past : ''}`}
            style={style}
          >
            <b className={styles.fill} style={{ clipPath: poly.fill }} />
            <b className={styles.edge} style={{ clipPath: poly.edge }} />
          </div>
        );
      })}
    </div>
  );
}
