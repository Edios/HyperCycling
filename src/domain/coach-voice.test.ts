import { describe, expect, it } from 'vitest';
import manifest from '../client/voice/manifest.json';
import { PRE_LEAD_SEC } from './coach';
import {
  buildVoicePlan,
  createVoiceGate,
  finishLine,
  HAND_LINES,
  VOICE_GAP_SEC,
  VOICE_LINES,
  VOICE_LONG_GAP_SEC,
  VOICE_LONG_MAX,
  VOICE_MAX_LINES,
  VOICE_SAME_GAP_SEC,
  VOICE_SAME_MAX,
  VOICE_WINDOW_SEC,
  type VoiceLevel,
  type VoiceLine,
  type VoiceLineId,
  type VoicePlanOptions,
  type VoiceSeconds,
} from './coach-voice';
import type { EngineState } from './session-engine';
import { flattenWorkout, type Segment } from './segments';
import { workoutSchema, type Workout } from './workout';

const seconds: VoiceSeconds = manifest.seconds['pl-m'];
const base: VoicePlanOptions = { seconds, level: 'commands', knob: true };

type Part = Partial<Segment> & { durationSec: number; effort: number };
function ride(parts: Part[]): Segment[] {
  let startSec = 0;
  return parts.map(({ effort, ...p }, index) => {
    const seg = {
      index,
      startSec,
      kind: 'steady',
      ftpPctStart: effort * 10,
      ftpPctEnd: effort * 10,
      effortStart: effort,
      effortEnd: effort,
      position: 'seated',
      blockId: `b${index}`,
      rep: 1,
      reps: 1,
      ...p,
    } as Segment;
    startSec += p.durationSec;
    return seg;
  });
}
const said = (plan: VoiceLine[]) => plan.map((l) => [l.atSec, l.id]);
const ids = (plan: VoiceLine[]) => plan.map((l) => l.id);

const builtIn = Object.values(
  import.meta.glob<unknown>('../content/workouts/**/*.json', { eager: true, import: 'default' }),
)
  .flatMap((w) => (Array.isArray(w) ? w : [w]))
  .flatMap((w): Workout[] => {
    const r = workoutSchema.safeParse(w);
    return r.success ? [r.data as Workout] : [];
  });

