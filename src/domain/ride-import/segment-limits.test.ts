import { describe, expect, it } from 'vitest';
import type { Block } from '../workout';
import { prng, ride, type Piece } from './__fixtures__/synthetic';
import { segmentRide, type SegmentResult } from './segment';

// Regressions from the review of #189: the block cap with cadence splits, repeats of more than
// 50 pairs, and the run time on long rides.

const FTP = { ftpW: 250 };
/** Long synthetic rides: the run time is checked inside the tests, this only stops a hang. */
const LONG = { timeout: 30_000 };

function ok(r: SegmentResult) {
  if (!r.ok) throw new Error(`expected blocks, need ${r.need}`);
  return r;
}

const total = (blocks: Block[]) =>
  blocks.reduce(
    (s, b) =>
      s +
      (b.kind === 'repeat'
        ? b.times * b.blocks.reduce((t, c) => t + c.durationSec, 0)
        : b.durationSec),
    0,
  );

/** A seeded, varied ride: pieces of 1-10 min at 50-120 % FTP and 70-100 rpm. */
function varied(sec: number, seed = 7): Piece[] {
  const rnd = prng(seed);
  const out: Piece[] = [];
  let left = sec;
  while (left > 0) {
    const len = Math.min(left, 60 + Math.floor(rnd() * 540));
    out.push({ sec: len, from: 50 + Math.round(rnd() * 70), cadence: 70 + Math.round(rnd() * 30) });
    left -= len;
  }
  return out;
}

describe('segmentRide limits', () => {
  it('keeps to the 40 block cap when only the cadence changes', LONG, () => {
    const pieces: Piece[] = Array.from({ length: 60 }, (_, i) => ({
      sec: 120,
      from: 70,
      cadence: i % 2 === 0 ? 70 : 100,
    }));
    const r = ok(segmentRide(ride(pieces), FTP));
    expect(r.blocks.length).toBeLessThanOrEqual(40);
    const tight = ok(segmentRide(ride(pieces), FTP, { maxBlocks: 10 }));
    expect(tight.blocks.length).toBeLessThanOrEqual(10);
  });

  it('keeps to the cap on a 12 hour ride at every detail level', LONG, () => {
    const series = ride(varied(12 * 3600));
    for (const detail of [1, 3, 5] as const) {
      const r = ok(segmentRide(series, FTP, { detail }));
      expect(r.blocks.length).toBeLessThanOrEqual(40);
    }
  });

  it('a repeat of more than 50 pairs keeps every pair (no ride time lost)', () => {
    const pieces: Piece[] = [
      { sec: 600, from: 45, to: 75 },
      ...Array.from({ length: 60 }, (): Piece[] => [
        { sec: 30, from: 150 },
        { sec: 30, from: 50 },
      ]).flat(),
      { sec: 300, from: 70, to: 45 },
    ];
    const r = ok(segmentRide(ride(pieces, { noise: 0.02 }), FTP, { detail: 5 }));
    for (const b of r.blocks) if (b.kind === 'repeat') expect(b.times).toBeLessThanOrEqual(50);
    expect(Math.abs(total(r.blocks) - 4500)).toBeLessThanOrEqual(30);
  });

  it('keeps short intervals inside a ride over 1 hour (detail 5 folds them into a repeat)', () => {
    const pieces: Piece[] = [
      { sec: 600, from: 45, to: 75 },
      { sec: 6000, from: 70 },
      ...Array.from({ length: 20 }, (): Piece[] => [
        { sec: 30, from: 150 },
        { sec: 30, from: 50 },
      ]).flat(),
      { sec: 6000, from: 70 },
      { sec: 600, from: 70, to: 45 },
    ];
    const r = ok(segmentRide(ride(pieces, { noise: 0.04 }), FTP, { detail: 5 }));
    const rep = r.blocks.find((b) => b.kind === 'repeat');
    expect(rep).toMatchObject({ kind: 'repeat' });
    expect(rep?.kind === 'repeat' ? rep.times : 0).toBeGreaterThanOrEqual(18);
    const [work] = rep?.kind === 'repeat' ? rep.blocks : [];
    expect(Math.abs((work?.durationSec ?? 0) - 30)).toBeLessThanOrEqual(5);
    // The warm-up keeps its boundary within 15 s (spec §6.2).
    expect(r.blocks[0]?.kind).toBe('ramp');
    expect(
      Math.abs((r.blocks[0]?.kind === 'ramp' ? r.blocks[0].durationSec : 0) - 600),
    ).toBeLessThanOrEqual(15);
    expect(r.diagnostics.rmsePct).toBeLessThan(8);
    expect(total(r.blocks)).toBe(14_400); // 600 + 6000 + 20 x 60 + 6000 + 600
  });

  it('is fast enough for the slider: 4 h and 12 h rides with cadence', LONG, () => {
    const four = ride(varied(4 * 3600, 3));
    const twelve = ride(varied(12 * 3600, 5));
    // Generous bounds for a busy CI runner; the spec's goal is < 100 ms for 4 h on a phone.
    let t = performance.now();
    ok(segmentRide(four, FTP, { detail: 3 }));
    expect(performance.now() - t).toBeLessThan(1500);
    for (const detail of [3, 5] as const) {
      t = performance.now();
      ok(segmentRide(twelve, FTP, { detail }));
      expect(performance.now() - t).toBeLessThan(4000);
    }
  });

  it('a ride of a few seconds still gives one block', () => {
    for (const sec of [1, 7, 45]) {
      const r = ok(segmentRide(ride([{ sec, from: 70 }]), FTP));
      expect(total(r.blocks)).toBe(sec);
    }
  });
});
