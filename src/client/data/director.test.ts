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
import rawNeonLight from '../../content/director/neon-grid-45-light.json';
import rawNeon45 from '../../content/director/neon-grid-45.json';
import raw from '../../content/director/pustynia-30.json';
import rawDesert52 from '../../content/director/pustynia-52.json';
import { sceneChangeAllowed } from '../world/worlds/scenes-schedule';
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
const desert52 = layOut(rawDesert52, 'class-pustynia-52');
const neon45 = layOut(rawNeon45, 'class-neon-grid-45');
const neonLight = layOut(rawNeonLight, 'class-neon-grid-45-light');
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

  it('is found by the id of its Experience; an unknown one has none', () => {
    expect(directorPlanFor('pustynia-30', workout, segments)?.scenes).toHaveLength(7);
    expect(directorPlanFor('neon-grid-30', neon.workout, neon.segments)?.scenes).toHaveLength(7);
    expect(
      directorPlanFor('pustynia-52', desert52.workout, desert52.segments)?.scenes,
    ).toHaveLength(12);
    for (const [id, ride] of [
      ['neon-grid-45', neon45],
      ['neon-grid-45-light', neonLight],
    ] as const) {
      expect(directorPlanFor(id, ride.workout, ride.segments)?.scenes).toHaveLength(11);
    }
    expect(directorPlanFor('no-such-ride', workout, segments)).toBeUndefined();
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

describe('director script of Desert 52', () => {
  const { workout, segments, script, plan, problems } = desert52;

  it('fits its ride with nothing left out, a scene for every song', () => {
    expect(problems).toEqual([]);
    expect(script.experience).toBe('pustynia-52');
    expect(script.scenes.map((s) => s.slot)).toEqual(workout.songs!.map((_, i) => i));
  });

  it('changes its look where the Experience does without a script', () => {
    const changes = plan.scenes.filter((s, i) => s.look !== plan.scenes[i - 1]?.look);
    expect(changes.map(({ startSec, look }) => ({ startSec, look }))).toEqual(
      resolveChapters(getExperience('pustynia-52')!, workout),
    );
  });

  it('gates only in the canyon, marks only in the dunes: the looks that draw them', () => {
    const at = (kind: string) =>
      plan.announces.filter((a) => a.kind === kind).map((a) => a.atSec);
    const starts = (ids: RegExp) =>
      segments.filter((s) => ids.test(s.blockId)).map((s) => s.startSec);
    // the gorge itself starts with an effort: no room for a gate before it, the coach says it
    expect(at('gate')).toEqual(starts(/^p52-(8-[246]|9-[34])$/));
    expect(at('road')).toEqual(starts(/^p52-(5-[235]|6-[2357])$/));
  });
});

describe.each([
  ['neon-grid-45', neon45, /^ng3-on|^ng7-on|^ng9-e$|^ng10-(s\d|fin)$/],
  ['neon-grid-45-light', neonLight, /^ng3-on|^ng5-[ceg]$|^ng7-on|^ng10-(s\d|fin)$/],
])('director script of %s', (id, { workout, segments, script, plan, problems }, gates) => {
  it('fits its ride with nothing left out, a scene for every song', () => {
    expect(problems).toEqual([]);
    expect(script.experience).toBe(id);
    expect(script.scenes.map((s) => s.slot)).toEqual(workout.songs!.map((_, i) => i));
  });

  it('uses every look of the world, each song unlike the one before, where it may change', () => {
    const looks = plan.scenes.map((s) => s.look);
    expect([...new Set(looks)].sort()).toEqual(Object.keys(THEMES['neon-grid']!.looks).sort());
    plan.scenes.slice(1).forEach((s, i) => {
      expect(s.look).not.toBe(looks[i]);
      expect(sceneChangeAllowed(segments, s.startSec), s.id).toBe(true);
    });
  });

  it('keeps the looks the Experience promises', () => {
    for (const c of resolveChapters(getExperience(id)!, workout)) {
      expect(plan.scenes.find((s) => s.startSec === c.startSec)?.look).toBe(c.look);
    }
  });

  it('a gate at the start of every wave, sprint and highest effort', () => {
    expect(plan.announces.filter((a) => a.kind === 'gate').map((a) => a.atSec)).toEqual(
      segments.filter((s) => gates.test(s.blockId)).map((s) => s.startSec),
    );
  });
});

describe('the long rides', () => {
  const long = [desert52, neon45, neonLight];

  it('never keep the same shot, speed and scene for more than half a minute', () => {
    for (const { plan, segments } of long) {
      const last = segments.at(-1)!;
      const news = [
        ...plan.scenes.map((s) => s.startSec),
        ...plan.moves.map((m) => m.startSec),
        ...plan.announces.map((a) => a.atSec),
        last.startSec + last.durationSec,
      ].sort((a, b) => a - b);
      news.slice(1).forEach((t, i) => expect(t - news[i]!).toBeLessThanOrEqual(30));
    }
  });

  it('do not repeat a coach text, in a ride or from one to another', () => {
    for (const lang of ['pl', 'en'] as const) {
      const said = long.flatMap(({ plan }) => plan.cues.map((c) => c.text[lang]));
      expect(said.filter((s, i) => said.indexOf(s) !== i)).toEqual([]);
    }
  });
});

describe.each([
  ['Desert 30', desert],
  ['Neon Grid 30', neon],
  ['Desert 52', desert52],
  ['Neon Grid 45', neon45],
  ['Neon Grid Light 45', neonLight],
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
    const last = segments.at(-1)!;
    for (let t = 0; t < last.startSec + last.durationSec; t += 0.1) {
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
