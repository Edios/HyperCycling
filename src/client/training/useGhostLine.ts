import { useState } from 'react';
import type { EffortTable } from '../../domain/effort';
import { appendGhost, fractionalLevel, type GhostPoint } from './hud/axis';

export interface GhostInput {
  /** Riding with a trainer that reports power. */
  active: boolean;
  /** Workout position (s): the line follows the axis, not the wall clock. */
  elapsedSec: number;
  /** Live power (3 s average), null without a reading. */
  watts: number | null;
  /** The rider on the trainer; undefined without an FTP. */
  ftp: number | undefined;
  table: EffortTable;
}

/**
 * The ghost line of actual power over the block axis (R9, as in Rouvy): one point every two
 * seconds of riding, on the bars' 0-10 scale. The ride's own recording (FIT) is separate; this
 * is only what the axis draws, kept for the ride on screen.
 */
export function useGhostLine({
  active,
  elapsedSec,
  watts,
  ftp,
  table,
}: GhostInput): readonly GhostPoint[] {
  const [line, setLine] = useState<{ tick: number; points: readonly GhostPoint[] }>({
    tick: -1,
    points: [],
  });
  // Looked at about twice a second, not every frame; adjusting state while rendering (when the
  // half-second changes) is React's pattern for state derived from changing props.
  const tick = Math.floor((Number.isFinite(elapsedSec) ? elapsedSec : 0) * 2);
  if (active && ftp !== undefined && tick !== line.tick) {
    const points = appendGhost(line.points, elapsedSec, fractionalLevel(watts, ftp, table));
    setLine({ tick, points });
  }
  return line.points;
}
