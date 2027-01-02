import { matchBpm } from './bpm-match';
import { choreoMove, type ChoreoMove } from './choreography';
import { musicAt } from './music-schedule';
import { segmentAt, type Segment } from './segments';
import type { MusicCue, TrackChoreo, TrackRef } from './workout';

/**
 * How well a ride's block changes sit on its music: for every block change, the song playing, how
 * far the change is from the nearest beat and bar line of that song's grid, the nearest part of the
 * song (chorus, drop) and whether the block's cadence goes with the song's tempo. A dev report only
 * (`npm run music:align`); it reads the same schedule the ride plays, so its numbers are the ride's.
 */

/** A change this close to a beat or a bar line is on it (about a frame of 8 at 60 fps). */
export const ALIGN_TOL_SEC = 0.12;

export type AlignVerdict = 'bar' | 'beat' | 'off' | 'no-grid' | 'silence';
export type CadenceMatch = 'on-beat' | 'close' | 'off' | 'none';

export interface AlignPart {
  kind: TrackChoreo['marks'][number]['kind'];
  /** Part start minus block start, seconds (negative = the part came first). */
  deltaSec: number;
}

export interface AlignRow {
  /** Ride second where the block starts. */
  atSec: number;
  blockId: string;
  rep: number;
  label?: string;
  /** Stand, sit or sprint (what the HUD counts in); undefined = only the effort or cadence changes. */
  move?: ChoreoMove;
  rpm?: number;
  /** "Artist - Title" of the song playing when the block starts. */
  song?: string;
  /** Second of that song's recording at the block start. */
  songSec?: number;
  /** The song begins with this block (a new track starts within the tolerance). */
  songStarts: boolean;
  bpm?: number;
  /** The recording has a beat grid (its song has a cue sheet). */
  grid: boolean;
  /** Block start minus the nearest beat, seconds. */
  offBeatSec?: number;
  /** Block start minus the nearest bar line, seconds. */
  offBarSec?: number;
  /** The beat of the bar nearest to the block start (0 = the bar line). */
  beatInBar?: number;
  /** The nearest part start of the song. */
  part?: AlignPart;
  /** The nearest chorus or drop. */
  peak?: AlignPart;
  /** The block's length in bars at the song's tempo (a whole number = it ends on a bar line). */
  blockBars?: number;
  cadence: CadenceMatch;
  verdict: AlignVerdict;
}

export interface AlignSummary {
  rideSec: number;
  changes: number;
  moves: number;
  /** Moves while a song with a grid plays. */
  movesWithGrid: number;
  onBar: number;
  /** On a beat, but not on the bar line. */
  onBeat: number;
  off: number;
  noGrid: number;
  /** Every block change (moves and effort or cadence changes) while a song with a grid plays. */
  changesWithGrid: number;
  changesOnBar: number;
  changesOnBeat: number;
  changesOff: number;
  /** Stands and sprints whose chorus or drop starts within one bar of them. */
  movesOnPeak: number;
  /** Mean |block start - nearest beat| over the moves with a grid, seconds. */
  meanOffBeatSec: number;
  /** Share of the ride's seconds with a cadence that goes with the song (on-beat or close). */
  cadenceShare: number;
  /** Share of the ride's seconds with a song that has a beat grid. */
  gridShare: number;
}

export interface AlignInput {
  segments: Segment[];
  cues: MusicCue[];
  fallback: TrackRef[];
}

const round3 = (v: number): number => Math.round(v * 1000) / 1000;

/** Signed distance from `t` to the nearest point of the grid `origin + k * step`. */
function offGrid(t: number, origin: number, step: number): { off: number; k: number } {
  const k = Math.round((t - origin) / step);
  return { off: t - (origin + k * step), k };
}

function nearest(
  marks: TrackChoreo['marks'],
  songSec: number,
  keep: (kind: AlignPart['kind']) => boolean = () => true,
): AlignPart | undefined {
  let best: AlignPart | undefined;
  for (const m of marks) {
    if (!keep(m.kind)) continue;
    const d = m.t - songSec;
    if (!best || Math.abs(d) < Math.abs(best.deltaSec))
      best = { kind: m.kind, deltaSec: round3(d) };
  }
  return best;
}

function cadenceOf(bpm: number | undefined, rpm: number | undefined): CadenceMatch {
  if (bpm === undefined || rpm === undefined) return 'none';
  const m = matchBpm(bpm, rpm);
  return m ? m.fit : 'off';
}

const songName = (t: TrackRef): string => (t.artist ? `${t.artist} - ${t.title}` : t.title);

