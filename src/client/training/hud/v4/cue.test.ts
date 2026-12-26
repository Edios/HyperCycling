import { describe, expect, it } from 'vitest';
import type { CoachCue } from '../../../../domain/coach';
import { cueNow, cueSeconds, type GivenCue } from './cue';

const given = (cue: CoachCue, over: Partial<GivenCue> = {}): GivenCue => ({
  cue,
  atSec: 100,
  block: 2,
  blockSec: 120,
  ...over,
});

describe('how long a cue stays (H09)', () => {
  it('eight seconds, in a short block at most a third of it', () => {
    expect(cueSeconds(given({ kind: 'standUp' }))).toBe(8);
    expect(cueSeconds(given({ kind: 'attack' }, { blockSec: 24 }))).toBe(8);
    expect(cueSeconds(given({ kind: 'attack' }, { blockSec: 15 }))).toBe(5);
  });

  it('an announcement is gone by the time of its change', () => {
    expect(cueSeconds(given({ kind: 'pre', change: 'standUp', inSec: 10 }))).toBe(8);
    expect(cueSeconds(given({ kind: 'addResistance', effort: 6, inSec: 5 }))).toBe(5);
  });

  it('"hold it" is only a short word', () => {
    expect(cueSeconds(given({ kind: 'closing', after: 'effort' }))).toBe(2.5);
  });
});

describe('what the cue says now', () => {
  const standUp = given({ kind: 'standUp' });

  it('is there from its moment until its time is over', () => {
    expect(cueNow(null, 100, 2)).toBeNull();
    expect(cueNow(standUp, 100, 2)).toEqual({ kind: 'standUp' });
    expect(cueNow(standUp, 107.9, 2)).toEqual({ kind: 'standUp' });
    expect(cueNow(standUp, 108, 2)).toBeNull();
  });

  it('counts the announcement down', () => {
    const pre = given({ kind: 'pre', change: 'standUp', inSec: 10 });
    expect(cueNow(pre, 100, 2)).toMatchObject({ inSec: 10 });
    expect(cueNow(pre, 103.2, 2)).toMatchObject({ inSec: 7 });
    expect(cueNow(pre, 107.9, 2)).toMatchObject({ inSec: 3 });
  });

  it('a skip back, or past the change it announced, drops it', () => {
    expect(cueNow(standUp, 60, 1)).toBeNull();
    expect(cueNow(given({ kind: 'pre', change: 'sitDown', inSec: 10 }), 104, 3)).toBeNull();
  });
});
