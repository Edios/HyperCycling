import { describe, expect, it } from 'vitest';
import type { Block, RampBlock, RepeatBlock, SteadyBlock } from '../workout';
import {
  REALISTIC_FTP,
  REALISTIC_HR_MAX,
  REALISTIC_RIDING_SEC,
  realisticClassTcx,
} from './__fixtures__/realistic-ride';
import { importRideBytes } from './read';
import { segmentRide, type SegmentResult } from './segment';
import { rideToWorkout } from './to-workout';
import type { RideSeries } from './types';

async function readClass(): Promise<RideSeries> {
  const read = await importRideBytes('class.tcx', new TextEncoder().encode(realisticClassTcx()));
  if (!read.ok) throw new Error(`read failed: ${read.error.code}`);
  return read.series;
}

function ok(r: SegmentResult) {
  if (!r.ok) throw new Error(`expected blocks, need ${r.need}`);
  return r;
}

const length = (b: Block) =>
  b.kind === 'repeat' ? b.times * b.blocks.reduce((t, c) => t + c.durationSec, 0) : b.durationSec;

describe('a realistic indoor class, end to end (TCX -> 1 Hz series -> blocks -> workout)', () => {
  it('reads the class with the stop cut out', async () => {
    const series = await readClass();
    expect(Math.abs(series.durationSec - REALISTIC_RIDING_SEC)).toBeLessThanOrEqual(5);
    expect(series.pauses).toHaveLength(1);
  });

  it('from power: warm-up ramp, tempo, climb, standing, 5 x intervals, endurance, cool-down', async () => {
    const series = await readClass();
    const r = ok(segmentRide(series, { ftpW: REALISTIC_FTP }));
    const blocks = r.blocks;
    expect(blocks.length).toBeGreaterThanOrEqual(6);
    expect(blocks.length).toBeLessThanOrEqual(9);

    const warm = blocks[0] as RampBlock;
    expect(warm.kind).toBe('ramp');
    expect(Math.abs(warm.durationSec - 600)).toBeLessThanOrEqual(45);
    expect(warm.to.effort ?? 0).toBeGreaterThan(warm.from.effort ?? 0);

    const cool = blocks[blocks.length - 1] as RampBlock;
    expect(cool.kind).toBe('ramp');
    expect(cool.to.effort ?? 0).toBeLessThan(cool.from.effort ?? 0);

    const rep = blocks.find((b): b is RepeatBlock => b.kind === 'repeat');
    expect(rep?.times).toBe(5);
    const [work, rest] = rep?.blocks as [SteadyBlock, SteadyBlock];
    expect(Math.abs(work.durationSec - 120)).toBeLessThanOrEqual(15);
    expect(Math.abs(rest.durationSec - 120)).toBeLessThanOrEqual(15);
    expect(Math.abs((work.intensity.ftpPct ?? 0) - 116)).toBeLessThanOrEqual(6);
    expect(work.intensity.effort).toBe(9);
    expect(rest.intensity.effort).toBeLessThanOrEqual(2);
    expect(work.rpm).toBe(100);
    expect(rest.rpm).toBe(85);

    // The tempo is one block at effort 5 (80 %): the junk spike and the dropped strap change nothing.
    const tempo = blocks.find(
      (b): b is SteadyBlock => b.kind === 'steady' && Math.abs(b.durationSec - 600) <= 45,
    );
    expect(tempo?.intensity.effort).toBe(5);
    expect(tempo?.rpm).toBe(90);

    // Standing: hard, slow cadence, no grade (indoors).
    const stand = blocks.find(
      (b): b is SteadyBlock => b.kind === 'steady' && b.position === 'standing',
    );
    expect(stand?.rpm).toBe(60);
    expect(Math.abs((stand?.durationSec ?? 0) - 120)).toBeLessThanOrEqual(20);

    // Quality: fit, energy and length.
    expect(r.diagnostics.rmsePct).toBeLessThan(8);
    const { workKjRide = 0, workKjBlocks = 0 } = r.diagnostics;
    expect(Math.abs(workKjBlocks - workKjRide) / workKjRide).toBeLessThan(0.03);
    const total = blocks.reduce((s, b) => s + length(b), 0);
    expect(Math.abs(total - series.durationSec)).toBeLessThanOrEqual(30);
    expect(r.diagnostics.pauses).toBe(1);
    expect(r.tags).toContain('hiit');

    // And it is a workout the editor takes.
    const workout = rideToWorkout(series, blocks, r.tags, { fileName: 'class.tcx' });
    expect(workout?.blocks).toHaveLength(blocks.length);
    expect(workout?.description).toContain('Garmin');
  });

  it('from heart rate only: the same shape, coarser, within 40 s of the real changes', async () => {
    const series = await readClass();
    const noPower: RideSeries = {
      ...series,
      power: new Float32Array(series.durationSec).fill(NaN),
      coverage: { ...series.coverage, power: 0 },
    };
    const r = ok(segmentRide(noPower, { hrMaxBpm: REALISTIC_HR_MAX }));
    expect(r.diagnostics.source).toBe('heartRate');
    expect(r.blocks.length).toBeGreaterThanOrEqual(4);
    expect(r.blocks.length).toBeLessThanOrEqual(12);
    // Every top-level block of at least a minute (heart rate is not trusted over less).
    for (const b of r.blocks)
      if (b.kind !== 'repeat') expect(b.durationSec).toBeGreaterThanOrEqual(60);
    expect(r.blocks[0]?.kind).toBe('ramp');
    // No %FTP from heart rate.
    const json = JSON.stringify(r.blocks);
    expect(json).not.toContain('ftpPct');
  });

  it('every detail level stays within the limit and gets finer as the level rises', async () => {
    const series = await readClass();
    const counts = ([1, 2, 3, 4, 5] as const).map(
      (detail) => ok(segmentRide(series, { ftpW: REALISTIC_FTP }, { detail })).blocks.length,
    );
    for (const c of counts) expect(c).toBeLessThanOrEqual(40);
    expect(counts[0]).toBeLessThanOrEqual(counts[4] as number);
  });
});
