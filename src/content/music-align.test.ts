import { describe, expect, it } from 'vitest';
import { builtinExperiences, getWorkout } from '../client/data/builtin';
import { withUserMusic } from '../client/experience/musicMatch';
import { alignRows, alignSummary } from '../domain/music-align';
import { flattenWorkout } from '../domain/segments';
import { effectiveMusicCues } from '../domain/workout';

/** The music alignment report (`npm run music:align`) on the ride Neon Grid 30 really plays. */
describe('music alignment of Neon Grid 30', () => {
  const e = builtinExperiences.find((x) => x.id === 'neon-grid-30')!;
  const w = withUserMusic(
    getWorkout(e.workoutRef.id)!,
    e,
    {},
    {
      source: 'youtube',
      spotifyUsable: false,
    },
  );
  const input = {
    segments: flattenWorkout(w),
    cues: effectiveMusicCues(w),
    fallback: w.fallbackPlaylist,
  };
  const rows = alignRows(input);

  it('the two anchored moves land on the bar line with their drop and chorus', () => {
    for (const [id, kind] of [
      ['ng9-c', 'drop'],
      ['ng10-s2', 'chorus'],
    ] as const) {
      const r = rows.find((x) => x.blockId === id);
      expect(r, id).toMatchObject({ verdict: 'bar', peak: { kind } });
      expect(Math.abs(r!.peak!.deltaSec), id).toBeLessThanOrEqual(0.12);
    }
  });

  it('every move rides a song with a sheet and the summary counts them', () => {
    const s = alignSummary(input, rows);
    expect(s.moves).toBeGreaterThan(0);
    expect(s.movesWithGrid).toBe(s.moves);
    expect(s.onBar + s.onBeat + s.off).toBe(s.movesWithGrid);
    expect(s.movesOnPeak).toBeGreaterThanOrEqual(2);
  });
});
