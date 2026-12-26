/**
 * Test-only "realistic" indoor class as a TCX file, built the way a head unit writes one: smart
 * recording (a point every 1-3 s), noisy power, cadence and heart rate that lag the effort, a
 * dropped heart-rate strap for a while, one junk power spike, and a two minute stop in the middle.
 *
 * The plan behind it (FTP 250 W), so the tests know the answer:
 *   0:00-10:00   warm-up 100 -> 180 W, 85 -> 90 rpm
 *  10:00-20:00   tempo 200 W, 90 rpm
 *  20:00-25:00   seated climb 230 W, 72 rpm
 *  25:00-27:00   standing 270 W, 60 rpm
 *   (stop 2 min: no points)
 *  27:00-47:00   5 x (2 min 290 W at 100 rpm / 2 min 140 W at 85 rpm)
 *  47:00-52:00   endurance 180 W, 90 rpm
 *  52:00-60:00   cool-down 170 -> 100 W, 85 -> 80 rpm
 */

import { prng } from './synthetic';
import { tcx, type Point } from './xml-rides';

interface Leg {
  sec: number;
  w: number;
  w2?: number;
  rpm: number;
  rpm2?: number;
}

export const REALISTIC_FTP = 250;
export const REALISTIC_HR_MAX = 188;
/** Riding time of the class (the stop is cut out). */
export const REALISTIC_RIDING_SEC = 3600;
/** Where the stop is, in riding seconds, and how long it is. */
export const REALISTIC_STOP = { atSec: 1620, sec: 120 };

const LEGS: Leg[] = [
  { sec: 600, w: 100, w2: 180, rpm: 85, rpm2: 90 },
  { sec: 600, w: 200, rpm: 90 },
  { sec: 300, w: 230, rpm: 72 },
  { sec: 120, w: 270, rpm: 60 },
  ...Array.from({ length: 5 }, (): Leg[] => [
    { sec: 120, w: 290, rpm: 100 },
    { sec: 120, w: 140, rpm: 85 },
  ]).flat(),
  { sec: 300, w: 180, rpm: 90 },
  { sec: 480, w: 170, w2: 100, rpm: 85, rpm2: 80 },
];

export function realisticClassTcx(): string {
  const rnd = prng(42);
  const watts: number[] = [];
  const rpms: number[] = [];
  for (const l of LEGS) {
    for (let i = 0; i < l.sec; i += 1) {
      const f = i / Math.max(1, l.sec - 1);
      watts.push(l.w + ((l.w2 ?? l.w) - l.w) * f);
      rpms.push(l.rpm + ((l.rpm2 ?? l.rpm) - l.rpm) * f);
    }
  }
  const points: Point[] = [];
  let hr = 95;
  let clock = 0;
  for (let t = 0; t < watts.length;) {
    const w = watts[t] as number;
    // Heart rate drifts towards the effort's level with a ~30 s lag.
    const target = REALISTIC_HR_MAX * Math.min(0.97, 0.45 + (w / REALISTIC_FTP) * 0.45);
    const p: Point = {
      sec: clock,
      power: Math.round(w * (1 + (rnd() * 2 - 1) * 0.1)),
      cad: Math.round((rpms[t] as number) + (rnd() * 2 - 1) * 3),
      hr: Math.round(hr),
    };
    // The strap slips for 40 s during the tempo (zeros, which the reader drops).
    if (t >= 800 && t < 840) p.hr = 0;
    // One junk reading from the power meter.
    if (t === 2000) p.power = 2600;
    points.push(p);
    // Smart recording: the next point 1-3 s later.
    const step = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < step; k += 1) hr += (target - hr) / 30;
    t += step;
    clock += step;
    if (t >= REALISTIC_STOP.atSec && clock - t < REALISTIC_STOP.sec) {
      clock += REALISTIC_STOP.sec;
    }
  }
  const stopAt = points.findIndex((p) => p.sec >= REALISTIC_STOP.atSec + REALISTIC_STOP.sec);
  return tcx([points.slice(0, stopAt), points.slice(stopAt)], { creator: 'Example Computer 1' });
}
