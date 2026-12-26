import type { RideRecord, RideSamples } from './ride';

/**
 * A ride's samples as short texts, for a backup file: one hour is six columns of 3600 values, about
 * 300 kB as indented JSON and a few tens of kB like this. Lossless.
 *
 * One text per column: values separated by commas, `-` for a missing value, `120*30` for the same
 * value 30 times. `timeMs` holds the steps between the samples instead of the times themselves.
 */
export type PackedSamples = Record<keyof RideSamples, string>;
export type PackedRide = Omit<RideRecord, 'samples'> & { samples: PackedSamples };

/** A week of seconds: a damaged count must not fill the memory. */
const MAX_SAMPLES = 7 * 24 * 3600;
const TOKEN = /^(-|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)(?:\*(\d+))?$/;

function packColumn(values: readonly (number | null)[]): string {
  const out: string[] = [];
  for (let i = 0; i < values.length;) {
    const v = values[i] ?? null;
    let end = i + 1;
    while (end < values.length && values[end] === v) end += 1;
    const token = v === null ? '-' : String(v);
    out.push(end - i > 1 ? `${token}*${end - i}` : token);
    i = end;
  }
  return out.join(',');
}

function unpackColumn(text: string): (number | null)[] {
  const out: (number | null)[] = [];
  if (text === '') return out;
  for (const token of text.split(',')) {
    const m = TOKEN.exec(token);
    const count = m?.[2] === undefined ? 1 : Number(m[2]);
    if (!m || count < 1 || out.length + count > MAX_SAMPLES) throw new Error('Damaged samples');
    const v = m[1] === '-' ? null : Number(m[1]);
    for (let k = 0; k < count; k++) out.push(v);
  }
  return out;
}

export function packRide(ride: RideRecord): PackedRide {
  const s = ride.samples;
  return {
    ...ride,
    samples: {
      timeMs: packColumn(s.timeMs.map((t, i) => t - (s.timeMs[i - 1] ?? 0))),
      power: packColumn(s.power),
      cadence: packColumn(s.cadence),
      heartRate: packColumn(s.heartRate),
      targetW: packColumn(s.targetW),
      segmentIndex: packColumn(s.segmentIndex),
    },
  };
}

/**
 * The ride with its samples as arrays again, still to be validated. Anything that is not a packed
 * ride comes back as it is, so the schema accepts a plain one and refuses a damaged one.
 */
export function unpackRide(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  const samples = (value as { samples?: unknown }).samples;
  if (typeof samples !== 'object' || samples === null) return value;
  try {
    const columns = Object.fromEntries(
      Object.entries(samples).map(([k, v]) => [k, typeof v === 'string' ? unpackColumn(v) : v]),
    );
    if (typeof (samples as Partial<PackedSamples>).timeMs === 'string') {
      let at = 0;
      columns.timeMs = (columns.timeMs as (number | null)[]).map((step) =>
        step === null ? null : (at += step),
      );
    }
    return { ...value, samples: columns };
  } catch {
    return value;
  }
}
