import type { Segment } from './segments';

export interface TrainingLoad {
  /** 100 = one hour at 100 % FTP; rounded to a whole number. */
  value: number;
  /** False when a free test part was left out, because its effort is not known in advance. */
  complete: boolean;
}

type LoadSegment = Pick<Segment, 'durationSec' | 'ftpPctStart' | 'ftpPctEnd' | 'freeTest'>;

/**
 * The planned load of a workout: the sum of time × effort², with the effort as a share of FTP, on a
 * scale where an hour at FTP gives 100. A ramp from a to b counts the exact mean of its square,
 * (a² + ab + b²) / 3; it is always taken as continuous, also when the rider's bike steps through it,
 * so a workout has one load on every bike. The measured parts of an FTP test are left out (their
 * effort is free); undefined when nothing else is left.
 */
export function trainingLoad(segments: readonly LoadSegment[]): TrainingLoad | undefined {
  const counted = segments.filter((s) => !s.freeTest);
  if (counted.length === 0) return undefined;
  // Whole percents until the one division at the end: a load of exactly 24.5 must not fall below it.
  const sum = counted.reduce((acc, { durationSec, ftpPctStart: a, ftpPctEnd: b }) => {
    return acc + durationSec * (a * a + a * b + b * b);
  }, 0);
  return {
    value: Math.round(sum / (3 * 100 * 3600)),
    complete: counted.length === segments.length,
  };
}
