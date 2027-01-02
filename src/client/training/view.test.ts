import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFORT_TABLE } from '../../domain/effort';
import type { EngineState } from '../../domain/session-engine';
import type { Segment } from '../../domain/segments';
import { buildTrainingView } from './view';

function seg(i: number, startSec: number, durationSec: number, p?: 'seated' | 'standing'): Segment {
  return {
    index: i,
    kind: 'steady',
    startSec,
    durationSec,
    ftpPctStart: 70,
    ftpPctEnd: 70,
    effortStart: 4,
    effortEnd: 4,
    blockId: `b${i}`,
    rep: 1,
    reps: 1,
    ...(p ? { position: p } : {}),
  };
}

const state = (segmentIndex: number, remaining: number, durationSec: number): EngineState => ({
  status: 'running',
  segmentIndex,
  workoutElapsedSec: 0,
  segmentElapsedSec: durationSec - remaining,
  segmentRemainingSec: remaining,
});

describe('upcoming position change (R6)', () => {
  const segments = [seg(0, 0, 60), seg(1, 60, 30, 'standing'), seg(2, 90, 60, 'standing')];
  const view = (i: number, remaining: number) =>
    buildTrainingView(
      segments,
      state(i, remaining, segments[i]?.durationSec ?? 0),
      DEFAULT_EFFORT_TABLE,
    );

  it('announces standing a few seconds before a seated block ends', () => {
    expect(view(0, 5)?.upcomingPosition).toBe('standing');
  });
  it('counts the seconds to the change (R4b: stand in X s)', () => {
    expect(view(0, 5)?.upcomingInSec).toBe(5);
    expect(view(0, 30)?.upcomingInSec).toBeUndefined();
  });
  it('is silent while the change is still far away', () => {
    expect(view(0, 30)?.upcomingPosition).toBeUndefined();
  });
  it('is silent when the next block keeps the same position or there is none', () => {
    expect(view(1, 4)?.upcomingPosition).toBeUndefined();
    expect(view(2, 4)?.upcomingPosition).toBeUndefined();
  });
  it('announces going back to seated', () => {
    const s = [seg(0, 0, 30, 'standing'), seg(1, 30, 30)];
    const v = buildTrainingView(s, state(0, 3, 30), DEFAULT_EFFORT_TABLE);
    expect(v?.upcomingPosition).toBe('seated');
  });
});

describe('hands', () => {
  const segments: Segment[] = [
    { ...seg(0, 0, 60), hands: 1 },
    { ...seg(1, 60, 60), hands: 3 },
    { ...seg(2, 120, 60), hands: 3 },
  ];
  const hands = (i: number, remaining: number, on = true) =>
    buildTrainingView(segments, state(i, remaining, 60), DEFAULT_EFFORT_TABLE, on)?.hands;

  it('are there only when the ride shows them', () => {
    expect(hands(0, 30, false)).toBeUndefined();
    expect(hands(0, 30)).toEqual({ now: 1, changed: false });
  });
  it('are called before a change and a moment after it', () => {
    expect(hands(0, 5)).toEqual({ now: 1, changed: false, upcoming: 3 });
    expect(hands(1, 58)).toEqual({ now: 3, changed: true });
    expect(hands(1, 50)).toEqual({ now: 3, changed: false });
  });
  it('a five-second block shows its own hands before the next ones', () => {
    const short = [
      { ...seg(0, 0, 5), hands: 3 as const },
      { ...seg(1, 5, 60), hands: 2 as const },
    ];
    const at = (left: number) =>
      buildTrainingView(short, state(0, left, 5), DEFAULT_EFFORT_TABLE, true)?.hands?.upcoming;
    expect(at(4)).toBeUndefined();
    expect(at(2)).toBe(2);
  });
  it('are not called when the next block keeps them', () => {
    expect(hands(1, 5)).toEqual({ now: 3, changed: false });
    expect(hands(2, 58)).toEqual({ now: 3, changed: false });
  });
});
