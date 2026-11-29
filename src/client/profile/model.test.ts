import { describe, expect, it } from 'vitest';
import type { SessionLog } from '../../domain/session-log';
import { formatDuration, monthSummary, parseMyData, recentRides, wattsPerKg } from './model';

const log = (id: string, endedAt: string, riddenSec = 600): SessionLog => ({
  id,
  workoutId: 'w',
  startedAt: endedAt,
  endedAt,
  riddenSec,
  completed: true,
  playerIds: [],
  config: { background: 'basic', hud: 'solo', playerIds: [], music: false },
});

describe('wattsPerKg', () => {
  it('divides with one decimal, only with a usable weight', () => {
    expect(wattsPerKg(250, 80)).toBe('3.1');
    expect(wattsPerKg(250, undefined)).toBeUndefined();
    expect(wattsPerKg(250, 0)).toBeUndefined();
    expect(wattsPerKg(Number.NaN, 70)).toBeUndefined();
  });
});

describe('parseMyData', () => {
  it('reads FTP and the optional weight and max heart rate', () => {
    expect(parseMyData({ ftp: '250', weight: '72,5', hrMax: '' })).toEqual({
      ok: true,
      ftp: 250,
      weightKg: 72.5,
      hrMax: undefined,
    });
    expect(parseMyData({ ftp: ' 200 ', weight: '', hrMax: '180' })).toEqual({
      ok: true,
      ftp: 200,
      weightKg: undefined,
      hrMax: 180,
    });
  });

  it('names every field out of range', () => {
    expect(parseMyData({ ftp: '', weight: '20', hrMax: '99' })).toEqual({
      ok: false,
      fields: ['ftp', 'weight', 'hrMax'],
    });
    expect(parseMyData({ ftp: '250.5', weight: 'abc', hrMax: '185.5' })).toEqual({
      ok: false,
      fields: ['ftp', 'weight', 'hrMax'],
    });
    expect(parseMyData({ ftp: '601', weight: '251', hrMax: '231' }).ok).toBe(false);
  });
});

describe('monthSummary and recentRides', () => {
  const now = new Date(2026, 10, 15, 12);
  const logs = [
    log('a', new Date(2026, 10, 1, 0, 30).toISOString(), 1200),
    log('b', new Date(2026, 10, 30, 23, 0).toISOString(), 1800),
    log('c', new Date(2026, 9, 31, 23, 30).toISOString(), 3000),
    log('d', new Date(2025, 10, 10).toISOString(), 3000),
  ];

  it('counts only rides ended in this calendar month', () => {
    expect(monthSummary(logs, now)).toEqual({ rides: 2, riddenSec: 3000 });
    expect(monthSummary([], now)).toEqual({ rides: 0, riddenSec: 0 });
  });

  it('lists the newest rides first, up to the limit', () => {
    expect(recentRides(logs, 3).map((l) => l.id)).toEqual(['b', 'a', 'c']);
  });

  it('formats riding time', () => {
    expect(formatDuration(0)).toBe('0 min');
    expect(formatDuration(35 * 60)).toBe('35 min');
    expect(formatDuration(4 * 3600 + 12 * 60 + 20)).toBe('4 h 12 min');
  });
});
