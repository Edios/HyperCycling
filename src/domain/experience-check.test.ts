import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import pustyniaDirector from '../content/director/pustynia-30.json';
import pustyniaExperience from '../content/experiences/pustynia-30.json';
import pustyniaWorkout from '../content/workouts/class-pustynia-30.json';
import { checkRide, type RideReport } from './experience-check';

const DIR = new URL('../../.claude/skills/experience-studio/examples/two-gates/', import.meta.url);

/* The example is data that every test breaks in its own way, so it is read loosely. */
/* eslint-disable @typescript-eslint/no-explicit-any */
const load = (): { workout: any; experience: any; director: any } => {
  const read = (name: string): any => JSON.parse(readFileSync(new URL(name, DIR), 'utf8'));
  return {
    workout: read('workout.json'),
    experience: read('experience.json'),
    director: read('director.json'),
  };
};
type Files = ReturnType<typeof load>;
/* eslint-enable @typescript-eslint/no-explicit-any */

const broken = (change: (f: Files) => void): RideReport => {
  const f = load();
  change(f);
  return checkRide(f);
};

describe('checkRide', () => {
  it('passes the example of the Experience Studio skill, a three minute demo', () => {
    const r = checkRide(load());
    expect(r).toMatchObject({ errors: [], warnings: [], demo: true, totalSec: 180 });
    expect(r.demoNotes.join('\n')).toMatch(/length 30 min[^]*warmup-short[^]*cooldown-short/);
  });

  it('passes a whole ride that is in the app', () => {
    const r = checkRide({
      workout: pustyniaWorkout,
      experience: pustyniaExperience,
      director: pustyniaDirector,
    });
    expect(r).toMatchObject({ errors: [], demo: false, demoNotes: [] });
  });

  it('names the file and the field that the schema refuses', () => {
    const r = broken((f) => {
      f.director.scenes[0].drop = 150; // a field of the older demo format
      f.workout.blocks[0].durationSec = 1.5;
    });
    expect(r.errors.join('\n')).toMatch(/workout: blocks\.0\.durationSec[^]*director: scenes\.0/);
  });

  const cases: [string, (f: Files) => void, RegExp][] = [
    ['another workout', (f) => (f.experience.workoutRef.id = 'x'), /workoutRef is x/],
    ['another experience', (f) => (f.director.experience = 'x'), /experience is x/],
    [
      'a world without a director',
      (f) => (f.experience.worldTheme.theme = 'neon-grid'),
      /only the desert/,
    ],
    ['a ride every rider would see', (f) => delete f.experience.preview, /preview flag/],
    [
      'a recording in the workout',
      (f) =>
        (f.workout.songs[0].track = { provider: 'youtube', id: 'x', title: 'x', startAtSec: 0 }),
      /no recordings/,
    ],
    [
      'a chapter past the last song',
      (f) => f.experience.worldTheme.chapters.push({ atPin: 9, look: 'dawn' }),
      /past the last song/,
    ],
    ['an unknown block', (f) => (f.director.scenes[1].announce[0].block = 'x'), /unknown block x/],
    [
      'other looks than the chapters',
      (f) => (f.director.scenes[0].look = 'storm'),
      /differ from chapters/,
    ],
    ['an unknown look', (f) => (f.director.scenes[0].look = 'forest'), /unknown look forest/],
    [
      'a gate where none is drawn',
      (f) => (f.director.scenes[1].announce[0].as = 'gate'),
      /drawn only in the canyon/,
    ],
    ['a tempo outside the slot', (f) => (f.director.scenes[0].bpm = 120), /outside the slot/],
    ['a silent change of effort', (f) => f.director.scenes[1].cues.shift(), /tg-2-2: no coach/],
    [
      'texts on top of each other',
      (f) =>
        f.director.scenes[0].cues.splice(1, 0, { at: { sec: 5 }, text: { pl: 'Raz', en: 'One' } }),
      /too close/,
    ],
    ['a hard end', (f) => (f.workout.blocks.at(-1).intensity.effort = 6), /ends easy/],
    [
      'a long all-out effort',
      (f) => Object.assign(f.workout.blocks[8], { durationSec: 36, intensity: { effort: 10 } }),
      /effort 10 for 36 s/,
    ],
    ['legs too slow', (f) => (f.workout.blocks[0].rpm = 40), /rpm-low/],
    [
      'a sudden camera',
      (f) => (f.director.scenes[0].camera[1] = { at: '3', bars: 0.5, height: -2 }),
      /height changes too fast/,
    ],
    [
      'a sudden roll',
      (f) => (f.director.scenes[0].camera[1] = { at: '3', bars: 0.5, height: 7, roll: 8 }),
      /roll changes too fast/,
    ],
    [
      'a sudden zoom',
      (f) => (f.director.scenes[0].camera[1] = { at: '3', bars: 0.5, height: 7, fov: 14 }),
      /fov changes too fast/,
    ],
  ];
  it.each(cases)('refuses %s', (_name, change, message) => {
    expect(broken(change).errors.join('\n')).toMatch(message);
  });

  it('warns about a long quiet stretch and legs off the beat', () => {
    const r = broken((f) => {
      f.director.scenes[3].camera = [];
      f.director.scenes[3].speed = [{ at: '1', to: 20 }];
      for (const b of f.workout.blocks.slice(0, 2)) b.rpm = 100;
    });
    expect(r.errors).toEqual([]);
    expect(r.warnings.join('\n')).toMatch(/first-light: legs are off[^]*nothing new on screen/);
  });
});
