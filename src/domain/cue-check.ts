import { cueSheetSchema, findCueSheet, type CueSheet } from './choreography';
import { hintQueue, type MusicHint, type QueueItem } from './experience';

/**
 * `npm run cue:check` (CI): every cue sheet is valid, sits on its own beat grid, matches the songs
 * that use it (tempo, uploads and their lengths), every anchor names a part that exists, and the
 * repository holds no audio or video (sheets carry numbers only; analysis stays offline on the
 * owner's PC). The exceptions are our own: the coach voice in `public/voice` and the ride sounds.
 */

/** A part or moment this far off the beat grid is a typo or a wrong grid. */
export const GRID_TOL_SEC = 0.1;
/** The sheet's tempo and a song's tempo in the hints may differ this much. */
export const BPM_TOL = 1;
/** An upload's length on the sheet and in the hints may differ this much, seconds. */
export const LENGTH_TOL_SEC = 2;
/** The first bar line comes within this many bars (a later one is a wrong grid). */
export const DOWNBEAT_MAX_BARS = 8;

/** Files that must never be in the repository: audio, and video that could carry it. */
export const MEDIA_EXT =
  /\.(mp3|wav|flac|ogg|oga|opus|m4a|aac|aif|aiff|wma|weba|webm|mp4|m4v|mkv|mov)$/i;

/** The coach's recordings (see public/voice/NOTICE.txt): one folder per voice, nothing deeper. */
const COACH_VOICE = /^public\/voice\/(pl|en)-[fm]\/[a-z0-9-]+\.mp3$/;
/** The synthesised ride sounds (see public/sfx/NOTICE.txt), by name. */
const RIDE_SOUND = /^public\/sfx\/(tick|go|up|down|finish)\.mp3$/;

export interface CueFile {
  /** File name inside the cue-sheets folder. */
  name: string;
  /** Parsed JSON (or undefined when it does not parse). */
  raw: unknown;
}

export interface CueCheckInput {
  files: readonly CueFile[];
  /** Every Experience's music hints, by Experience id. */
  hints: Readonly<Record<string, readonly MusicHint[]>>;
  /** Every path in the repository (to find media files). */
  paths: readonly string[];
}

export interface CueCheckResult {
  errors: string[];
  warnings: string[];
  /** Sheets that passed the schema. */
  sheets: number;
}

