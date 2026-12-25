import { describe, expect, it } from 'vitest';
import type { Workout } from '../../domain/workout';
import { DEFAULT_EFFORT_TABLE } from '../../domain/effort';
import { builtinExperiences, builtinWorkouts } from '../data/builtin';
import { en } from '../i18n/en';
import { pl } from '../i18n/pl';
import { chapterShot, clipFeed, clipFrame, lookShots } from './clip-feed';
import { COMING_SOON } from './coming-soon';
import { doorClip, doorOf, doorPoints, doors, stageClip } from './doors';
import { chapterCards, slotCue, songName } from './model';
import { stillOf } from './stills';
import { visibleExperiences } from './visible';

const ride = (id: string) => {
  const e = builtinExperiences.find((x) => x.id === id)!;
  return { e, w: builtinWorkouts.find((x) => x.id === e.workoutRef.id) as Workout };
};
const table = DEFAULT_EFFORT_TABLE;

describe('doors', () => {
  it('is one door per world, then the ones in the making; a flagged world stays hidden', () => {
    const list = doors(visibleExperiences(), COMING_SOON);
    expect(list.map((d) => `${d.kind}:${d.id}`)).toEqual([
      'world:neon-grid',
      'soon:dawn',
      'soon:storm',
      'soon:city',
    ]);
    expect(doors(builtinExperiences, []).map((d) => d.id)).toEqual(['neon-grid', 'desert']);
  });

  it('gives every door its own outline, the same one for the frame and for the clip', () => {
    const shapes = [...doors(builtinExperiences, COMING_SOON)].map((d) => d.shape);
    expect(new Set(shapes).size).toBe(shapes.length);
    expect(doorPoints('trapezoid')).toBe('0,100 21,0 79,0 100,100');
    expect(doorClip('trapezoid')).toBe('polygon(0% 100%, 21% 0%, 79% 0%, 100% 100%)');
  });

  it('opens point by point, so CSS can animate it', () => {
    const count = (s: string): number => s.split('calc(var(--dx)').length;
    for (const shape of ['arch', 'octagon', 'round', 'trapezoid', 'plain'] as const) {
      expect(count(stageClip(shape, true))).toBe(count(stageClip(shape, false)));
    }
  });
});

describe('scenes', () => {
  it('every scene of every ride has a picture, a name and a line in both languages', () => {
    const looks = new Set(
      builtinExperiences.flatMap((e) => {
        const { w } = ride(e.id);
        const door = doorOf(e);
        return [
          ...chapterCards(w, e, table).flatMap((c) => (c.look ? [c.look] : [])),
          ...door.front,
          ...(door.outside ? [door.outside] : []),
        ];
      }),
    );
    expect(looks.size).toBeGreaterThanOrEqual(15);
    for (const look of looks) {
      expect(stillOf(look), look).toBeTruthy();
      for (const m of [en, pl]) {
        expect(m.experience.looks, look).toHaveProperty([look]);
        expect(m.experience.lookLines, look).toHaveProperty([look]);
      }
    }
  });
});

describe('chapterCards', () => {
  it('covers the whole ride, with songs and effort per chapter', () => {
    const { e, w } = ride('neon-grid-30');
    const cards = chapterCards(w, e, table);
    expect(cards.map((c) => c.look)).toEqual([
      'grid-wake',
      'light-lanes',
      'summit-scan',
      'overdrive',
      'afterglow',
    ]);
    expect(cards.reduce((n, c) => n + c.durationSec, 0)).toBe(30 * 60);
    expect(cards.reduce((n, c) => n + c.songs.length, 0)).toBe(w.songs!.length);
    expect(cards[0]!.songs).toEqual(['Kavinsky – Nightcall']);
    expect(Math.max(...cards.map((c) => c.maxEffort))).toBe(9);
  });

  it('leaves the edition out of a song name', () => {
    expect(songName('Song (Remastered 2011)')).toBe('Song');
    expect(songName('Song (Part II)')).toBe('Song (Part II)');
  });
});

describe('slotCue', () => {
  const { w } = ride('neon-grid-30');

  it('is the first coach cue of the song slot', () => {
    expect(slotCue(w, w.songs![0]!)).toBe('@ngWelcome');
  });

  it('is undefined for a slot whose blocks are gone', () => {
    expect(slotCue(w, { ...w.songs![0]!, firstBlockId: 'nope' })).toBeUndefined();
  });
});

describe('clip feed', () => {
  it('shows each chapter inside that chapter', () => {
    for (const e of builtinExperiences) {
      const feed = clipFeed(e, ride(e.id).w, table)!;
      expect(feed.world).toBe(e.worldTheme.theme === 'desert' ? 'desert' : 'scenes');
      for (const c of feed.chapters) {
        const shot = chapterShot(c, 20)!;
        expect(shot.look).toBe(c.look);
        expect(shot.fromSec).toBeGreaterThanOrEqual(c.startSec);
        expect(shot.fromSec + shot.lengthSec).toBeLessThanOrEqual(c.startSec + c.durationSec);
      }
    }
  });

  it('has the front scenes of the door, and a running ride at that second', () => {
    const { e, w } = ride('neon-grid-45');
    const feed = clipFeed(e, w, table)!;
    const looks = doorOf(e).front;
    const shots = lookShots(feed, [...looks, 'nowhere'], 6);
    expect(shots.map((s) => s.look)).toEqual(looks);
    const { state, segments } = clipFrame(feed, shots[0]!.fromSec);
    expect(state.status).toBe('running');
    expect(state.workoutElapsedSec).toBe(shots[0]!.fromSec);
    expect(segments[state.segmentIndex]!.startSec).toBeLessThanOrEqual(shots[0]!.fromSec);
  });

  it('is absent for a ride with no world of its own', () => {
    const { e, w } = ride('neon-grid-30');
    const abstract = { ...e, worldTheme: { ...e.worldTheme, theme: 'abstract' as const } };
    expect(clipFeed(abstract, w, table)).toBeUndefined();
  });
});
