import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFORT_TABLE } from '../../../domain/effort';
import {
  AXIS_FOLLOW_BACK_SEC,
  AXIS_FOLLOW_SPAN_SEC,
  appendGhost,
  axisWindow,
  defaultAxisMode,
  fractionalLevel,
  type GhostPoint,
} from './axis';

describe('axisWindow', () => {
  it('fixed shows the whole ride', () => {
    expect(axisWindow('fixed', 500, 1800)).toEqual({ x0: 0, span: 1800 });
  });

  it('follow shows one minute back and three ahead', () => {
    expect(AXIS_FOLLOW_SPAN_SEC).toBe(240);
    expect(AXIS_FOLLOW_BACK_SEC).toBe(60);
    expect(axisWindow('follow', 500, 1800)).toEqual({ x0: 440, span: 240 });
  });

  it('follow stays inside the ride at its start and its end', () => {
    expect(axisWindow('follow', 10, 1800)).toEqual({ x0: 0, span: 240 });
    expect(axisWindow('follow', 1790, 1800)).toEqual({ x0: 1560, span: 240 });
  });

  it('a ride shorter than the window is shown whole', () => {
    expect(axisWindow('follow', 50, 200)).toEqual({ x0: 0, span: 200 });
  });

  it('survives a bad elapsed or an empty ride', () => {
    expect(axisWindow('follow', Number.NaN, 1800)).toEqual({ x0: 0, span: 240 });
    expect(axisWindow('fixed', 0, 0)).toEqual({ x0: 0, span: 0 });
  });
});

describe('defaultAxisMode', () => {
  it('follows on a phone (portrait or landscape) and stays fixed on a PC', () => {
    expect(defaultAxisMode(true)).toBe('follow');
    expect(defaultAxisMode(false)).toBe('fixed');
  });
});

describe('fractionalLevel', () => {
  const table = DEFAULT_EFFORT_TABLE;
  const ftp = 200;
  it('a table row gives its own level', () => {
    for (const row of table) {
      expect(fractionalLevel((row.ftpPct / 100) * ftp, ftp, table)).toBeCloseTo(row.level, 6);
    }
  });

  it('between two rows it lies between their levels', () => {
    const a = table[3]!;
    const b = table[4]!;
    const mid = (((a.ftpPct + b.ftpPct) / 2) * ftp) / 100;
    expect(fractionalLevel(mid, ftp, table)).toBeCloseTo((a.level + b.level) / 2, 6);
  });

  it('is clamped to the ring scale (0 to a little above 10)', () => {
    expect(fractionalLevel(1, ftp, table)).toBeGreaterThanOrEqual(0);
    expect(fractionalLevel(5000, ftp, table)).toBe(10.5);
  });

  it('has no value without watts or an FTP', () => {
    expect(fractionalLevel(null, ftp, table)).toBeNull();
    expect(fractionalLevel(0, ftp, table)).toBeNull();
    expect(fractionalLevel(150, 0, table)).toBeNull();
    expect(fractionalLevel(Number.NaN, ftp, table)).toBeNull();
  });
});

describe('appendGhost', () => {
  const p = (t: number, level: number): GhostPoint => ({ t, level });

  it('adds a point every step seconds of riding', () => {
    let pts: readonly GhostPoint[] = [];
    pts = appendGhost(pts, 0, 3);
    pts = appendGhost(pts, 1, 3.2); // too soon
    pts = appendGhost(pts, 2, 3.4);
    expect(pts).toEqual([p(0, 3), p(2, 3.4)]);
  });

  it('a missing reading breaks the line (a gap, never a drop to zero)', () => {
    const pts = appendGhost([p(0, 3)], 2, null);
    expect(pts).toEqual([p(0, 3), { t: 2, level: null }]);
  });

  it('going back (previous block) forgets what lies ahead', () => {
    const pts = appendGhost([p(0, 3), p(2, 3), p(4, 3), p(6, 3)], 3, 5);
    expect(pts).toEqual([p(0, 3), p(2, 3), p(3, 5)]);
  });

  it('skipping ahead starts a new piece of line', () => {
    const pts = appendGhost([p(0, 3)], 60, 5);
    expect(pts).toEqual([p(0, 3), { t: 59, level: null }, p(60, 5)]);
  });

  it('returns the same array when nothing changes', () => {
    const pts = [p(0, 3)];
    expect(appendGhost(pts, 0.5, 3)).toBe(pts);
  });
});
