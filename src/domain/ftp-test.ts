import { playerSchema } from './player';
import type { RideSamples } from './ride';

export type FtpTestKind = 'ramp' | 'twenty' | 'twoByEight';

interface FtpTestSpec {
  /** How many measured power values the test yields. */
  inputs: number;
  /** Share of the measured power that counts as FTP. */
  factor: number;
}

export const FTP_TESTS: Readonly<Record<FtpTestKind, FtpTestSpec>> = {
  /** 75 % of the best 1-minute power. */
  ramp: { inputs: 1, factor: 0.75 },
  /** 95 % of the 20-minute average power. */
  twenty: { inputs: 1, factor: 0.95 },
  /** 90 % of the average of the two 8-minute efforts. */
  twoByEight: { inputs: 2, factor: 0.9 },
};

/** Built-in workout id of each FTP test. */
export const FTP_TEST_WORKOUT_IDS: Readonly<Record<string, FtpTestKind>> = Object.freeze({
  'ramp-test': 'ramp',
  'ftp-test-20': 'twenty',
  'ftp-test-2x8': 'twoByEight',
});

/** Which FTP test a workout is, or undefined for any other workout. */
export function ftpTestKindOf(workoutId: string): FtpTestKind | undefined {
  return Object.hasOwn(FTP_TEST_WORKOUT_IDS, workoutId)
    ? FTP_TEST_WORKOUT_IDS[workoutId]
    : undefined;
}

/**
 * The blocks whose average power is the result, in the order of the test's inputs. They are ridden
 * on free resistance: ERG would hold a share of the old FTP and the test would only measure that.
 * The ramp test has none: its rising targets are the test.
 */
const FREE_TEST_BLOCKS: Readonly<Record<FtpTestKind, readonly string[]>> = {
  ramp: [],
  twenty: ['ft2x-main'],
  twoByEight: ['ft2x-e1', 'ft2x-e2'],
};

/** Whether this block of this workout is the measured part of an FTP test, ridden without ERG. */
export function isFreeTestBlock(workoutId: string, blockId: string): boolean {
  const kind = ftpTestKindOf(workoutId);
  return kind !== undefined && FREE_TEST_BLOCKS[kind].includes(blockId);
}

/** At least this share of a test block needs a power reading to propose its average. */
export const TEST_COVERAGE_MIN = 0.95;
/** More seconds than this share of the block: it was ridden again, so no single average fits. */
const TEST_COVERAGE_MAX = 1.02;

/**
 * Average watts of each measured block, from the ride's one-second samples. Undefined for the ramp
 * test, and when any block was cut short, ridden twice, or has too many seconds without a reading.
 */
export function testAveragesFromRide(
  kind: FtpTestKind,
  segments: readonly { index: number; blockId: string; durationSec: number }[],
  samples: Pick<RideSamples, 'power' | 'segmentIndex'>,
): number[] | undefined {
  const blocks = FREE_TEST_BLOCKS[kind];
  if (blocks.length === 0) return undefined;
  const averages: number[] = [];
  for (const blockId of blocks) {
    const segment = segments.find((s) => s.blockId === blockId);
    if (!segment) return undefined;
    const inBlock = samples.power.filter((_, i) => samples.segmentIndex[i] === segment.index);
    const read = inBlock.filter((w) => w !== null);
    if (inBlock.length > segment.durationSec * TEST_COVERAGE_MAX) return undefined;
    if (read.length < segment.durationSec * TEST_COVERAGE_MIN) return undefined;
    const average = Math.round(read.reduce((a, b) => a + b, 0) / read.length);
    if (average <= 0) return undefined;
    averages.push(average);
  }
  return averages;
}

export const FTP_TEST_KINDS: readonly FtpTestKind[] = ['twenty', 'ramp', 'twoByEight'];

/**
 * The shared formula: FTP in whole watts, not range checked. Undefined when the number of values
 * is wrong or a value is not a positive finite number.
 */
export function ftpEstimate(kind: FtpTestKind, watts: readonly number[]): number | undefined {
  const spec = FTP_TESTS[kind];
  if (watts.length !== spec.inputs) return undefined;
  if (!watts.every((w) => Number.isFinite(w) && w > 0)) return undefined;
  const mean = watts.reduce((a, b) => a + b, 0) / watts.length;
  return Math.round(mean * spec.factor);
}

/** The estimate, or undefined when it is missing or outside the player FTP range (50..600). */
export function ftpFromTest(kind: FtpTestKind, watts: readonly number[]): number | undefined {
  const ftp = ftpEstimate(kind, watts);
  return ftp !== undefined && isValidFtp(ftp) ? ftp : undefined;
}

/** Same rule as the player schema: a whole number from 50 to 600. */
export function isValidFtp(ftp: number): boolean {
  return playerSchema.safeParse({ id: 'x', name: 'x', ftp }).success;
}
