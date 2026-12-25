import type { EffortTable } from '../../domain/effort';
import { resolveChapters, type Experience } from '../../domain/experience';
import { flattenWorkout, segmentAt, type Segment } from '../../domain/segments';
import type { EngineState } from '../../domain/session-engine';
import type { Workout } from '../../domain/workout';
import type { FrameInput, WorldTheme } from '../world/world';
import type { WorldId } from '../world/worlds';
import { chapterCards, type ChapterCard } from './model';

/** A short piece of a ride: which scene, from which second and for how long. */
export interface Shot {
  look: string;
  fromSec: number;
  lengthSec: number;
}

/** Everything a clip needs to draw a ride that nobody is riding. */
export interface ClipFeed {
  world: WorldId;
  segments: Segment[];
  theme: WorldTheme;
  table: EffortTable;
  chapters: ChapterCard[];
}

/** undefined = this ride has no world of its own (an abstract theme): stills only. */
export function clipFeed(e: Experience, w: Workout, table: EffortTable): ClipFeed | undefined {
  if (e.worldTheme.theme === 'abstract') return undefined;
  return {
    world: e.worldTheme.theme === 'desert' ? 'desert' : 'scenes',
    segments: flattenWorkout(w, table),
    // The plain scenes, as a ride shows them: no flagged Scene Kit moments that a jump would replay.
    theme: {
      id: e.worldTheme.theme,
      chapters: resolveChapters(e, w).map((c) => ({ startSec: c.startSec, look: c.look })),
    },
    table,
    chapters: chapterCards(w, e, table),
  };
}

/** Kept clear at both ends of a chapter: the change of scene washes over the picture there. */
const EDGE_SEC = 8;

/** The strongest moment of a chapter: early in its hardest block. */
export function chapterShot(c: ChapterCard, lengthSec: number): Shot | undefined {
  if (c.look === undefined) return undefined;
  const peak = c.segments.reduce<Segment | undefined>(
    (best, s) =>
      !best || Math.max(s.effortStart, s.effortEnd) > Math.max(best.effortStart, best.effortEnd)
        ? s
        : best,
    undefined,
  );
  const first = c.startSec + EDGE_SEC;
  const last = Math.max(first, c.startSec + c.durationSec - EDGE_SEC - lengthSec);
  const want = peak ? peak.startSec + 4 : first;
  return { look: c.look, fromSec: Math.min(last, Math.max(first, want)), lengthSec };
}

/** Shots of the named scenes, in that order; scenes the ride does not have are left out. */
export function lookShots(feed: ClipFeed, looks: readonly string[], lengthSec: number): Shot[] {
  return looks.flatMap((look) => {
    const c = feed.chapters.find((x) => x.look === look);
    const shot = c && chapterShot(c, lengthSec);
    return shot ? [shot] : [];
  });
}

/** What the world engine reads for one frame, at a workout second. */
export function clipFrame(feed: ClipFeed, sec: number): FrameInput {
  const i = segmentAt(feed.segments, sec);
  const s = feed.segments[i];
  const inSegment = s ? sec - s.startSec : 0;
  const state: EngineState = {
    status: 'running',
    segmentIndex: i,
    workoutElapsedSec: sec,
    segmentElapsedSec: inSegment,
    segmentRemainingSec: s ? s.durationSec - inSegment : 0,
  };
  return { segments: feed.segments, state, table: feed.table, theme: feed.theme };
}
