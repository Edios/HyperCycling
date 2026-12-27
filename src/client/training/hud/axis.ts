import { DEFAULT_EFFORT_TABLE, type EffortTable } from '../../../domain/effort';

/**
 * The block axis (redesign R9). 'fixed' shows the whole ride (the PC default); 'follow' moves with
 * the ride, one minute back and three ahead, so short blocks stay readable on a phone.
 */
export type AxisMode = 'fixed' | 'follow';

export const AXIS_FOLLOW_SPAN_SEC = 240;
export const AXIS_FOLLOW_BACK_SEC = 60;

/** How much of the ride a following axis shows. */
export interface AxisSpan {
  /** Seconds behind the rider. */
  back: number;
  /** All of it, in seconds. */
  span: number;
}

const FOLLOW: AxisSpan = { back: AXIS_FOLLOW_BACK_SEC, span: AXIS_FOLLOW_SPAN_SEC };

/** The short axis inside Pasek na dole: hardly anything behind, the next three minutes ahead. */
export const AXIS_SHORT: AxisSpan = { back: 8, span: 188 };

/** A phone's screen, either way round (also a narrow window). */
export const AXIS_PHONE_QUERY = '(max-width: 760px), (max-height: 500px)';

/** The default for a screen: a phone (portrait or landscape) follows, a PC shows the whole ride. */
export function defaultAxisMode(phone: boolean): AxisMode {
  return phone ? 'follow' : 'fixed';
}

/** The visible part of the ride, in seconds: [x0, x0 + span]. Never outside the ride. */
export function axisWindow(
  mode: AxisMode,
  elapsedSec: number,
  totalSec: number,
  follow: AxisSpan = FOLLOW,
): { x0: number; span: number } {
  const total = Number.isFinite(totalSec) && totalSec > 0 ? totalSec : 0;
  if (mode === 'fixed' || total <= follow.span) return { x0: 0, span: total };
  const t = Number.isFinite(elapsedSec) ? elapsedSec : 0;
  const x0 = Math.min(Math.max(t - follow.back, 0), total - follow.span);
  return { x0, span: follow.span };
}

/** The ghost line's top: a little above level 10, so a sprint shows over the tallest bar. */
const MAX_GHOST_LEVEL = 10.5;

/**
 * Live watts on the ring's 0-10 scale, with the steps between the table's rows filled in, so the
 * ghost line moves smoothly instead of jumping from level to level. Null without a reading.
 */
export function fractionalLevel(
  watts: number | null,
  ftp: number,
  table: EffortTable = DEFAULT_EFFORT_TABLE,
): number | null {
  if (watts === null || !Number.isFinite(watts) || !(watts > 0) || !(ftp > 0)) return null;
  const pct = (watts / ftp) * 100;
  const first = table[0];
  const last = table[table.length - 1];
  if (!first || !last) return null;
  if (pct <= first.ftpPct) return Math.max(0, (pct / first.ftpPct) * first.level);
  if (pct >= last.ftpPct) {
    const prev = table[table.length - 2] ?? first;
    const per = (last.level - prev.level) / Math.max(1, last.ftpPct - prev.ftpPct);
    return Math.min(MAX_GHOST_LEVEL, last.level + (pct - last.ftpPct) * per);
  }
  for (let i = 1; i < table.length; i += 1) {
    const a = table[i - 1]!;
    const b = table[i]!;
    if (pct <= b.ftpPct) {
      const k = (pct - a.ftpPct) / (b.ftpPct - a.ftpPct);
      return a.level + k * (b.level - a.level);
    }
  }
  return last.level;
}

/** One point of the ghost line: workout position (s) and level, null = a gap (no reading). */
export interface GhostPoint {
  t: number;
  level: number | null;
}

/** Seconds between points: enough detail for a 1-4 minute block, little work per frame. */
export const GHOST_STEP_SEC = 2;
/** A jump ahead longer than this (the next block key) starts a new piece of line. */
const GHOST_JUMP_SEC = 10;

/**
 * The line so far with the reading at workout position `t`. Returns the same array when nothing
 * is added, so a caller can keep it in state without re-rendering every frame. Going back (the
 * previous block key) drops what lay ahead; a jump ahead leaves a gap.
 */
export function appendGhost(
  points: readonly GhostPoint[],
  t: number,
  level: number | null,
  stepSec = GHOST_STEP_SEC,
): readonly GhostPoint[] {
  if (!Number.isFinite(t)) return points;
  const last = points[points.length - 1];
  if (!last) return [{ t, level }];
  if (t < last.t - 0.5) {
    const kept = points.filter((p) => p.t < t);
    return [...kept, { t, level }];
  }
  if (t - last.t < stepSec) return points;
  if (t - last.t > GHOST_JUMP_SEC) return [...points, { t: t - 1, level: null }, { t, level }];
  return [...points, { t, level }];
}

/**
 * SVG polyline pieces for the line (y: 0 at the top, 100 at the bottom of the axis), split at
 * the gaps. Bars are drawn to level / 10 of the height, so the line uses the same scale.
 */
export function ghostPolylines(points: readonly GhostPoint[], maxLevel = 10): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  for (const p of points) {
    if (p.level === null) {
      if (cur.length > 1) out.push(cur.join(' '));
      cur = [];
      continue;
    }
    const y = 100 - (Math.min(p.level, MAX_GHOST_LEVEL) / maxLevel) * 100;
    cur.push(`${p.t.toFixed(1)},${y.toFixed(1)}`);
  }
  if (cur.length > 1) out.push(cur.join(' '));
  return out;
}
