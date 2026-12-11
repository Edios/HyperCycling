import { BPM_MAX, BPM_MIN } from './bpm-match';
import {
  type CueEvent,
  type CueEventKind,
  type CueSection,
  type CueSheet,
  type SectionKind,
} from './choreography';

/**
 * Pure edits behind Cue Studio (/dev/cue): the author listens to a song's YouTube upload, taps its
 * beat, marks the bar line and the parts, and exports a cue sheet. Everything here works on
 * numbers the author typed or tapped; no audio is read or stored.
 */

const round3 = (v: number): number => Math.round(v * 1000) / 1000;

export const beatSecOf = (s: Pick<CueSheet, 'bpm'>): number => 60 / s.bpm;
export const barSecOf = (s: Pick<CueSheet, 'bpm' | 'beatsPerBar'>): number =>
  (60 / s.bpm) * s.beatsPerBar;

/**
 * The tempo and phase of a run of taps (song seconds), by a least-squares line through the taps
 * numbered by whole beats; a missed or doubled tap is absorbed. Undefined with fewer than 8 taps
 * or a tempo out of range.
 */
export function fitTaps(taps: readonly number[]): { bpm: number; beatSec: number } | undefined {
  if (taps.length < 8) return undefined;
  const gaps = taps.slice(1).map((t, i) => t - (taps[i] ?? t));
  const sorted = [...gaps].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  if (median <= 0) return undefined;
  // number every tap by whole beats from the first one
  const first = taps[0] ?? 0;
  const xs = taps.map((t) => Math.round((t - first) / median));
  const n = taps.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = taps.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    const dx = (xs[i] ?? 0) - mx;
    sxy += dx * ((taps[i] ?? 0) - my);
    sxx += dx * dx;
  }
  if (sxx === 0) return undefined;
  const period = sxy / sxx;
  const bpm = 60 / period;
  if (bpm < BPM_MIN || bpm > BPM_MAX) return undefined;
  return { bpm: Math.round(bpm * 100) / 100, beatSec: round3(my - period * mx) };
}

/** A bar line at song second `t`, kept inside the first bar (the same grid, earlier bars). */
export function downbeatAt(s: Pick<CueSheet, 'bpm' | 'beatsPerBar'>, t: number): number {
  const bar = barSecOf(s);
  return round3((((t % bar) + bar) % bar) % bar);
}

/** `t` moved to the nearest beat or bar line of the sheet's grid. */
export function snap(
  s: Pick<CueSheet, 'bpm' | 'beatsPerBar' | 'downbeatSec'>,
  t: number,
  unit: 'beat' | 'bar',
): number {
  const step = unit === 'bar' ? barSecOf(s) : beatSecOf(s);
  return round3(Math.max(0, s.downbeatSec + Math.round((t - s.downbeatSec) / step) * step));
}

/** The next free id of a kind, e.g. "chorus-2" after "chorus-1". */
export function nextId(s: Pick<CueSheet, 'sections' | 'events'>, base: string): string {
  const used = new Set([...s.sections, ...(s.events ?? [])].map((x) => x.id));
  for (let n = 1; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
}

const byTime = <T extends { t: number }>(xs: readonly T[]): T[] =>
  [...xs].sort((a, b) => a.t - b.t);

/** Adds a part at `t` (replacing one already there) with the next free id of its kind. */
export function addSection(s: CueSheet, t: number, kind: SectionKind): CueSheet {
  const rest = s.sections.filter((x) => Math.abs(x.t - t) > 1e-3);
  const section: CueSection = { t: round3(t), kind, id: nextId(s, kind) };
  return { ...s, sections: byTime([...rest, section]) };
}

/** Adds a moment at `t` (schema 2), with the next free id of its kind. */
export function addEvent(s: CueSheet, t: number, kind: CueEventKind): CueSheet {
  const event: CueEvent = { t: round3(t), kind, id: nextId(s, kind.replace(/-.*/, '')) };
  return { ...s, schemaVersion: 2, events: byTime([...(s.events ?? []), event]) };
}

export function updateSection(s: CueSheet, i: number, patch: Partial<CueSection>): CueSheet {
  const sections = s.sections.map((x, j) => (j === i ? { ...x, ...patch } : x));
  const v2 = patch.energy !== undefined || patch.label !== undefined;
  return { ...s, ...(v2 ? { schemaVersion: 2 as const } : {}), sections: byTime(sections) };
}

export function removeSection(s: CueSheet, i: number): CueSheet {
  return { ...s, sections: s.sections.filter((_, j) => j !== i) };
}

export function removeEvent(s: CueSheet, i: number): CueSheet {
  const events = (s.events ?? []).filter((_, j) => j !== i);
  const { events: _drop, ...rest } = s;
  void _drop;
  return events.length > 0 ? { ...rest, events } : rest;
}

/** A new sheet for a song: its uploads with a known length become the recordings. */
export function newSheet(song: {
  artist?: string;
  title: string;
  bpm?: number;
  durationSec?: number;
  youtube?: readonly { id: string; durationSec?: number }[];
}): CueSheet {
  const recordings = (song.youtube ?? []).flatMap((y) => {
    const d = y.durationSec ?? song.durationSec;
    return d === undefined ? [] : [{ id: y.id, durationSec: d }];
  });
  return {
    schemaVersion: 2,
    artist: song.artist ?? '',
    title: song.title,
    bpm: song.bpm ?? 120,
    beatsPerBar: 4,
    downbeatSec: 0,
    recordings,
    sections: [{ t: 0, kind: 'intro' }],
    source: { method: 'tap', tool: 'Cue Studio' },
  };
}

const KEY_ORDER = [
  'schemaVersion',
  'artist',
  'title',
  'bpm',
  'beatsPerBar',
  'downbeatSec',
  'phraseBars',
  'recordings',
  'sections',
  'events',
  'source',
];

/** The sheet as the repository stores it: fixed key order, two-space indent, a final newline. */
export function sheetJson(s: CueSheet): string {
  const ordered = Object.fromEntries(
    KEY_ORDER.filter((k) => (s as unknown as Record<string, unknown>)[k] !== undefined).map((k) => [
      k,
      (s as unknown as Record<string, unknown>)[k],
    ]),
  );
  return `${JSON.stringify(ordered, null, 2)}\n`;
}