describe('voice plan', () => {
  it('announces a change 10 s ahead, once, and starts easy', () => {
    const plan = buildVoicePlan(
      ride([
        { durationSec: 60, effort: 3 },
        { durationSec: 60, effort: 5 },
        { durationSec: 60, effort: 3 },
      ]),
      base,
    );
    expect(said(plan)).toEqual([
      [1, 'start-1'],
      [60 - PRE_LEAD_SEC, 'pre-add'],
      [120 - PRE_LEAD_SEC, 'pre-ease'],
    ]);
  });

  it('speaks of resistance only when the change is a significant one', () => {
    const change = (from: number, to: number) =>
      ids(
        buildVoicePlan(
          ride([
            { durationSec: 60, effort: from },
            { durationSec: 60, effort: to },
          ]),
          base,
        ),
      ).filter((id) => !id.startsWith('start'));
    expect(change(5, 6)).toEqual([]);
    expect(change(5, 4)).toEqual([]);
    expect(change(8, 7)).toEqual([]);
    expect(change(3, 5)).toEqual(['pre-add']);
    expect(change(6, 4)).toEqual(['pre-ease']);
    expect(change(6, 7)).toEqual(['pre-add']);
    expect(change(8, 3)).toEqual(['pre-ease', 'recover-1']);
  });

  it('a one-level step does not hide the change of legs', () => {
    const plan = buildVoicePlan(
      ride([
        { durationSec: 60, effort: 5, rpm: 70 },
        { durationSec: 60, effort: 6, rpm: 95 },
      ]),
      base,
    );
    expect(ids(plan)).toEqual(['pre-cad-up']);
  });

  const steps = (...efforts: number[]) =>
    efforts.map((effort, k) => ({
      offsetSec: k * 60,
      durationSec: 60,
      ftpPct: effort * 10,
      effort: effort as Segment['effortStart'],
    }));
  const ramp = (...efforts: number[]): Part => ({
    kind: 'ramp',
    durationSec: efforts.length * 60,
    effort: efforts[0]!,
    effortEnd: efforts.at(-1) as Segment['effortStart'],
    ftpPctEnd: efforts.at(-1)! * 10,
    steps: steps(...efforts),
  });

  it('announces a ramp that climbs 2 levels or more once, at its first step', () => {
    expect(said(buildVoicePlan(ride([ramp(3, 4, 5, 6, 7)]), base))).toEqual([
      [1, 'start-1'],
      [55, 'pre-add'],
    ]);
    expect(ids(buildVoicePlan(ride([ramp(4, 5)]), base))).toEqual(['start-2']);
    expect(ids(buildVoicePlan(ride([ramp(5, 4, 3, 2)]), base))).toEqual([]);
  });

  it('a ramp entered with a spoken "add" has said it already', () => {
    const plan = buildVoicePlan(ride([{ durationSec: 60, effort: 2 }, ramp(4, 5, 6, 7)]), base);
    expect(ids(plan)).toEqual(['start-1', 'pre-add']);
  });

  it('tells a trainer rider of a climbing ramp once, at its start', () => {
    const segments = ride([
      { durationSec: 60, effort: 4 },
      { kind: 'ramp', durationSec: 240, effort: 4, effortEnd: 8, ftpPctEnd: 80 },
    ]);
    expect(said(buildVoicePlan(segments, { ...base, knob: false }))).toEqual([
      [1, 'start-2'],
      [60.7, 'add-trainer'],
    ]);
  });

  /** Easy and hard in turn: `n` changes up and `n` down, `blockSec` apart. */
  const waves = (n: number, blockSec: number, hard = 6) =>
    ride(
      Array.from({ length: n * 2 + 1 }, (_, i) => ({
        durationSec: blockSec,
        effort: i % 2 ? hard : 3,
      })),
    );

  it('a tip that is said once does not take the rest of a later change with it', () => {
    const plan = buildVoicePlan(
      ride([
        { durationSec: 200, effort: 8 },
        { durationSec: 60, effort: 2 },
        { durationSec: 130, effort: 8 },
        { durationSec: 60, effort: 2 },
      ]),
      { ...base, level: 'tips' },
    );
    // Both drops are announced: one with the tip, the other with the plain line.
    const at = (...secs: number[]) =>
      plan
        .filter((l) => secs.includes(l.atSec))
        .map((l) => l.id)
        .sort();
    expect(at(190, 380)).toEqual(['pre-ease', 'push-1']);
  });

  it('gives the plain recovery line once the recovery tip is used up', () => {
    // Climbs end each hard part, so no "ten seconds" tip competes with the recovery lines.
    const climb = { kind: 'ramp' as const, durationSec: 130, effort: 6, effortEnd: 8 as const };
    const plan = buildVoicePlan(
      ride([climb, { durationSec: 60, effort: 2 }, climb, { durationSec: 60, effort: 2 }]),
      { ...base, level: 'tips' },
    );
    expect(
      ids(plan)
        .filter((id) => id.startsWith('recover'))
        .sort(),
    ).toEqual(['recover-1', 'recover-2']);
  });

  it('tells a trainer rider of a ramp from below only where it passes the old load', () => {
    const after = (effort: number, to: number) =>
      said(
        buildVoicePlan(
          ride([
            { durationSec: 60, effort },
            { kind: 'ramp', durationSec: 200, effort: 3, effortEnd: to as 8, ftpPctEnd: to * 10 },
          ]),
          { ...base, knob: false },
        ),
      ).filter(([, id]) => id === 'add-trainer');
    // 30 to 80 % passes the 60 % of the block before after 120 of 200 s.
    expect(after(6, 8)).toEqual([[180.7, 'add-trainer']]);
    expect(after(8, 6)).toEqual([]);
  });

  it('never says "a bit harder" to a trainer rider below the load of the block before', () => {
    const broken: string[] = [];
    for (const w of builtIn) {
      const segments = flattenWorkout(w, undefined, 'smart');
      for (const level of ['commands', 'tips'] as const) {
        for (const l of buildVoicePlan(segments, { seconds, level, knob: false })) {
          if (l.id !== 'add-trainer') continue;
          const seg = segments.findLast((s) => s.startSec <= l.atSec)!;
          const prev = segments[seg.index - 1];
          const part = (l.atSec - seg.startSec) / seg.durationSec;
          const load = seg.ftpPctStart + part * (seg.ftpPctEnd - seg.ftpPctStart);
          if (prev && load < prev.ftpPctEnd) broken.push(`${w.id} ${level} ${l.atSec}`);
        }
      }
    }
    expect(broken).toEqual([]);
  }, 30_000);

  it('keeps one line 5 minutes apart and to 3 in 45 minutes, with no stand-in', () => {
    const plan = buildVoicePlan(waves(20, 60), base);
    for (const id of new Set(ids(plan))) {
      const at = plan.filter((l) => l.id === id).map((l) => l.atSec);
      at.forEach((t, i) => {
        if (i > 0) expect(t - at[i - 1]!).toBeGreaterThanOrEqual(VOICE_SAME_GAP_SEC);
        if (i >= VOICE_SAME_MAX) expect(t - at[i - VOICE_SAME_MAX]!).toBeGreaterThanOrEqual(2700);
      });
    }
    // The capped announcement is not replaced by the command of the same change.
    expect([...new Set(ids(plan))].sort()).toEqual([
      'half',
      'pre-add',
      'pre-add-2',
      'pre-ease',
      'pre-ease-2',
      'start-1',
    ]);
  });

  it('the big steps win over the small ones', () => {
    const efforts = [3, 5, 3, 5, 3, 5, 3, 9, 3, 9, 3, 9, 3];
    const plan = buildVoicePlan(
      ride(efforts.map((effort) => ({ durationSec: 200, effort }))),
      base,
    );
    const ups = plan.filter((l) => l.id.startsWith('pre-attack')).map((l) => l.atSec);
    expect(ups).toEqual([1390, 1790, 2190]);
  });

  it('says in no built-in workout one line too often', () => {
    const broken: string[] = [];
    for (const w of builtIn) {
      for (const knob of [true, false]) {
        const segments = flattenWorkout(w, undefined, knob ? 'knob' : 'smart');
        for (const level of ['commands', 'tips'] as const) {
          const plan = buildVoicePlan(segments, { seconds, level, knob, silenceLastSec: 30 });
          plan.forEach((l, i) => {
            const before = plan.slice(0, i).filter((o) => o.id === l.id);
            const prev = before.at(-1);
            const third = before.at(-VOICE_SAME_MAX);
            const name = `${w.id} ${knob ? 'knob' : 'trainer'} ${level} ${l.atSec} ${l.id}`;
            if (prev && l.atSec - prev.atSec < VOICE_SAME_GAP_SEC) broken.push(`${name}: again`);
            if (third && l.atSec - third.atSec < VOICE_WINDOW_SEC) broken.push(`${name}: count`);
          });
        }
      }
    }
    expect(broken).toEqual([]);
  }, 30_000);

  it('gives the command itself when there is no room for an announcement', () => {
    const plan = buildVoicePlan(
      ride([
        { durationSec: 8, effort: 6 },
        { durationSec: 60, effort: 8 },
      ]),
      base,
    );
    expect(said(plan)).toEqual([[8.7, 'add-1']]);
  });

  it('never tells a trainer rider to turn a knob', () => {
    const segments = ride([
      { durationSec: 60, effort: 3 },
      { durationSec: 60, effort: 5 },
      { durationSec: 60, effort: 3 },
    ]);
    expect(ids(buildVoicePlan(segments, { ...base, knob: false, seed: 1 }))).toEqual([
      'start-3',
      'add-trainer-2',
      'ease-trainer-2',
    ]);
  });

  it('says "hard" only before hard work', () => {
    const jump = (effort: number) =>
      ids(
        buildVoicePlan(
          ride([
            { durationSec: 60, effort: 1 },
            { durationSec: 60, effort },
          ]),
          base,
        ),
      )[1];
    expect(jump(5)).toBe('pre-add');
    expect(jump(8)).toBe('pre-attack-1');
  });

  it('follows the screen: position and cadence, also under an authored text', () => {
    const plan = buildVoicePlan(
      ride([
        { durationSec: 60, effort: 5, rpm: 70 },
        { durationSec: 60, effort: 5, rpm: 70, position: 'standing', cue: 'Up you go' },
        { durationSec: 60, effort: 5, rpm: 70 },
        { durationSec: 60, effort: 5, rpm: 95 },
        { durationSec: 60, effort: 5, rpm: 70 },
      ]),
      base,
    );
    expect(ids(plan)).toEqual(['pre-stand', 'pre-sit', 'pre-cad-up', 'pre-cad-down']);
  });

  it('speaks in the first and the last repetition only', () => {
    const reps = [1, 2, 3, 4].flatMap((rep) => [
      { durationSec: 60, effort: 8, rep, reps: 4 },
      { durationSec: 60, effort: 3, rep, reps: 4 },
    ]);
    const plan = buildVoicePlan(ride([{ durationSec: 60, effort: 3 }, ...reps]), {
      ...base,
      level: 'tips',
    });
    expect(plan.filter((l) => l.atSec > 180 && l.atSec < 420).map((l) => l.id)).toEqual(
      plan.filter((l) => l.id === 'half').map((l) => l.id),
    );
    expect(plan.find((l) => l.id === 'last')?.atSec).toBe(420.7);
  });

  it('announces the closing silence only when the ride has music with one', () => {
    const segments = ride([{ durationSec: 300, effort: 5 }]);
    expect(ids(buildVoicePlan(segments, base))).toEqual([]);
    expect(said(buildVoicePlan(segments, { ...base, silenceLastSec: 30 }))).toEqual([
      [260, 'silence'],
    ]);
  });

  it('tips come only with the tips level, each at most once', () => {
    const segments = ride([
      { durationSec: 900, effort: 4 },
      { durationSec: 300, effort: 8 },
      { durationSec: 120, effort: 2 },
      { durationSec: 300, effort: 8 },
      { durationSec: 900, effort: 2 },
    ]);
    const tip = /^(push|form|hold|recover-2)/;
    expect(ids(buildVoicePlan(segments, base)).filter((id) => tip.test(id))).toEqual([]);
    const tips = ids(buildVoicePlan(segments, { ...base, level: 'tips' })).filter((id) =>
      tip.test(id),
    );
    expect(tips.length).toBeGreaterThan(3);
    expect(new Set(tips).size).toBe(tips.length);
  });

  /** Every built-in ride as every kind of rider, with a few seeds. */
  const everyRide = (
    check: (plan: VoiceLine[], segments: Segment[], opts: VoicePlanOptions, name: string) => void,
    levels: VoiceLevel[] = ['commands', 'tips'],
  ) => {
    for (const w of builtIn) {
      for (const bike of ['knob', 'smart', 'trainer'] as const) {
        const segments = flattenWorkout(w, undefined, bike === 'knob' ? 'knob' : 'smart');
        for (const level of levels) {
          for (const seed of [0, 1, 3]) {
            const opts: VoicePlanOptions = {
              seconds,
              level,
              knob: bike === 'knob',
              trainer: bike === 'trainer',
              music: seed !== 1,
              silenceLastSec: 30,
              seed,
            };
            const name = `${w.id} ${bike} ${level} ${seed}`;
            check(buildVoicePlan(segments, opts), segments, opts, name);
          }
        }
      }
    }
  };
  /** The moment a line belongs to: its id without the number. */
  const momentOf = (id: string, knob: boolean) =>
    // On a trainer "easy pedalling" is one of the wordings for the load going down.
    !knob && /^(ease-trainer|recover)/.test(id) ? 'ease' : id.replace(/-\d+$/, '');
  /** One wording only, or (`last`) the other one is not always true. */
  const SINGLE = new Set([
    'pre-cad-up',
    'pre-cad-down',
    'cad-down',
    'ease',
    'pre-ease-trainer',
    'last',
  ]);

  it('changes the wording of a moment every time', () => {
    const plan = buildVoicePlan(waves(6, 200), base);
    // The words change; the number of calls does not grow with them.
    expect(ids(plan).filter((id) => id.startsWith('pre-add'))).toEqual([
      'pre-add',
      'pre-add-2',
      'pre-add',
    ]);
    const broken: string[] = [];
    everyRide((lines, _segments, { knob }, name) => {
      const last = new Map<string, string>();
      for (const { id, atSec } of lines) {
        const moment = momentOf(id, knob);
        if (last.get(moment) === id && !SINGLE.has(id)) broken.push(`${name} ${atSec} ${id}`);
        last.set(moment, id);
      }
    });
    expect(broken).toEqual([]);
  }, 60_000);

  it('keeps knob and trainer lines apart, and names the trainer only when it sets the load', () => {
    const KNOB = /^(pre-)?(add|ease)(-\d)?$|^start-1$|^long-rest-3$/;
    const NAMES_TRAINER = /^(start-trainer-2|pre-ease-trainer|ease-trainer-3)$/;
    const broken: string[] = [];
    const heard = new Set<string>();
    everyRide((plan, _segments, opts, name) => {
      for (const { id, atSec } of plan) {
        heard.add(id);
        const wrong =
          (KNOB.test(id) && !opts.knob) ||
          (id.includes('trainer') && opts.knob) ||
          (NAMES_TRAINER.test(id) && !opts.trainer);
        if (wrong) broken.push(`${name} ${atSec} ${id}`);
      }
    });
    expect(broken).toEqual([]);
    expect([...heard].filter((id) => NAMES_TRAINER.test(id))).toHaveLength(3);
  }, 60_000);

  it('says a line only when it is true', () => {
    const effortAt = (segments: Segment[], t: number) => {
      const s = segments.findLast((x) => x.startSec <= t)!;
      return { s, prev: segments[s.index - 1], next: segments[s.index + 1] };
    };
    const top = (s: Segment) => Math.max(s.effortStart, s.effortEnd);
    const broken: string[] = [];
    everyRide((plan, segments, opts, name) => {
      const total = segments.at(-1)!.startSec + segments.at(-1)!.durationSec;
      const peak = Math.max(...segments.map(top));
      const after = (t: number) => segments.filter((s) => s.startSec > t);
      for (const { id, atSec } of plan) {
        const { s, prev, next } = effortAt(segments, atSec);
        const left = s.startSec + s.durationSec - atSec;
        const holds: Partial<Record<VoiceLineId, boolean>> = {
          'start-trainer-1': s.effortStart <= 3,
          'pre-attack-4': s.effortEnd <= 3,
          'cad-down-2': s.effortStart >= 5,
          'add-3': s.effortStart - (prev?.effortEnd ?? 0) <= 1,
          'ease-2': (prev?.effortEnd ?? 10) - s.effortStart <= 2,
          'add-trainer-4': Math.abs((s.rpm ?? 0) - (prev?.rpm ?? 0)) < 15,
          'recover-3': (next?.effortStart ?? 0) >= 5 && left <= 180,
          'half-2': Math.abs(atSec - total / 2) <= 18,
          'last-2': s.rep === s.reps && !after(atSec).some((x) => x.rep !== s.rep && top(x) >= 5),
          'push-7': s.effortStart === s.effortEnd && left < 35,
          'long-warm-1': atSec <= 180 && after(atSec).some((x) => top(x) >= 7),
          'long-warm-2': atSec <= 180 && top(s) <= 10 && s.effortStart <= 4,
          'long-warm-3': atSec < total / 4,
          'long-steady-1': s.rpm === undefined,
          'long-steady-3': opts.music === true,
          'long-steady-4': s.effortStart >= 5,
          'long-rest-1': top(s) <= 3 && left <= 180 && (next?.effortStart ?? 0) >= 5,
          'long-rest-2': top(s) <= 3 && (next?.effortStart ?? 0) >= 5,
          'long-after-1': top(s) <= 3 && after(atSec).every((x) => top(x) < peak),
          'long-after-2': (prev?.reps ?? 0) > 1 && after(atSec).every((x) => top(x) < peak),
          'long-cool-1': total - atSec >= 180 && after(atSec).every((x) => top(x) <= 4),
          'long-cool-2': total - atSec <= 240 && after(atSec).every((x) => top(x) <= 4),
          'long-cool-3': total - atSec <= 120,
        };
        if (holds[id] === false) broken.push(`${name} ${atSec} ${id}`);
        if (/^long-steady/.test(id) && (s.durationSec < 240 || top(s) >= 7)) {
          broken.push(`${name} ${atSec} ${id}: not calm`);
        }
      }
    });
    expect(broken).toEqual([]);
  }, 60_000);

  it('long lines: only with the tips, few, never twice, clear of what comes next', () => {
    const broken: string[] = [];
    let most = 0;
    everyRide((plan, segments, { level }, name) => {
      const long = plan.filter((l) => l.id.startsWith('long-'));
      most = Math.max(most, long.length);
      if (long.length > (level === 'tips' ? VOICE_LONG_MAX : 0)) broken.push(`${name}: count`);
      if (new Set(ids(long)).size < long.length) broken.push(`${name}: twice`);
      const total = segments.at(-1)!.startSec + segments.at(-1)!.durationSec;
      long.forEach((l, i) => {
        const end = l.atSec + seconds[l.id]!;
        const s = segments.findLast((x) => x.startSec <= l.atSec)!;
        const at = `${name} ${l.atSec} ${l.id}`;
        if (i > 0 && l.atSec - long[i - 1]!.atSec < VOICE_LONG_GAP_SEC) broken.push(`${at}: gap`);
        if (end > s.startSec + s.durationSec - 15) broken.push(`${at}: next change`);
        if (end > total - 40) broken.push(`${at}: closing silence`);
        for (const { offsetSec } of s.steps?.slice(1) ?? []) {
          const step = s.startSec + offsetSec;
          if (l.atSec < step && end > step - 5) broken.push(`${at}: step`);
        }
      });
    });
    expect(broken).toEqual([]);
    expect(most).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it('the tips do not talk more for their many wordings, long lines included', () => {
    const BEFORE: Record<string, [knob: number, trainer: number]> = {
      'zone2-60': [7, 6],
      'easy-ride-60': [12, 10],
      'leg-strength': [14, 11],
      'endurance-bursts': [13, 11],
      'hour-of-power': [16, 13],
      'cadence-test': [11, 9],
    };
    const FAMILIES = [/^form/, /^hold-[13]/, /^hold-[24]/, /^push-[257]/, /^push-[36]/, /^push-4/];
    const broken: string[] = [];
    everyRide(
      (plan, _segments, _opts, name) => {
        for (const family of FAMILIES) {
          if (plan.filter((l) => family.test(l.id)).length > 1) broken.push(`${name} ${family}`);
        }
        // Lines these rides had with one wording per moment, before the second recordings.
        const [id, bike] = name.split(' ');
        const before = BEFORE[id!]?.[bike === 'knob' ? 0 : 1] ?? Infinity;
        if (plan.length > before) broken.push(`${name}: ${plan.length} lines, not ${before}`);
      },
      ['tips'],
    );
    expect(broken).toEqual([]);
  }, 60_000);

  it('every kind of long line has its rides', () => {
    const kinds = new Set<string>();
    for (const w of builtIn) {
      const segments = flattenWorkout(w, undefined, 'knob');
      for (const seed of [0, 1, 2, 3, 4]) {
        for (const id of ids(buildVoicePlan(segments, { ...base, level: 'tips', seed }))) {
          if (id.startsWith('long-')) kinds.add(momentOf(id, true));
        }
      }
    }
    expect([...kinds].sort()).toEqual([
      'long-after',
      'long-cool',
      'long-rest',
      'long-steady',
      'long-warm',
    ]);
  }, 60_000);

  it('a rest too short for a long line stays without one', () => {
    const rest = (sec: number) =>
      ids(
        buildVoicePlan(
          ride([
            { durationSec: 300, effort: 8 },
            { durationSec: sec, effort: 2 },
            { durationSec: 300, effort: 8 },
          ]),
          { ...base, level: 'tips' },
        ),
      ).filter((id) => id.startsWith('long-rest'));
    expect(rest(50)).toEqual([]);
    expect(rest(150)).toHaveLength(1);
  });

  it('keeps its limits and stays off the beeps in every built-in workout', () => {
    expect(builtIn.length).toBeGreaterThan(20);
    const broken: string[] = [];
    for (const w of builtIn) {
      for (const knob of [true, false]) {
        const segments = flattenWorkout(w, undefined, knob ? 'knob' : 'smart');
        for (const level of ['commands', 'tips'] as const) {
          const plan = buildVoicePlan(segments, { seconds, level, knob, silenceLastSec: 30 });
          plan.forEach((l, i) => {
            const end = l.atSec + seconds[l.id]!;
            const next = plan[i + 1];
            const seg = segments.find((s) => l.atSec < s.startSec + s.durationSec)!;
            const soon = plan.filter(
              (o) => o.atSec >= l.atSec && o.atSec < l.atSec + VOICE_WINDOW_SEC,
            ).length;
            const name = `${w.id} ${l.key} ${l.id}`;
            if (next && next.atSec - end < VOICE_GAP_SEC - 1e-6) broken.push(`${name}: gap`);
            if (end >= seg.startSec + seg.durationSec - 3) broken.push(`${name}: beeps`);
            if (soon >= VOICE_MAX_LINES) broken.push(`${name}: limit`);
          });
        }
      }
    }
    expect(broken).toEqual([]);
  }, 30_000);

  it('has a recording of every line in all four voices', () => {
    for (const pack of Object.values(manifest.seconds)) {
      expect(Object.keys(pack).sort()).toEqual([...VOICE_LINES].sort());
    }
  });
});

describe('voice gate', () => {
  const segments = ride([
    { durationSec: 60, effort: 3 },
    { durationSec: 60, effort: 5 },
  ]);
  const plan = buildVoicePlan(segments, base);
  const at = (
    t: number,
    status: EngineState['status'] = 'running',
    riddenSec = t,
  ): EngineState => ({
    status,
    segmentIndex: t < 60 ? 0 : 1,
    workoutElapsedSec: t,
    riddenSec,
    segmentElapsedSec: t % 60,
    segmentRemainingSec: 60 - (t % 60),
  });
  /** Rides from `from` to `to`, returns what was said and when. */
  function go(gate: ReturnType<typeof createVoiceGate>, from: number, to: number, offset = 0) {
    const out: [number, string][] = [];
    for (let t = from; t < to; t += 0.25) {
      const id = gate.tick(at(t, 'running', t + offset), plan);
      if (id) out.push([t, id]);
    }
    return out;
  }

  it('says every line of the plan once', () => {
    const gate = createVoiceGate(seconds);
    gate.tick(at(0, 'countdown'), plan);
    expect(go(gate, 0, 119.9)).toEqual([
      [1, 'start-1'],
      [50, 'pre-add'],
    ]);
    expect(gate.finish(segments)).toBe('finish-2');
  });

  it('is quiet after a pause: the late line is dropped', () => {
    const gate = createVoiceGate(seconds);
    go(gate, 0, 49);
    gate.tick(at(49, 'paused'), plan);
    expect(go(gate, 49, 60)).toEqual([]);
  });

  it('is quiet after a skip and in a ride opened again', () => {
    const gate = createVoiceGate(seconds);
    go(gate, 0, 5);
    gate.skipped();
    expect(go(gate, 48, 60, -40)).toEqual([]);
    expect(go(createVoiceGate(seconds), 49, 60)).toEqual([]);
  });

  it('a replayed block does not break the gap, and the start is said once', () => {
    const gate = createVoiceGate(seconds);
    expect(go(gate, 0, 52)).toHaveLength(2);
    gate.skipped();
    expect(go(gate, 0, 10, 52)).toEqual([]);
  });

  it('a restarted block gets its announcement again only 5 minutes later', () => {
    const gate = createVoiceGate(seconds);
    expect(go(gate, 0, 52)).toHaveLength(2);
    // "Back" inside a block restarts it: the engine sends no event, the clock just goes back.
    expect(go(gate, 0, 60, 52)).toEqual([]);
    expect(go(gate, 0, 60, 400)).toEqual([[50, 'pre-add']]);
  });

  it('counts the same line over the time ridden: 3 times in 45 minutes', () => {
    const gate = createVoiceGate(seconds);
    const heard = [0, 400, 800, 1200, 3000].flatMap((offset) => go(gate, 0, 60, offset));
    expect(heard.filter(([, id]) => id === 'pre-add')).toHaveLength(4);
  });

  it('says nothing at the end when the last block was skipped', () => {
    const gate = createVoiceGate(seconds);
    go(gate, 0, 80);
    expect(gate.finish(segments)).toBeNull();
  });

  it('long lines are never said twice, and no more than the limit, whatever is replayed', () => {
    const gate = createVoiceGate(seconds);
    const long = VOICE_LINES.filter((id) => id.startsWith('long-'));
    const heard = [...long, ...long].filter((id, n) => {
      const line = { atSec: 5, key: `${n}`, id };
      let out: string | null = null;
      for (let t = 1; t < 7; t += 0.5) out ??= gate.tick(at(t, 'running', n * 400 + t), [line]);
      return out !== null;
    });
    expect(heard).toHaveLength(VOICE_LONG_MAX);
    expect(new Set(heard).size).toBe(VOICE_LONG_MAX);
  });

  it('names the trainer only while it may, with a neutral wording where there is one', () => {
    const say = (id: VoiceLineId, may: boolean) => {
      const gate = createVoiceGate(seconds);
      const line = [{ atSec: 5, key: 'k', id }];
      let out: string | null = null;
      for (let t = 0; t < 7; t += 0.5) out ??= gate.tick(at(t), line, () => may);
      return out;
    };
    expect(say('ease-trainer-3', true)).toBe('ease-trainer-3');
    expect(say('ease-trainer-3', false)).toBe('ease-trainer');
    expect(say('start-trainer-2', false)).toBe('start-2');
    expect(say('pre-ease-trainer', false)).toBeNull();
    // A line held back does not count as said: the next one needs no gap to it.
    const gate = createVoiceGate(seconds);
    const lines: VoiceLine[] = [
      { atSec: 5, key: 'a', id: 'pre-ease-trainer' },
      { atSec: 15, key: 'b', id: 'ease-trainer' },
    ];
    const heard: string[] = [];
    for (let t = 0; t < 20; t += 0.5) {
      const id = gate.tick(at(t), lines, (x) => x !== 'pre-ease-trainer');
      if (id) heard.push(id);
    }
    expect(heard).toEqual(['ease-trainer']);
  });

  it('praises no work that was skipped, also in a ride opened again', () => {
    const say = (id: VoiceLineId, skip: boolean, ridden = 0) => {
      const gate = createVoiceGate(seconds);
      if (skip) gate.skipped();
      let out: string | null = null;
      const line = [{ atSec: 45, key: 'k', id }];
      for (let t = 38; t < 48; t += 0.5) out ??= gate.tick(at(t, 'running', t - ridden), line);
      return out;
    };
    for (const id of ['long-after-1', 'long-after-2', 'long-cool-2'] as const) {
      expect(say(id, false)).toBe(id);
      expect(say(id, true)).toBeNull();
      // The clock is 30 s ahead of the time ridden: a part was skipped before the reload.
      expect(say(id, false, 30)).toBeNull();
    }
    expect(say('long-cool-3', true)).toBe('long-cool-3');
  });

  it('"that went well" is not said after a skip', () => {
    const easy = ride([{ durationSec: 60, effort: 3 }]);
    const end = (skip: boolean) => {
      const gate = createVoiceGate(seconds);
      if (skip) gate.skipped();
      for (let t = 0; t < 60; t += 0.5) gate.tick(at(t), []);
      return gate.finish(easy, 1);
    };
    expect(end(false)).toBe('finish-3');
    expect(end(true)).toBe('finish-1');
  });

  it('the closing line fits the last block', () => {
    expect(finishLine(ride([{ durationSec: 60, effort: 3 }]))).toBe('finish-1');
    expect(finishLine(ride([{ durationSec: 60, effort: 8 }]))).toBe('finish-2');
  });
});

describe('where the hands go', () => {
  const recorded = { ...seconds, ...Object.fromEntries(HAND_LINES.map((id) => [id, 2])) };
  const withHands = { ...base, seconds: recorded, hands: true };
  const handsIn = (plan: VoiceLine[]) => plan.filter((l) => l.id.includes('hands'));
  const change = ride([
    { durationSec: 120, effort: 5, hands: 1 },
    { durationSec: 120, effort: 5, hands: 2 },
  ]);

  it('is said at the change, when nothing else is', () => {
    expect(said(handsIn(buildVoicePlan(change, withHands)))).toEqual([[120.7, 'hands-2']]);
  });

  it('goes into one line with standing up', () => {
    const plan = buildVoicePlan(
      ride([
        { durationSec: 120, effort: 6, hands: 2 },
        { durationSec: 120, effort: 7, hands: 3, position: 'standing' },
      ]),
      withHands,
    );
    expect(ids(plan)).toEqual(['pre-stand-hands-3']);
  });

  it('is not called in jumps, seated and standing by turns', () => {
    const jumps = Array.from({ length: 8 }, (_, k): Part[] => [
      { durationSec: 15, effort: 6, hands: 2, rep: k + 1, reps: 8 },
      { durationSec: 15, effort: 6, hands: 3, rep: k + 1, reps: 8, position: 'standing' },
    ]).flat();
    const plan = buildVoicePlan(
      ride([{ durationSec: 120, effort: 6, hands: 2 }, ...jumps]),
      withHands,
    );
    expect(handsIn(plan)).toEqual([]);
  });

  it('stays silent with the hints off, and for a line that has no recording', () => {
    expect(handsIn(buildVoicePlan(change, { ...withHands, hands: false }))).toEqual([]);
    for (const w of builtIn) {
      const segments = flattenWorkout(w, undefined, 'knob');
      expect(buildVoicePlan(segments, { ...base, hands: true })).toEqual(
        buildVoicePlan(segments, base),
      );
    }
  });

  it('keeps the limits and the gaps in every built-in ride', () => {
    const broken: string[] = [];
    let heard = 0;
    for (const w of builtIn) {
      const segments = flattenWorkout(w, undefined, 'knob');
      for (const level of ['commands', 'tips'] as const) {
        const plan = buildVoicePlan(segments, { ...withHands, level });
        heard += handsIn(plan).length;
        plan.forEach((l, i) => {
          const next = plan[i + 1];
          const own = (x: VoiceLine) => x.id.startsWith('tabata');
          if (!next || (own(l) && own(next))) return;
          if (next.atSec < l.atSec + recorded[l.id]! + VOICE_GAP_SEC - 1e-6) {
            broken.push(`${w.id} ${l.atSec} ${l.id} ${next.id}`);
          }
        });
      }
    }
    expect(broken).toEqual([]);
    expect(heard).toBeGreaterThan(0);
  });
});
