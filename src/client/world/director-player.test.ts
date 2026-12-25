import { describe, expect, it } from 'vitest';
import { compileDirector, type DirectorScript } from '../../domain/director';
import type { MusicClock } from '../../domain/music-clock';
import type { Segment } from '../../domain/segments';
import type { SongSlot } from '../../domain/workout';
import {
  beatOffset,
  createDirectorPlayer,
  createFrameClock,
  createRoadFollower,
} from './director-player';

const FRAME = 1000 / 60;

const segments = [
  { blockId: 'a', startSec: 0, durationSec: 40, effortStart: 3 },
  { blockId: 'b', startSec: 40, durationSec: 40, effortStart: 8 },
] as Segment[];
const script: DirectorScript = {
  format: 'hc-director/1',
  experience: 'x',
  scenes: [
    {
      id: 'one',
      slot: 0,
      look: 'canyon',
      bpm: 120,
      speed: [
        { at: '1', to: 20 },
        { at: { block: 'b' }, to: 42 },
      ],
      camera: [{ at: '3', bars: 4, height: 6, roll: 5 }],
      announce: [{ block: 'b', as: 'gate', leadBars: 8 }],
    },
  ],
};
const songs = [{ id: 's', firstBlockId: 'a', lastBlockId: 'b' }] as SongSlot[];
const { plan } = compileDirector(script, { songs }, segments);

const music = (songSec: number, bpm = 120): MusicClock => {
  const pos = (songSec * bpm) / 60;
  const beat = Math.floor(pos);
  return {
    bpm,
    beatsPerBar: 4,
    songSec,
    beat,
    beatPhase: pos - beat,
    bar: Math.floor(beat / 4),
    beatInBar: beat % 4,
    sectionIndex: -1,
    sectionSec: 0,
    sectionNth: 0,
  };
};

describe('frame clock', () => {
  it('runs evenly on frames while the time it follows comes in coarse steps', () => {
    const clock = createFrameClock();
    let last = clock.step(0, 0, true);
    for (let i = 1; i < 60 * 20; i++) {
      const real = (i * FRAME) / 1000;
      const t = clock.step(Math.floor(real / 0.05) * 0.05, i * FRAME, true);
      const step = t - last;
      expect(step).toBeGreaterThan((FRAME / 1000) * 0.95);
      expect(step).toBeLessThan((FRAME / 1000) * 1.05);
      expect(Math.abs(t - real)).toBeLessThan(0.08);
      last = t;
    }
  });

  it('jumps with a skipped block and stands with a paused ride', () => {
    const clock = createFrameClock();
    clock.step(10, 0, true);
    expect(clock.step(10.016, FRAME, true)).toBeCloseTo(10.016, 2);
    expect(clock.step(90, 2 * FRAME, true)).toBe(90);
    for (let i = 3; i < 100; i++) expect(clock.step(90.01, i * FRAME, false)).toBe(90.01);
  });

  it('stands when the time stops without a pause being told', () => {
    const clock = createFrameClock();
    let t = 0;
    for (let i = 0; i < 120; i++) t = clock.step(5, i * FRAME, true);
    expect(t).toBe(5);
  });
});

describe('beat of the song', () => {
  const scene = plan.scenes[0]!;

  it('shifts to the nearest heard beat, at most half a beat', () => {
    expect(beatOffset(scene, 10, undefined)).toBe(0);
    expect(beatOffset(scene, 10, music(33.1))).toBeCloseTo(0.1);
    expect(beatOffset(scene, 10, music(32.9))).toBeCloseTo(-0.1);
    for (let s = 0; s < 3; s += 0.07) {
      expect(Math.abs(beatOffset(scene, 10, music(s)))).toBeLessThanOrEqual(0.25 + 1e-9);
    }
  });

  it('ignores another song than the scene was written for', () => {
    expect(beatOffset(scene, 10, music(33.1, 128))).toBe(0);
  });

  it('gets there gradually: the picture never jumps when the beat becomes known', () => {
    const player = createDirectorPlayer();
    let last = 0;
    for (let i = 0; i < 60 * 12; i++) {
      const t = (i * FRAME) / 1000;
      const song = i > 60 ? music(t + 20.2) : undefined;
      const now = player.step(plan, { rideSec: t, running: true, music: song }, i * FRAME).timeSec;
      if (i > 0) expect(now - last).toBeLessThan((FRAME / 1000) * 1.1);
      last = now;
    }
    expect(last - (60 * 12 - 1) * (FRAME / 1000)).toBeCloseTo(0.2, 1);
  });
});

describe('director player and the road', () => {
  it('gives the shot, the speed and the announced effort of the moment', () => {
    const player = createDirectorPlayer();
    const f = player.step(plan, { rideSec: 30, running: true }, 0);
    expect(f.shot).toMatchObject({ height: 6, roll: 5 });
    expect(f.speed).toBeCloseTo(20);
    expect(f.announce).toMatchObject({ kind: 'gate', effort: 8 });
    expect(f.announceDistance - f.distance).toBeCloseTo(208, -1); // 20 a second, then the ease in
    // one object for the whole ride
    expect(player.step(plan, { rideSec: 30, running: true }, FRAME)).toBe(f);
  });

  it('reaches the gate when the effort starts, also after a pause on the way', () => {
    const player = createDirectorPlayer();
    const follower = createRoadFollower();
    let ride = 0;
    let speed = 0;
    let dist = 500; // a world that was already on the road
    let gate: number | undefined;
    for (let i = 0; ride < 40; i++) {
      const running = i < 1700 || i > 2000; // 5 s pause at about 28 s
      if (running) ride += FRAME / 1000;
      const f = player.step(plan, { rideSec: ride, running }, i * FRAME);
      speed = follower.step(f, FRAME / 1000, speed, dist);
      dist += (speed * FRAME) / 1000;
      if (i === 1999) expect(speed).toBeLessThan(0.1);
      if (f.announce) {
        const place = follower.placeOf(f.announceDistance);
        gate ??= place;
        expect(place).toBeCloseTo(gate); // it stands still on the road
      }
    }
    expect(gate).toBeDefined();
    // within a tenth of a second of riding
    expect(Math.abs(dist - gate!)).toBeLessThan(3);
  });

  it('takes a new starting point after a skipped block instead of racing after it', () => {
    const player = createDirectorPlayer();
    const follower = createRoadFollower();
    let f = player.step(plan, { rideSec: 1, running: true }, 0);
    follower.step(f, 0.016, 20, 0);
    f = player.step(plan, { rideSec: 60, running: true }, FRAME);
    expect(follower.step(f, 0.016, 20, 5)).toBeLessThan(25);
    expect(follower.placeOf(f.distance)).toBeCloseTo(5);
  });
});
