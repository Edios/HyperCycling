import { describe, expect, it } from 'vitest';
import { builtinExperiences, getWorkout } from '../client/data/builtin';
import { withUserMusic } from '../client/experience/musicMatch';
import { resolveChapters } from '../domain/experience';
import { musicClockAt } from '../domain/music-clock';
import { musicAt } from '../domain/music-schedule';
import { flattenWorkout } from '../domain/segments';
import { effectiveMusicCues } from '../domain/workout';

/**
 * Scene Kit content: every moment's block is in its Experience and inside its chapter, and a
 * moment that names both a song part and a block meets the same second either way (the part is
 * heard exactly when the block starts, as the slot anchors promise).
 */
describe('Scene Kit moments of the built-in Experiences', () => {
  for (const e of builtinExperiences) {
    const base = getWorkout(e.workoutRef.id)!;
    const chapters = resolveChapters(e, base);
    const moments = chapters.flatMap((c, i) =>
      (c.moments ?? []).map((m) => ({ m, start: c.startSec, end: chapters[i + 1]?.startSec })),
    );
    if (moments.length === 0) continue;

    it(`${e.id}: blocks exist and sit inside their chapter`, () => {
      const segments = flattenWorkout(base);
      for (const { m, start, end } of moments) {
        if (!m.block) continue;
        const seg = segments.find((s) => s.blockId === m.block);
        expect(seg, m.block).toBeDefined();
        expect(seg!.startSec, m.block).toBeGreaterThanOrEqual(start);
        if (end !== undefined) expect(seg!.startSec, m.block).toBeLessThan(end);
      }
    });

    it(`${e.id}: a part and its block meet on the same second`, () => {
      const w = withUserMusic(base, e, {}, { source: 'youtube', spotifyUsable: false });
      const segments = flattenWorkout(w);
      const cues = effectiveMusicCues(w);
      for (const { m } of moments) {
        if (!m.part || !m.block) continue;
        const seg = segments.find((s) => s.blockId === m.block)!;
        // a moment later than the block start by under a beat still meets it
        const now = musicAt({
          segments,
          cues,
          fallback: w.fallbackPlaylist,
          tSec: seg.startSec + 0.3,
        });
        expect(now?.track.choreo, m.block).toBeDefined();
        const clock = musicClockAt(now!.track.choreo!, now!.offsetSec);
        expect({ part: clock.section, nth: clock.sectionNth }, m.block).toEqual({
          part: m.part,
          nth: m.nth ?? 1,
        });
        expect(clock.sectionSec, m.block).toBeLessThan(1);
      }
    });
  }
});
