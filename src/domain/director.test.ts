import { describe, expect, it } from 'vitest';
import {
  ANNOUNCE_TAIL_SEC,
  announceAt,
  compileDirector,
  directorCuePlan,
  directorScriptSchema,
  MAX_ROLL_DEG,
  MIN_SPEED,
  newShot,
  sceneAt,
  shotAt,
  SPEED_EASE_SEC,
  type DirectorScene,
  type DirectorScript,
} from './director';
import type { Segment } from './segments';
import type { SongSlot } from './workout';

const seg = (blockId: string, startSec: number, durationSec: number, effort: number): Segment =>
  ({ blockId, startSec, durationSec, effortStart: effort, effortEnd: effort }) as Segment;
const SEGMENTS = [seg('a', 0, 60, 3), seg('b', 60, 40, 5), seg('c', 100, 40, 8)];
const WORKOUT = {
  songs: [
    { id: 's1', firstBlockId: 'a', lastBlockId: 'a' },
    { id: 's2', firstBlockId: 'b', lastBlockId: 'c' },
  ] as SongSlot[],
};
// 120 BPM in 4/4: a bar is 2 s
const one: DirectorScene = {
  id: 'one',
  slot: 0,
  look: 'dawn',
  bpm: 120,
  speed: [{ at: '1', to: 10 }],
};
const two: DirectorScene = {
  id: 'two',
  slot: 1,
  look: 'canyon',
  bpm: 120,
  speed: [
    { at: '1', to: 10 },
    { at: { block: 'c' }, to: 30 },
  ],
};
const script = (
  a: Partial<DirectorScene> = {},
  b: Partial<DirectorScene> = {},
): DirectorScript => ({
  format: 'hc-director/1',
  experience: 'x',
  scenes: [
    { ...one, ...a },
    { ...two, ...b },
  ],
});
const compile = (s: DirectorScript, segments = SEGMENTS) => compileDirector(s, WORKOUT, segments);
const cue = (at: DirectorScene['speed'][number]['at'], en = 'Go') => ({
  at,
  text: { en, pl: 'Już' },
});

describe('director script format', () => {
  const ok = (s: unknown): boolean => directorScriptSchema.safeParse(s).success;

  it('takes a valid script and refuses unknown fields and versions', () => {
    expect(ok(script())).toBe(true);
    expect(ok({ ...script(), format: 'hc-director/2' })).toBe(false);
    expect(ok(script({ wobble: 1 } as Partial<DirectorScene>))).toBe(false);
  });

  it('keeps the comfort limits: roll, field of view, speed', () => {
    const move = { at: '1', bars: 2 };
    expect(ok(script({ camera: [{ ...move, roll: MAX_ROLL_DEG }] }))).toBe(true);
    expect(ok(script({ camera: [{ ...move, roll: MAX_ROLL_DEG + 0.1 }] }))).toBe(false);
    expect(ok(script({ camera: [{ ...move, roll: -MAX_ROLL_DEG - 0.1 }] }))).toBe(false);
    expect(ok(script({ camera: [{ ...move, fov: 20 }] }))).toBe(false);
    expect(ok(script({ speed: [{ at: '1', to: 90 }] }))).toBe(false);
  });

  it('coach texts have at most six words, effort leads 4 to 16 bars', () => {
    expect(ok(script({ cues: [cue('2', 'one two three four five six')] }))).toBe(true);
    expect(ok(script({ cues: [cue('2', 'one two three four five six seven')] }))).toBe(false);
    expect(ok(script({ announce: [{ block: 'a', as: 'gate', leadBars: 3 }] }))).toBe(false);
    expect(ok(script({ announce: [{ block: 'a', as: 'gate', leadBars: 17 }] }))).toBe(false);
  });

  it('one scene per slot, in order, from the start of the ride', () => {
    expect(ok(script({}, { slot: 0 }))).toBe(false);
    expect(ok({ ...script(), scenes: [two] })).toBe(false);
    expect(ok(script({ speed: [{ at: '0.1', to: 10 }] }))).toBe(false);
  });
});