/** One row per block change (the ride's start is not a change). */
export function alignRows(input: AlignInput): AlignRow[] {
  const rows: AlignRow[] = [];
  const at = (tSec: number) => musicAt({ ...input, tSec });
  for (let i = 1; i < input.segments.length; i++) {
    const prev = input.segments[i - 1]!;
    const seg = input.segments[i]!;
    const t = seg.startSec;
    const now = at(t);
    const before = at(t - ALIGN_TOL_SEC);
    const move = choreoMove(prev, seg);
    const base = {
      atSec: round3(t),
      blockId: seg.blockId,
      rep: seg.rep,
      ...(seg.label ? { label: seg.label } : {}),
      ...(move ? { move } : {}),
      ...(seg.rpm !== undefined ? { rpm: seg.rpm } : {}),
    };
    if (!now) {
      rows.push({ ...base, songStarts: false, grid: false, cadence: 'none', verdict: 'silence' });
      continue;
    }
    const c = now.track.choreo;
    const bpm = c?.bpm ?? now.track.bpm;
    const songSec = now.offsetSec;
    const row: AlignRow = {
      ...base,
      song: songName(now.track),
      songSec: round3(songSec),
      songStarts: before?.key !== now.key,
      ...(bpm !== undefined ? { bpm } : {}),
      grid: c !== undefined,
      ...(bpm !== undefined
        ? { blockBars: round3(seg.durationSec / ((60 / bpm) * (c?.beatsPerBar ?? 4))) }
        : {}),
      cadence: cadenceOf(bpm, seg.rpm),
      verdict: 'no-grid',
    };
    if (c) {
      const period = 60 / c.bpm;
      const beat = offGrid(songSec, c.downbeatSec, period);
      const bar = offGrid(songSec, c.downbeatSec, period * c.beatsPerBar);
      row.offBeatSec = round3(beat.off);
      row.offBarSec = round3(bar.off);
      row.beatInBar = ((beat.k % c.beatsPerBar) + c.beatsPerBar) % c.beatsPerBar;
      const part = nearest(c.marks, songSec);
      const peak = nearest(c.marks, songSec, (k) => k === 'chorus' || k === 'drop');
      if (part) row.part = part;
      if (peak) row.peak = peak;
      row.verdict =
        Math.abs(bar.off) <= ALIGN_TOL_SEC
          ? 'bar'
          : Math.abs(beat.off) <= ALIGN_TOL_SEC
            ? 'beat'
            : 'off';
    }
    rows.push(row);
  }
  return rows;
}

export function alignSummary(input: AlignInput, rows: readonly AlignRow[]): AlignSummary {
  const rideSec = input.segments.reduce((s, x) => s + x.durationSec, 0);
  const moves = rows.filter((r) => r.move);
  const withGrid = moves.filter((r) => r.grid);
  let samples = 0;
  let cadenceSec = 0;
  let gridSec = 0;
  // Whole-second samples: enough for shares of a ride of minutes.
  for (let t = 0; t < rideSec; t++) {
    samples++;
    const seg = input.segments[segmentAt(input.segments, t)];
    const now = musicAt({ ...input, tSec: t });
    if (!now || !seg) continue;
    if (now.track.choreo) gridSec++;
    const fit = cadenceOf(now.track.choreo?.bpm ?? now.track.bpm, seg.rpm);
    if (fit === 'on-beat' || fit === 'close') cadenceSec++;
  }
  const barSec = (r: AlignRow): number => (r.bpm ? (60 / r.bpm) * 4 : 0);
  return {
    rideSec,
    changes: rows.length,
    moves: moves.length,
    movesWithGrid: withGrid.length,
    onBar: withGrid.filter((r) => r.verdict === 'bar').length,
    onBeat: withGrid.filter((r) => r.verdict === 'beat').length,
    off: withGrid.filter((r) => r.verdict === 'off').length,
    noGrid: moves.length - withGrid.length,
    changesWithGrid: rows.filter((r) => r.grid).length,
    changesOnBar: rows.filter((r) => r.verdict === 'bar').length,
    changesOnBeat: rows.filter((r) => r.verdict === 'beat').length,
    changesOff: rows.filter((r) => r.verdict === 'off').length,
    movesOnPeak: moves.filter(
      (r) => r.move !== 'sit' && r.peak && Math.abs(r.peak.deltaSec) <= barSec(r),
    ).length,
    meanOffBeatSec:
      withGrid.length > 0
        ? round3(withGrid.reduce((s, r) => s + Math.abs(r.offBeatSec ?? 0), 0) / withGrid.length)
        : 0,
    cadenceShare: samples > 0 ? round3(cadenceSec / samples) : 0,
    gridShare: samples > 0 ? round3(gridSec / samples) : 0,
  };
}

