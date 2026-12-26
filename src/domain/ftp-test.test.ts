import { describe, expect, it } from 'vitest';
import {
  FTP_TEST_WORKOUT_IDS,
  ftpEstimate,
  ftpFromTest,
  ftpTestKindOf,
  isFreeTestBlock,
  testAveragesFromRide,
  isValidFtp,
} from './ftp-test';

describe('ftpFromTest', () => {
  it('ramp is 75 % of the best minute', () => expect(ftpFromTest('ramp', [320])).toBe(240));
  it('20-minute is 95 % of the average', () => expect(ftpFromTest('twenty', [250])).toBe(238));
  it('2x8 is 90 % of the mean of both efforts', () =>
    expect(ftpFromTest('twoByEight', [270, 260])).toBe(239));
  it('rejects a wrong number of values, zero, negatives and NaN', () => {
    expect(ftpFromTest('twoByEight', [270])).toBeUndefined();
    expect(ftpFromTest('ramp', [])).toBeUndefined();
    expect(ftpFromTest('ramp', [0])).toBeUndefined();
    expect(ftpFromTest('ramp', [-5])).toBeUndefined();
    expect(ftpFromTest('ramp', [Number.NaN])).toBeUndefined();
  });
  it('rejects results outside 50..600', () => {
    expect(ftpFromTest('ramp', [40])).toBeUndefined();
    expect(ftpFromTest('twenty', [900])).toBeUndefined();
  });
});

describe('isValidFtp', () => {
  it('accepts whole numbers 50..600 only', () => {
    expect(isValidFtp(50)).toBe(true);
    expect(isValidFtp(600)).toBe(true);
    expect(isValidFtp(49)).toBe(false);
    expect(isValidFtp(601)).toBe(false);
    expect(isValidFtp(200.5)).toBe(false);
  });
});

describe('ftpEstimate', () => {
  it('applies the shared formula without the 50..600 range check', () => {
    expect(ftpEstimate('ramp', [1000])).toBe(750);
    expect(ftpEstimate('twenty', [250])).toBe(238);
    expect(ftpEstimate('twoByEight', [270, 260])).toBe(239);
  });
  it('is undefined for a wrong count or non-positive values', () => {
    expect(ftpEstimate('twoByEight', [270])).toBeUndefined();
    expect(ftpEstimate('ramp', [0])).toBeUndefined();
  });
});

describe('ftpTestKindOf', () => {
  it('maps the three FTP test workouts to their kind', () => {
    expect(ftpTestKindOf('ramp-test')).toBe('ramp');
    expect(ftpTestKindOf('ftp-test-20')).toBe('twenty');
    expect(ftpTestKindOf('ftp-test-2x8')).toBe('twoByEight');
    expect(Object.keys(FTP_TEST_WORKOUT_IDS)).toHaveLength(3);
  });
  it('is undefined for any other workout', () => {
    expect(ftpTestKindOf('sweet-spot-2x10')).toBeUndefined();
    expect(ftpTestKindOf('toString')).toBeUndefined();
  });
});

describe('measured test blocks', () => {
  const twenty = [
    { index: 0, blockId: 'ft2x-rest', durationSec: 60 },
    { index: 1, blockId: 'ft2x-main', durationSec: 1200 },
  ];
  /** `seconds` samples per segment index, each a watt value or null. */
  const ride = (...parts: [segmentIndex: number, seconds: number, watts: number | null][]) => ({
    power: parts.flatMap(([, n, w]) => Array.from({ length: n }, () => w)),
    segmentIndex: parts.flatMap(([i, n]) => Array.from({ length: n }, () => i)),
  });

  it('knows the free blocks: the 20 minutes and both 8 minutes, nothing of the ramp test', () => {
    expect(isFreeTestBlock('ftp-test-20', 'ft2x-main')).toBe(true);
    expect(isFreeTestBlock('ftp-test-20', 'ft2x-open')).toBe(false);
    expect(isFreeTestBlock('ftp-test-2x8', 'ft2x-e1')).toBe(true);
    expect(isFreeTestBlock('ftp-test-2x8', 'ft2x-e2')).toBe(true);
    expect(isFreeTestBlock('ramp-test', 'ft2x-main')).toBe(false);
    expect(isFreeTestBlock('my-own-ride', 'ft2x-main')).toBe(false);
  });

  it('averages only the test block; short gaps are left out, zeros count', () => {
    expect(
      testAveragesFromRide('twenty', twenty, ride([0, 60, 90], [1, 600, 260], [1, 600, 240])),
    ).toEqual([250]);
    expect(testAveragesFromRide('twenty', twenty, ride([1, 1160, 250], [1, 40, null]))).toEqual([
      250,
    ]);
    expect(testAveragesFromRide('twenty', twenty, ride([1, 1080, 250], [1, 120, 0]))).toEqual([
      225,
    ]);
  });

  it('gives nothing when the data does not cover the block', () => {
    const none = (...parts: Parameters<typeof ride>) =>
      expect(testAveragesFromRide('twenty', twenty, ride(...parts))).toBeUndefined();
    none([0, 60, 90]);
    none([1, 900, 250]); // cut short
    none([1, 1100, 250], [1, 100, null]); // too many seconds without a signal
    none([1, 600, 250], [0, 5, 90], [1, 1200, 250]); // started again
    none([1, 1200, 0]);
    expect(testAveragesFromRide('ramp', twenty, ride([1, 1200, 250]))).toBeUndefined();
  });

  it('2 x 8 needs both efforts', () => {
    const segments = [
      { index: 0, blockId: 'ft2x-e1', durationSec: 480 },
      { index: 1, blockId: 'ft2x-rest', durationSec: 600 },
      { index: 2, blockId: 'ft2x-e2', durationSec: 480 },
    ];
    expect(
      testAveragesFromRide(
        'twoByEight',
        segments,
        ride([0, 480, 300], [1, 600, 100], [2, 480, 280]),
      ),
    ).toEqual([300, 280]);
    expect(
      testAveragesFromRide('twoByEight', segments, ride([0, 480, 300], [1, 600, 100])),
    ).toBeUndefined();
  });
});
