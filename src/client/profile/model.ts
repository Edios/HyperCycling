import type { SessionLog } from '../../domain/session-log';

/** Power to weight, one decimal, or undefined without a usable weight. */
export function wattsPerKg(ftp: number, weightKg: number | undefined): string | undefined {
  if (weightKg === undefined || !Number.isFinite(weightKg) || weightKg <= 0) return undefined;
  if (!Number.isFinite(ftp) || ftp <= 0) return undefined;
  return (ftp / weightKg).toFixed(1);
}

export interface MyDataInput {
  ftp: string;
  weight: string;
  hrMax: string;
}

export type MyDataResult =
  | { ok: true; ftp: number; weightKg: number | undefined; hrMax: number | undefined }
  | { ok: false; fields: ('ftp' | 'weight' | 'hrMax')[] };

/** Typed FTP, weight and max heart rate: FTP 50..600 whole watts, the other two optional. */
export function parseMyData({ ftp, weight, hrMax }: MyDataInput): MyDataResult {
  const fields: ('ftp' | 'weight' | 'hrMax')[] = [];
  const num = (raw: string): number => Number(raw.trim().replace(',', '.'));
  const f = num(ftp);
  if (ftp.trim() === '' || !Number.isInteger(f) || f < 50 || f > 600) fields.push('ftp');
  let w: number | undefined;
  if (weight.trim() !== '') {
    w = Math.round(num(weight) * 10) / 10;
    if (!Number.isFinite(w) || w < 30 || w > 250) fields.push('weight');
  }
  let h: number | undefined;
  if (hrMax.trim() !== '') {
    h = num(hrMax);
    if (!Number.isInteger(h) || h < 100 || h > 230) fields.push('hrMax');
  }
  if (fields.length > 0) return { ok: false, fields };
  return { ok: true, ftp: f, weightKg: w, hrMax: h };
}

/** Rides ended in the calendar month of `now` (local time), and their riding time. */
export function monthSummary(
  logs: readonly SessionLog[],
  now: Date,
): { rides: number; riddenSec: number } {
  let rides = 0;
  let riddenSec = 0;
  for (const l of logs) {
    const end = new Date(l.endedAt);
    if (end.getFullYear() !== now.getFullYear() || end.getMonth() !== now.getMonth()) continue;
    rides++;
    riddenSec += l.riddenSec;
  }
  return { rides, riddenSec };
}

/** Newest rides first, at most `limit`. */
export function recentRides(logs: readonly SessionLog[], limit: number): SessionLog[] {
  return [...logs].sort((a, b) => b.endedAt.localeCompare(a.endedAt)).slice(0, limit);
}

/** Riding time as "4 h 12 min" or "35 min". */
export function formatDuration(sec: number): string {
  const total = Math.round(sec / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}