const mmss = (sec: number): string => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const signed = (v: number | undefined, digits = 2): string =>
  v === undefined ? '' : `${v > 0 ? '+' : ''}${v.toFixed(digits)}`;
const pct = (v: number): string => `${Math.round(v * 100)}%`;
const cell = (s: string): string => s.replace(/\\/g, '\\\\').replace(/\|/g, '\\|');

const VERDICT: Record<AlignVerdict, string> = {
  bar: 'on the bar',
  beat: 'on a beat',
  off: 'OFF the beat',
  'no-grid': 'no sheet',
  silence: 'silence',
};

/** The report of one ride as Markdown: summary, the moves that drift, then every change. */
export function formatAlignReport(
  title: string,
  rows: readonly AlignRow[],
  s: AlignSummary,
  note?: string,
): string {
  const out: string[] = [`## ${title}`, ''];
  if (note) out.push(note, '');
  out.push(
    `Ride ${mmss(s.rideSec)}, ${s.changes} block changes, ${s.moves} moves (stand, sit, sprint).`,
    '',
    '| Measure | Value |',
    '|---|---|',
    `| Moves with a beat grid | ${s.movesWithGrid} of ${s.moves} |`,
    `| ... on the bar line (within ${ALIGN_TOL_SEC} s) | ${s.onBar} |`,
    `| ... on a beat, not the bar line | ${s.onBeat} |`,
    `| ... off the beat | ${s.off} |`,
    `| Moves without a sheet (cannot be checked) | ${s.noGrid} |`,
    `| All block changes with a beat grid | ${s.changesWithGrid} of ${s.changes} |`,
    `| ... on the bar line / on a beat / off the beat | ${s.changesOnBar} / ${s.changesOnBeat} / ${s.changesOff} |`,
    `| Stands and sprints with a chorus or drop within one bar | ${s.movesOnPeak} |`,
    `| Mean distance of a move to its nearest beat | ${s.meanOffBeatSec.toFixed(3)} s |`,
    `| Ride time with a cadence that goes with the song | ${pct(s.cadenceShare)} |`,
    `| Ride time with a song that has a beat grid | ${pct(s.gridShare)} |`,
    '',
  );
  const drifts = rows
    .filter((r) => r.move && (r.verdict === 'off' || r.verdict === 'beat'))
    .sort((a, b) => Math.abs(b.offBarSec ?? 0) - Math.abs(a.offBarSec ?? 0));
  out.push('### Moves that drift from the bar line', '');
  if (drifts.length === 0) out.push('None among the moves with a sheet.', '');
  else {
    out.push('| Time | Block | Move | Song | Off beat (s) | Off bar (s) | Beat of bar |');
    out.push('|---|---|---|---|---|---|---|');
    for (const r of drifts) {
      out.push(
        `| ${mmss(r.atSec)} | ${r.blockId} | ${r.move} | ${cell(r.song ?? '')} | ${signed(r.offBeatSec)} | ${signed(r.offBarSec)} | ${(r.beatInBar ?? 0) + 1} |`,
      );
    }
    out.push('');
  }
  out.push('### Every block change', '');
  out.push(
    '| Time | Block | Move | RPM | Song @ s | BPM | Cadence | Bars | Off beat | Off bar | Nearest part | Chorus/drop | Verdict |',
  );
  out.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of rows) {
    const rep = r.rep > 1 ? ` #${r.rep}` : '';
    const song = r.song
      ? `${cell(r.song)} @ ${r.songSec?.toFixed(1)}${r.songStarts ? ' (starts)' : ''}`
      : '-';
    const part = r.part ? `${r.part.kind} ${signed(r.part.deltaSec, 1)}` : '';
    const peak = r.peak ? `${r.peak.kind} ${signed(r.peak.deltaSec, 1)}` : '';
    out.push(
      `| ${mmss(r.atSec)} | ${r.blockId}${rep} | ${r.move ?? ''} | ${r.rpm ?? ''} | ${song} | ${r.bpm ?? ''} | ${r.cadence} | ${r.blockBars?.toFixed(1) ?? ''} | ${signed(r.offBeatSec)} | ${signed(r.offBarSec)} | ${part} | ${peak} | ${r.grid || r.move ? VERDICT[r.verdict] : ''} |`,
    );
  }
  out.push('');
  return out.join('\n');
}
