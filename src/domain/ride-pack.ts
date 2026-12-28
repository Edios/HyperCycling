import { emptySamples, type RideRecord, type RideSamples } from './ride';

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
// Budget 64 MiB of sample values at eight bytes per entry, before validation and storage copies.
const MAX_BACKUP_ENTRIES = (64 * 1024 * 1024) / 8;
const SAMPLE_KEYS = new Set(Object.keys(emptySamples()));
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

function validSample(key: string, value: unknown): boolean {
  if (key === 'timeMs' || key === 'segmentIndex') {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  }
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

/** Scan runs without allocating a token array or expanding samples during preflight. */
function readColumn(key: string, text: string, remaining: number, out?: (number | null)[]): number {
  if (text === '') return 0;
  let size = 0;
  let at = 0;
  for (let start = 0; ;) {
    const end = text.indexOf(',', start);
    const m = TOKEN.exec(text.slice(start, end === -1 ? text.length : end));
    if (!m) throw new Error('Damaged samples');
    const count = m[2] === undefined ? 1 : Number(m[2]);
    if (count < 1 || size + count > MAX_SAMPLES) throw new Error('Damaged samples');
    if (size + count > remaining) throw new Error('Backup sample limit exceeded');
    const value = m[1] === '-' ? null : Number(m[1]);
    if (key === 'timeMs') {
      // Timestamps in one run are monotonic. Check both ends before expanding the run.
      if (value === null || !Number.isSafeInteger(value)) throw new Error('Damaged samples');
      const last = at + count * value;
      if (!validSample(key, at + value) || !validSample(key, last)) {
        throw new Error('Damaged samples');
      }
      if (out) for (let k = 1; k <= count; k++) out.push(at + k * value);
      at = last;
    } else {
      if (!validSample(key, value)) throw new Error('Damaged samples');
      if (out) for (let k = 0; k < count; k++) out.push(value);
    }
    size += count;
    if (end === -1) return size;
    start = end + 1;
  }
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

function sampleColumns(value: unknown): Record<string, unknown> {
  const samples = (value as { samples?: unknown } | null | undefined)?.samples;
  if (!samples || typeof samples !== 'object' || Array.isArray(samples)) {
    throw new Error('Damaged samples');
  }
  return samples as Record<string, unknown>;
}

function decodeRide(value: unknown): unknown {
  const samples = sampleColumns(value);
  if (!Object.values(samples).some((column) => typeof column === 'string')) return value;
  const columns = Object.fromEntries(
    Object.entries(samples).map(([key, column]) => {
      if (typeof column !== 'string') return [key, column];
      const out: (number | null)[] = [];
      readColumn(key, column, MAX_SAMPLES, out);
      return [key, out];
    }),
  );
  return { ...(value as object), samples: columns };
}

/** Validate the total size of all packed and plain columns before expanding any ride. */
export function unpackRides(value: unknown, remaining = MAX_BACKUP_ENTRIES): unknown {
  if (!Array.isArray(value)) return value;
  for (const ride of value) {
    const columns = sampleColumns(ride);
    if (Object.keys(columns).some((key) => !SAMPLE_KEYS.has(key))) {
      throw new Error('Unsupported sample column');
    }
    let rideLength: number | undefined;
    for (const key of SAMPLE_KEYS) {
      const column = columns[key];
      let length: number;
      if (typeof column === 'string') {
        length = readColumn(key, column, remaining);
      } else if (Array.isArray(column)) {
        length = column.length;
        if (length > remaining) throw new Error('Backup sample limit exceeded');
        if (!column.every((sample) => validSample(key, sample))) throw new Error('Damaged samples');
      } else {
        throw new Error('Damaged samples');
      }
      if (rideLength !== undefined && length !== rideLength) {
        throw new Error('sample arrays must have the same length');
      }
      rideLength = length;
      remaining -= length;
    }
  }
  return value.map(decodeRide);
}
