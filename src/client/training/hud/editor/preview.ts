import type { Player } from '../../../../domain/player';
import type { Segment } from '../../../../domain/segments';
import type { LiveMeasures } from '../../live-measures';
import type { TrainingView } from '../../view';

/**
 * Sample ride data for the layout editor's preview: every block has something to show (two
 * riders, cadence and heart rate), so the rider sees each block at its real size.
 */
function seg(p: Partial<Segment> & { index: number; startSec: number }): Segment {
  return {
    kind: 'steady',
    durationSec: 180,
    ftpPctStart: 88,
    ftpPctEnd: 88,
    effortStart: 6,
    effortEnd: 6,
    blockId: `b${p.index}`,
    rep: 1,
    reps: 1,
    ...p,
  };
}

export const PREVIEW_SEGMENTS: readonly Segment[] = [
  seg({
    index: 0,
    startSec: 0,
    durationSec: 300,
    ftpPctStart: 55,
    ftpPctEnd: 55,
    effortStart: 3,
    effortEnd: 3,
    rpm: 90,
  }),
  seg({ index: 1, startSec: 300, rpm: 95 }),
  seg({
    index: 2,
    startSec: 480,
    durationSec: 60,
    ftpPctStart: 110,
    ftpPctEnd: 110,
    effortStart: 8,
    effortEnd: 8,
    rpm: 70,
    position: 'standing',
  }),
  seg({
    index: 3,
    startSec: 540,
    durationSec: 240,
    ftpPctStart: 50,
    ftpPctEnd: 50,
    effortStart: 2,
    effortEnd: 2,
    rpm: 85,
  }),
];

export const PREVIEW_VIEW: TrainingView = {
  segment: PREVIEW_SEGMENTS[1]!,
  next: PREVIEW_SEGMENTS[2]!,
  nextColor: '#ff8c2a',
  index: 1,
  total: PREVIEW_SEGMENTS.length,
  effort: 6,
  ftpPct: 88,
  labelKey: 'tempo',
  color: '#ffd23f',
  remainingSec: 95,
  durationSec: 180,
  elapsedSec: 385,
  position: 'seated',
  stepIndex: 0,
  stepCount: 1,
  nextStepInSec: null,
  resistanceCommand: null,
  pulse: false,
};

export const PREVIEW_PLAYERS: readonly Player[] = [
  { id: 'me', name: 'Ania', ftp: 220, isMe: true },
  { id: 'p2', name: 'Tomek', ftp: 280 },
];

export const PREVIEW_LIVE: LiveMeasures = {
  signal: 'live',
  cadence: { rpm: 93, target: 95, judgement: 'ok', band: { low: 90, high: 100 } },
  hr: { bpm: 152, zone: 3, noContact: false },
};
