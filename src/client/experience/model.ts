import { flattenWorkout, type Segment } from '../../domain/segments';
import { indexSongBlocks, type SongSlot, type Workout } from '../../domain/workout';
import type { EffortTable } from '../../domain/effort';
import {
  EXPERIENCE_LEVELS,
  songStartsSec,
  type Experience,
  type ExperienceLevel,
} from '../../domain/experience';
import { intensityEffort } from '../editor/model';

export type LevelFilter = 'all' | ExperienceLevel;

export function matchesLevel(e: Experience, f: LevelFilter): boolean {
  return f === 'all' || e.level === f;
}

/** m:ss, so the rows add up to the class length (no rounding to whole minutes). */
export function formatSongTime(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const s = total % 60;
  return `${Math.floor(total / 60)}:${s < 10 ? '0' : ''}${s}`;
}

export interface ScenarioRow {
  id: string;
  time: string;
  /** Visual chapter (look id) in force during this slot. */
  look?: string;
  /** Suggested song for the slot, when the experience names one. */
  title?: string;
  artist?: string;
  /** Lowest and highest effort level (1..10) in the slot. */
  minEffort: number;
  maxEffort: number;
  /** First coach cue in the slot (raw content text, may be an `@key` token). */
  cue?: string;
}

/** Lowest and highest effort level of the top-level blocks of a slot (repeats expanded once). */
export function slotEffortRange(
  w: Workout,
  song: SongSlot,
  table: EffortTable,
  index = indexSongBlocks(w),
): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  const take = (n: number): void => {
    min = Math.min(min, n);
    max = Math.max(max, n);
  };
  for (const b of index.blocksOf(song)) {
    for (const leaf of b.kind === 'repeat' ? b.blocks : [b]) {
      if (leaf.kind === 'steady') take(intensityEffort(leaf.intensity, table));
      else {
        take(intensityEffort(leaf.from, table));
        take(intensityEffort(leaf.to, table));
      }
    }
  }
  return min === Infinity ? { min: 0, max: 0 } : { min, max };
}

/** Song slots of the experience: length as m:ss, chapter, suggested song and effort range. */
export function scenarioRows(
  w: Workout,
  e: Experience,
  table: EffortTable,
  index = indexSongBlocks(w),
): ScenarioRow[] {
  const chapters = e.worldTheme.chapters ?? [];
  return (w.songs ?? []).map((s, i) => {
    const hint = e.musicHints?.find((h) => h.slot === i);
    const { min, max } = slotEffortRange(w, s, table, index);
    return {
      id: s.id,
      time: formatSongTime(index.durationSec(s)),
      look: chapters.filter((c) => c.atPin <= i).at(-1)?.look,
      title: hint?.title,
      artist: hint?.artist,
      minEffort: min,
      maxEffort: max,
      cue: slotCue(w, s, index),
    };
  });
}

/** Lowest and highest effort (1-10) of the ride, for the card; undefined for an empty workout. */
export function effortRange(
  w: Workout,
  table?: EffortTable,
): { min: number; max: number } | undefined {
  return segmentEffortRange(flattenWorkout(w, table));
}

function segmentEffortRange(
  segments: readonly Segment[],
): { min: number; max: number } | undefined {
  let min = Infinity;
  let max = -Infinity;
  for (const s of segments) {
    min = Math.min(min, s.effortStart, s.effortEnd);
    max = Math.max(max, s.effortStart, s.effortEnd);
  }
  return segments.length ? { min, max } : undefined;
}

/** Rides of one world shown as a single card: the variants differ in length and difficulty. */
export interface ExperienceSeries {
  /** Theme id for a series; the experience id for a ride that stands alone. */
  key: string;
  /** The theme the variants share; undefined for a ride on its own. */
  theme?: Experience['worldTheme']['theme'];
  /** Shortest first, easier before harder at the same length. */
  variants: Experience[];
}

/**
 * Groups the catalogue by world. The abstract look is no world to speak of, so each of those
 * rides stays its own card; the order of the first appearance is kept.
 */
export function groupSeries(list: readonly Experience[]): ExperienceSeries[] {
  const out: ExperienceSeries[] = [];
  const byTheme = new Map<string, ExperienceSeries>();
  for (const e of list) {
    const theme = e.worldTheme.theme;
    if (theme === 'abstract') {
      out.push({ key: e.id, variants: [e] });
      continue;
    }
    let group = byTheme.get(theme);
    if (!group) {
      group = { key: theme, theme, variants: [] };
      byTheme.set(theme, group);
      out.push(group);
    }
    group.variants.push(e);
  }
  const rank = (l: ExperienceLevel): number => EXPERIENCE_LEVELS.indexOf(l);
  for (const g of out) {
    g.variants.sort((a, b) => a.lengthMin - b.lengthMin || rank(a.level) - rank(b.level));
  }
  return out;
}