describe('laying a script out on a ride', () => {
  it('reads bars, beats, blocks and seconds', () => {
    const { plan, problems } = compile(
      script({
        downbeatSec: 0.5,
        cues: [cue('1'), cue('3'), cue('3.2'), cue({ sec: 30 }), cue({ block: 'b', bars: -2 })],
      }),
    );
    expect(problems).toEqual([]);
    expect(plan.cues.map((c) => c.atSec)).toEqual([0, 4.5, 5, 30, 56]);
    expect(plan.scenes.map((s) => [s.startSec, s.endSec])).toEqual([
      [0, 60],
      [60, 140],
    ]);
    expect(directorCuePlan(plan, 'pl')[0]).toEqual({
      atSec: 0,
      key: 'director:0',
      cue: { kind: 'custom', text: 'Już' },
    });
  });

  it('follows the ride when a block is longer than written', () => {
    const longer = [seg('a', 0, 160, 3), seg('b', 160, 40, 5), seg('c', 200, 40, 8)];
    const { plan, problems } = compile(
      script({}, { cues: [cue({ block: 'c', bars: -2 })] }),
      longer,
    );
    expect(problems).toEqual([]);
    expect(plan.scenes[1]?.startSec).toBe(160);
    expect(plan.cues[0]?.atSec).toBe(196);
  });

  it('eases the speed around its moment and adds the road up', () => {
    const { plan } = compile(script());
    expect(plan.speedAt(50)).toBeCloseTo(10);
    expect(plan.speedAt(100 - SPEED_EASE_SEC - 0.1)).toBeCloseTo(10);
    expect(plan.speedAt(100)).toBeCloseTo(20, 0);
    expect(plan.speedAt(100 + SPEED_EASE_SEC + 0.1)).toBeCloseTo(30);
    expect(plan.distanceAt(50)).toBeCloseTo(500);
    expect(plan.distanceAt(130) - plan.distanceAt(110)).toBeCloseTo(600);
    // outside the ride it stays finite
    expect(plan.distanceAt(-5)).toBe(0);
    expect(plan.speedAt(1e6)).toBeCloseTo(30);
  });

  it('keeps the scenes on a long ride while using a constant speed for the road', () => {
    const segments = [
      ...SEGMENTS.slice(0, 2),
      seg('c', 100, 14_000, 8),
      seg('d', 14_100, 1_000, 8),
    ];
    const { plan, problems } = compile(script(), segments);
    expect(problems).toEqual(['road timeline exceeds the sample budget; using constant speed']);
    expect(plan.scenes.at(-1)?.endSec).toBe(15_100);
    expect(plan.speedAt(120)).toBe(10);
    expect(plan.distanceAt(15_000)).toBe(150_000);
    expect(plan.distanceAt(20_000)).toBe(151_000);
  });

  it('also bounds the road timeline when the ride has no song slots', () => {
    const segments = [seg('a', 0, 14_000, 3), seg('b', 14_000, 1_100, 3)];
    const { plan, problems } = compileDirector(script(), {}, segments);
    expect(problems).toContain('road timeline exceeds the sample budget; using constant speed');
    expect(plan.scenes).toEqual([]);
    expect(plan.speedAt(100)).toBe(MIN_SPEED);
    expect(plan.distanceAt(100)).toBe(100 * MIN_SPEED);
  });

  it('the camera never jumps, also when a move starts before the last one is over', () => {
    const { plan, problems } = compile(
      script({
        camera: [
          { at: '2', bars: 4, height: 8, roll: 8 },
          { at: '4', bars: 4, height: -2, roll: -8 },
        ],
      }),
    );
    expect(problems).toHaveLength(1);
    const out = newShot();
    let before = shotAt(plan.moves, 0, out).height;
    expect(before).toBe(0);
    for (let t = 0; t < 60; t += 1 / 60) {
      const { height, roll } = shotAt(plan.moves, t, out);
      expect(Math.abs(height - before)).toBeLessThan(0.05);
      expect(Math.abs(roll)).toBeLessThanOrEqual(MAX_ROLL_DEG);
      before = height;
    }
    expect(before).toBe(-2);
    // the shot holds into the next scene until a new move
    expect(shotAt(plan.moves, 90, out).height).toBe(-2);
  });

  it('cuts the camera only at the start of a scene', () => {
    const { plan, problems } = compile(
      script({
        camera: [
          { at: '1', bars: 0, height: 6 },
          { at: '5', bars: 0, height: 1 },
        ],
      }),
    );
    expect(problems).toEqual(['one: the camera may cut only at the start of the scene']);
    expect(shotAt(plan.moves, 0, newShot()).height).toBe(6);
    expect(shotAt(plan.moves, 20, newShot()).height).toBe(6);
  });

  it('announces an effort from its lead until just after it starts, with the effort of the block', () => {
    const { plan, problems } = compile(
      script({}, { announce: [{ block: 'c', as: 'gate', leadBars: 8 }] }),
    );
    expect(problems).toEqual([]);
    expect(announceAt(plan.announces, 83)).toBeUndefined();
    expect(announceAt(plan.announces, 85)).toMatchObject({ kind: 'gate', atSec: 100, effort: 8 });
    expect(announceAt(plan.announces, 100 + ANNOUNCE_TAIL_SEC)).toBeUndefined();
  });

  it('tells the times of a block in a repeat apart', () => {
    const again = [...SEGMENTS, seg('b', 140, 40, 5), seg('c', 180, 40, 9)];
    const { plan, problems } = compile(
      script(
        {},
        {
          cues: [cue({ block: 'c', rep: 2, bars: -2 }), cue({ block: 'c', rep: 3 })],
          announce: [
            { block: 'c', as: 'gate', leadBars: 8 },
            { block: 'c', rep: 2, as: 'gate', leadBars: 8 },
          ],
        },
      ),
      again,
    );
    expect(plan.cues.map((c) => c.atSec)).toEqual([176]);
    expect(plan.announces.map((a) => [a.atSec, a.effort])).toEqual([
      [100, 8],
      [180, 9],
    ]);
    expect(problems).toEqual(['two: coach text points at an unknown block c (time 3)']);
  });

  it('knows the scene of a moment', () => {
    const { scenes } = compile(script()).plan;
    expect([-1, 0, 59.9, 60, 999].map((t) => sceneAt(scenes, t)?.id)).toEqual([
      'one',
      'one',
      'one',
      'two',
      'two',
    ]);
    expect(sceneAt([], 0)).toBeUndefined();
  });

  it('names what does not fit the ride and leaves it out', () => {
    const { plan, problems } = compile(
      script(
        {
          speed: [
            { at: '2', to: 10 },
            { at: '2', to: 12 },
          ],
          cues: [cue('99'), cue('2.7'), cue({ block: 'zzz' })],
          camera: [
            { at: '99', bars: 1 },
            { at: '3', bars: 4 },
            { at: '3', bars: 4 },
          ],
          announce: [{ block: 'b', as: 'road', leadBars: 8 }],
        },
        {
          announce: [
            { block: 'b', as: 'road', leadBars: 8 },
            { block: 'c', as: 'road', leadBars: 16 },
            { block: 'c', as: 'road', leadBars: 8 },
          ],
        },
      ),
    );
    for (const p of [
      'no speed at the start',
      'time order',
      'coach text at "99" is outside',
      'past the end of the bar',
      'unknown block zzz',
      'camera move at "99"',
      'before the last one is over',
      'announcement at {"block":"b"} is outside',
      'announced under 4 bars',
    ]) {
      expect(
        problems.some((x) => x.includes(p)),
        p,
      ).toBe(true);
    }
    expect(plan.cues).toEqual([]);
    expect(plan.moves).toHaveLength(1);
  });

  it('drops a scene whose song the ride does not have; an empty ride is not an error', () => {
    const r = compile(script({}, { slot: 7 }));
    expect(r.problems).toEqual(['two: the ride has no song slot 7']);
    expect(r.plan.scenes).toHaveLength(1);
    const none = compileDirector(script(), {}, []).plan;
    expect(none.scenes).toEqual([]);
    expect(Number.isFinite(none.speedAt(5) + none.distanceAt(5))).toBe(true);
  });
});