/** "Eric Prydz", "Pjanoo" -> "eric-prydz-pjanoo". */
export function sheetSlug(s: Pick<CueSheet, 'artist' | 'title'>): string {
  return `${s.artist}-${s.title}`
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Distance of `t` to the nearest point of `origin + k * step`. */
const offGrid = (t: number, origin: number, step: number): number =>
  Math.abs(t - (origin + Math.round((t - origin) / step) * step));

const r2 = (v: number): string => v.toFixed(2);

function gridIssues(sheet: CueSheet, where: string, out: CueCheckResult): void {
  const beat = 60 / sheet.bpm;
  const bar = beat * sheet.beatsPerBar;
  if (sheet.downbeatSec >= bar * DOWNBEAT_MAX_BARS) {
    out.errors.push(
      `${where}: the first bar line at ${sheet.downbeatSec} s is later than ${DOWNBEAT_MAX_BARS} bars`,
    );
  }
  for (const s of sheet.sections) {
    // the song's very start is a part start whatever the grid says
    if (s.t === 0) continue;
    const name = `${s.kind}${s.id ? ` (${s.id})` : ''} at ${s.t} s`;
    const offBeat = offGrid(s.t, sheet.downbeatSec, beat);
    if (offBeat > GRID_TOL_SEC) {
      out.errors.push(`${where}: ${name} is ${r2(offBeat)} s off the beat grid`);
    } else if (offGrid(s.t, sheet.downbeatSec, bar) > GRID_TOL_SEC) {
      out.warnings.push(`${where}: ${name} is on a beat but not on a bar line`);
    }
  }
  for (const e of sheet.events ?? []) {
    const offBeat = offGrid(e.t, sheet.downbeatSec, beat);
    if (offBeat > GRID_TOL_SEC) {
      out.warnings.push(`${where}: event ${e.kind} at ${e.t} s is ${r2(offBeat)} s off the beat`);
    }
  }
}

/** Every song a hint can play: its queue and its reserve songs. */
function hintSongs(h: MusicHint): QueueItem[] {
  return [...hintQueue(h), ...(h.alternatives ?? [])];
}

export function checkCueSheets(input: CueCheckInput): CueCheckResult {
  const out: CueCheckResult = { errors: [], warnings: [], sheets: 0 };
  const sheets: { name: string; sheet: CueSheet }[] = [];
  for (const f of input.files) {
    if (!f.name.endsWith('.json')) {
      out.errors.push(`cue-sheets/${f.name}: only .json cue sheets belong here`);
      continue;
    }
    const r = cueSheetSchema.safeParse(f.raw);
    if (!r.success) {
      const issues = r.error.issues.map((i) => `${i.path.join('.') || '(sheet)'}: ${i.message}`);
      out.errors.push(`${f.name}: ${issues.join('; ')}`);
      continue;
    }
    const sheet = r.data;
    const slug = `${sheetSlug(sheet)}.json`;
    if (f.name !== slug) out.errors.push(`${f.name}: name the file ${slug}`);
    gridIssues(sheet, f.name, out);
    sheets.push({ name: f.name, sheet });
  }
  out.sheets = sheets.length;

  const keys = new Map<string, string>();
  for (const { name, sheet } of sheets) {
    const key = `${sheet.artist}|${sheet.title}`.toLowerCase();
    const twin = keys.get(key);
    if (twin) out.errors.push(`${name}: the same song as ${twin}`);
    keys.set(key, name);
  }

  const all = Object.entries(input.hints).flatMap(([exp, hs]) => hs.map((h) => ({ exp, h })));
  const allSheets = sheets.map((x) => x.sheet);
  for (const { name, sheet } of sheets) {
    const songs = all.flatMap(({ h }) => hintSongs(h)).filter((s) => findCueSheet([sheet], s));
    if (songs.length === 0) {
      out.warnings.push(`${name}: no Experience plays this song`);
      continue;
    }
    // A remix or cover can share the song's name but not its uploads: only the versions that play
    // one of the sheet's uploads must agree with it.
    const same = songs.filter((s) =>
      sheet.recordings.some((r) => s.youtube?.some((y) => y.id === r.id)),
    );
    for (const rec of sheet.recordings) {
      const withIt = same.filter((s) => s.youtube?.some((y) => y.id === rec.id));
      if (withIt.length === 0) {
        out.errors.push(`${name}: upload ${rec.id} is not among the song's YouTube uploads`);
      }
      for (const song of withIt) {
        const upload = song.youtube?.find((y) => y.id === rec.id);
        const len = upload?.durationSec ?? song.durationSec;
        if (len !== undefined && Math.abs(len - rec.durationSec) > LENGTH_TOL_SEC) {
          out.errors.push(
            `${name}: upload ${rec.id} is ${rec.durationSec} s on the sheet but ${len} s in the hints`,
          );
        }
      }
    }
    const tempos = new Set(same.flatMap((s) => (s.bpm === undefined ? [] : [s.bpm])));
    for (const bpm of tempos) {
      if (Math.abs(bpm - sheet.bpm) > BPM_TOL) {
        out.errors.push(`${name}: tempo ${sheet.bpm} but the hints say ${bpm}`);
      }
    }
  }

  for (const { exp, h } of all) {
    if (!h.anchor) continue;
    const where = `${exp} slot ${h.slot} (${h.title})`;
    const sheet = findCueSheet(allSheets, h);
    if (!sheet) {
      out.errors.push(`${where}: anchored to "${h.anchor.section}" but the song has no cue sheet`);
    } else if (!sheet.sections.some((s) => s.id === h.anchor?.section)) {
      out.errors.push(`${where}: the sheet has no part "${h.anchor.section}"`);
    }
  }

  for (const p of input.paths) {
    if (MEDIA_EXT.test(p) && !COACH_VOICE.test(p) && !RIDE_SOUND.test(p))
      out.errors.push(`${p}: audio or video files never go in the repository`);
  }
  return out;
}