/**
 * Short name of a variant inside its series: the title without the series name ("Neon Grid Light
 * 45" -> "Light 45"); a bare number gets "min" ("Neon Grid 30" -> "30 min"). A title that does not
 * start with the series name is kept whole.
 */
export function variantLabel(title: string, seriesTitle: string, minLabel = 'min'): string {
  const rest = title.startsWith(seriesTitle) ? title.slice(seriesTitle.length).trim() : title;
  if (rest === '') return title;
  return /^\d+$/.test(rest) ? `${rest} ${minLabel}` : rest;
}

/** The variant to open on: the first that fits the level filter, else the first. */
export function defaultVariant(series: ExperienceSeries, f: LevelFilter): Experience {
  return series.variants.find((e) => matchesLevel(e, f)) ?? series.variants[0]!;
}

/** First coach cue of the top-level blocks of a slot (repeats looked into), if any. */
export function slotCue(
  w: Workout,
  song: SongSlot,
  index = indexSongBlocks(w),
): string | undefined {
  for (const b of index.blocksOf(song)) {
    for (const leaf of b.kind === 'repeat' ? b.blocks : [b]) {
      if (leaf.cue) return leaf.cue;
    }
  }
  return undefined;
}

/** A scenario that is announced but not ridable yet (shown dimmed in the catalogue). */
export interface SoonScenario {
  id: string;
  lengthMin: number;
  /** Highest effort (1..10). */
  peak: number;
  /** Shape of the door and look of the picture behind it. */
  art: 'dawn' | 'storm' | 'city';
}

/** One chapter of a ride, as the chapter screen shows it before the start. */
export interface ChapterCard {
  /** Scene of the chapter; undefined for a ride without a theme (one chapter per song then). */
  look?: string;
  startSec: number;
  durationSec: number;
  /** Songs of the script, in order: "Artist – Title". */
  songs: string[];
  minEffort: number;
  maxEffort: number;
  /** Blocks of the chapter, for its part of the effort profile. */
  segments: Segment[];
}

/** The song as people say it: no "(Remastered 2019)" and the like. */
export const songName = (title: string): string =>
  title.replace(/\s*[([-]\s*(\d{4}\s+)?remaster(ed)?(\s+\d{4})?\s*[)\]]?\s*$/i, '');

/** The chapters of a ride with their songs, length and effort (chapter = scene of the theme). */
export function chapterCards(w: Workout, e: Experience, table: EffortTable): ChapterCard[] {
  const slots = w.songs ?? [];
  const index = indexSongBlocks(w);
  const starts = songStartsSec(w, index);
  const rows = scenarioRows(w, e, table, index);
  const segments = flattenWorkout(w, table);
  const last = segments.at(-1);
  const total = last ? last.startSec + last.durationSec : 0;
  const themed = (e.worldTheme.chapters ?? []).filter((c) => c.atPin < slots.length);
  const cuts: { atPin: number; look?: string }[] =
    themed.length > 0 ? themed : slots.map((_, i) => ({ atPin: i }));
  let cursor = 0;
  return cuts.map((c, i) => {
    // the first scene shows from the first second, whatever song it is pinned to
    const from = i === 0 ? 0 : c.atPin;
    const to = cuts[i + 1]?.atPin ?? slots.length;
    const startSec = starts[from] ?? 0;
    const endSec = starts[to] ?? total;
    // Validated cuts are in order, so each segment belongs to at most one chapter.
    const first = cursor;
    while (cursor < segments.length && segments[cursor]!.startSec < endSec) cursor++;
    const own = segments.slice(first, cursor);
    const range = segmentEffortRange(own);
    return {
      ...(c.look !== undefined ? { look: c.look } : {}),
      startSec,
      durationSec: endSec - startSec,
      songs: rows
        .slice(from, to)
        .flatMap((r) =>
          r.title ? [r.artist ? `${r.artist} – ${songName(r.title)}` : songName(r.title)] : [],
        ),
      minEffort: range?.min ?? 0,
      maxEffort: range?.max ?? 0,
      segments: own,
    };
  });
}
