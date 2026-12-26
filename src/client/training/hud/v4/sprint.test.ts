import { describe, expect, it } from 'vitest';
import type { Segment } from '../../../../domain/segments';
import { isShortAttack, sprintCharge } from './sprint';

const block = (over: Partial<Segment> = {}): Segment => ({
  index: 0,
  startSec: 0,
  kind: 'steady',
  durationSec: 20,
  ftpPctStart: 150,
  ftpPctEnd: 150,
  effortStart: 10,
  effortEnd: 10,
  blockId: 'b',
  rep: 1,
  reps: 1,
  ...over,
});
const easy = block({ durationSec: 60, effortStart: 4, effortEnd: 4 });

describe('which blocks glow (H11)', () => {
  it('a short block at full effort, or one written as a sprint', () => {
    expect(isShortAttack(block())).toBe(true);
    expect(isShortAttack(block({ label: '@sprint', effortStart: 6, effortEnd: 6 }))).toBe(true);
  });

  it('not a climb, a test step, a long effort or the openers of a warm-up', () => {
    expect(isShortAttack(block({ label: '@climb' }))).toBe(false);
    expect(isShortAttack(block({ label: '@test', durationSec: 60 }))).toBe(false);
    expect(isShortAttack(block({ durationSec: 61 }))).toBe(false);
    expect(isShortAttack(block({ effortStart: 9, effortEnd: 9 }))).toBe(false);
  });
});

describe('the charge of the tile', () => {
  const view = (segment: Segment, next: Segment | undefined, remainingSec: number) => ({
    segment,
    ...(next ? { next } : {}),
    color: '#now',
    nextColor: '#next',
    remainingSec,
    durationSec: segment.durationSec,
  });

  it('fills over the last ten seconds in the colour of the sprint', () => {
    expect(sprintCharge(view(easy, block(), 11))).toBeNull();
    expect(sprintCharge(view(easy, block(), 4))).toEqual({
      state: 'soon',
      fill: 0.6,
      color: '#next',
    });
  });

  it('starts full and empties with the sprint', () => {
    expect(sprintCharge(view(block(), easy, 20))).toEqual({ state: 'on', fill: 1, color: '#now' });
    expect(sprintCharge(view(block(), easy, 5))?.fill).toBe(0.25);
  });

  it('fills over the whole of a rest shorter than that', () => {
    const rest = block({ durationSec: 5, effortStart: 2, effortEnd: 2 });
    expect(sprintCharge(view(rest, block(), 2.5))?.fill).toBe(0.5);
  });

  it('is off without a sprint', () => {
    expect(sprintCharge(view(easy, easy, 3))).toBeNull();
    expect(sprintCharge(view(easy, undefined, 3))).toBeNull();
  });
});
