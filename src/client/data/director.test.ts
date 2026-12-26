import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESERT_LOOKS } from '../../domain/desert-world';
import {
  compileDirector,
  directorScriptSchema,
  MAX_ROLL_DEG,
  newShot,
  shotAt,
} from '../../domain/director';
import { resolveChapters } from '../../domain/experience';
import { flattenWorkout } from '../../domain/segments';
import rawNeon from '../../content/director/neon-grid-30.json';
import raw from '../../content/director/pustynia-30.json';
import { THEMES } from '../world/worlds/scenes-themes';
import { getExperience, getWorkout } from './builtin';
import { directorPlanFor } from './director';

const layOut = (file: unknown, workoutId: string) => {
  const workout = getWorkout(workoutId)!;
  const segments = flattenWorkout(workout);
  const script = directorScriptSchema.parse(file);
  return { workout, segments, script, ...compileDirector(script, workout, segments) };
};
const desert = layOut(raw, 'class-pustynia-30');
const neon = layOut(rawNeon, 'class-neon-grid-30');
const { workout, segments, script, plan, problems } = desert;

afterEach(() => vi.restoreAllMocks());

describe('director script of Desert 30', () => {
  it('fits its ride with nothing left out', () => {
    expect(problems).toEqual([]);
    expect(script.experience).toBe('pustynia-30');
    for (const s of plan.scenes) expect(DESERT_LOOKS).toContain(s.look);
  });

  it('has the same chapters as the Experience without a script', () => {
    const chapters = resolveChapters(getExperience('pustynia-30')!, workout);
    expect(plan.scenes.map(({ startSec, look }) => ({ startSec, look }))).toEqual(chapters);
  });

  it('shows every canyon burst with a gate', () => {
    const bursts = segments.filter((s) => s.effortStart === 8 && s.position === 'standing');
    expect(plan.announces.filter((a) => a.kind === 'gate').map((a) => a.atSec)).toEqual(
      bursts.map((s) => s.startSec),
    );
  });

  it('is found by the id of its Experience; the others have none', () => {
    expect(directorPlanFor('pustynia-30', workout, segments)?.scenes).toHaveLength(7);
    expect(directorPlanFor('neon-grid-30', neon.workout, neon.segments)?.scenes).toHaveLength(7);
    expect(directorPlanFor('neon-grid-45', workout, segments)).toBeUndefined();
  });
});

describe('director script of Neon Grid 30', () => {
  it('fits its ride with nothing left out, one of its looks for every song', () => {
    expect(neon.problems).toEqual([]);
    expect(neon.script.experience).toBe('neon-grid-30');
    const looks = Object.keys(THEMES['neon-grid']!.looks);
    expect(neon.plan.scenes.map((s) => s.look).sort()).toEqual([...looks].sort());
  });

  it('a gate at the start of every wave and sprint, marks before every step of the climb', () => {
    const at = (kind: string) =>
      neon.plan.announces.filter((a) => a.kind === kind).map((a) => a.atSec);
    const starts = (ids: RegExp) =>
      neon.segments.filter((s) => ids.test(s.blockId)).map((s) => s.startSec);
    expect(at('gate')).toEqual(starts(/^ng3-on|^ng10-(s\d|fin)$/));
    expect(at('road')).toEqual(starts(/^ng9-[bcef]$/));
  });
});

describe.each([
  ['Desert 30', desert],
  ['Neon Grid 30', neon],
])('director script of %s', (_, { workout, segments, script, plan }) => {
  it('is written at the tempo of the slots', () => {
    script.scenes.forEach((s) => {
      const [lo, hi] = workout.songs![s.slot]!.bpm!;
      expect(s.bpm).toBeGreaterThanOrEqual(lo);
      expect(s.bpm).toBeLessThanOrEqual(hi);
    });
  });

  it('says every change of effort by two or more, or of position, 2 to 12 s before', () => {
    segments.slice(1).forEach((s, i) => {
      const prev = segments[i]!;
      const moves = prev.position !== s.position;
      if (Math.abs(s.effortStart - prev.effortEnd) < 2 && !moves) return;
      const said = plan.cues.some(
        (c) => s.startSec - c.atSec >= 2 && s.startSec - c.atSec <= 12,
      );
      expect(said, s.blockId).toBe(true);
    });
  });

  it('keeps the texts apart', () => {
    plan.cues.forEach((c, i) => {
      if (i > 0) expect(c.atSec - plan.cues[i - 1]!.atSec).toBeGreaterThanOrEqual(5);
    });
  });

  it('moves gently: small camera steps, level enough, no sudden speed', () => {
    const a = newShot();
    const b = newShot();
    for (let t = 0; t < 1850; t += 0.1) {
      shotAt(plan.moves, t, a);
      shotAt(plan.moves, t + 0.1, b);
      expect(Math.abs(b.roll)).toBeLessThanOrEqual(MAX_ROLL_DEG);
      expect(Math.abs(b.roll - a.roll)).toBeLessThan(0.4); // under 4 degrees a second
      expect(Math.abs(b.height - a.height)).toBeLessThan(0.3);
      expect(Math.abs(b.fov - a.fov)).toBeLessThan(0.5);
      expect(Math.abs(plan.speedAt(t + 0.1) - plan.speedAt(t))).toBeLessThan(1);
    }
  });
});
