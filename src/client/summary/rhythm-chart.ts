import { RHYTHM_BAND_RPM, type RhythmPoint } from '../../domain/cadence-coach';

export const RHYTHM_CHART_W = 600;
export const RHYTHM_CHART_H = 120;
/** At most this many points per line, however long the ride. */
const POINTS = 300;
/** Empty space above and below the lines, in rpm. */
const PAD_RPM = 6;

export interface RhythmPaths {
  cadence: string;
  target: string;
  /** The target ± the band, as one closed shape per run of consecutive targets. */
  band: string;
}

/**
 * The cadence ridden and the block's target over the ride on one rpm scale, so the chart shows at
 * a glance how closely the rider followed the beat. Gaps (no reading, no target) lift the pen.
 */
export function rhythmPaths(points: readonly RhythmPoint[]): RhythmPaths | null {
  const n = points.length;
  if (n < 2) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of points) {
    for (const v of [p.cadence, p.target]) {
      if (v === null) continue;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
  lo = Math.max(0, lo - RHYTHM_BAND_RPM - PAD_RPM);
  hi += RHYTHM_BAND_RPM + PAD_RPM;
  const step = Math.max(1, Math.ceil(n / POINTS));
  const x = (i: number): string => ((i / (n - 1)) * RHYTHM_CHART_W).toFixed(1);
  const y = (v: number): string =>
    (RHYTHM_CHART_H - ((v - lo) / (hi - lo)) * RHYTHM_CHART_H).toFixed(1);

  let cadence = '';
  let target = '';
  const bandRuns: { i: number; v: number }[][] = [];
  let run: { i: number; v: number }[] | null = null;
  let penC = false;
  let penT = false;
  for (let i = 0; i < n; i += step) {
    // Cadence: the average of the bucket, ignoring gaps; an empty bucket lifts the pen.
    let sum = 0;
    let k = 0;
    for (let j = i; j < Math.min(n, i + step); j++) {
      const v = points[j]?.cadence;
      if (v === null || v === undefined) continue;
      sum += v;
      k += 1;
    }
    if (k === 0) penC = false;
    else {
      cadence += `${penC ? 'L' : 'M'}${x(i)} ${y(sum / k)}`;
      penC = true;
    }
    const t = points[i]?.target ?? null;
    if (t === null) {
      penT = false;
      run = null;
    } else {
      target += `${penT ? 'L' : 'M'}${x(i)} ${y(t)}`;
      penT = true;
      if (!run) {
        run = [];
        bandRuns.push(run);
      }
      run.push({ i, v: t });
    }
  }
  const band = bandRuns
    .filter((r) => r.length >= 2)
    .map((r) => {
      const upper = r.map((p) => `${x(p.i)} ${y(p.v + RHYTHM_BAND_RPM)}`);
      const lower = r.map((p) => `${x(p.i)} ${y(p.v - RHYTHM_BAND_RPM)}`).reverse();
      return `M${[...upper, ...lower].join('L')}Z`;
    })
    .join('');
  return { cadence, target, band };
}
