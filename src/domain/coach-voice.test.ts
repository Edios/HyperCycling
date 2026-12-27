import { describe, expect, it } from 'vitest';
import manifest from '../client/voice/manifest.json';
import { PRE_LEAD_SEC } from './coach';
import {
  buildVoicePlan,
  createVoiceGate,
  finishLine,
  VOICE_GAP_SEC,
  VOICE_LINES,
  VOICE_MAX_LINES,
  VOICE_WINDOW_SEC,
  type VoiceLine,
  type VoicePlanOptions,
} from './coach-voice';
import type { EngineState } from './session-engine';
import { flattenWorkout, type Segment } from './segments';
import { workoutSchema, type Workout } from './workout';

const seconds = manifest.seconds['pl-m'];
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
        { durationSec: 60, effort: 4 },
      ]),
      base,
    );
    expect(said(plan)).toEqual([
      [1, 'start-1'],
      [60 - PRE_LEAD_SEC, 'pre-add'],
      [120 - PRE_LEAD_SEC, 'pre-ease'],
    ]);
  });

  it('gives the command itself when there is no room for an announcement', () => {
    const plan = buildVoicePlan(
      ride([
        { durationSec: 8, effort: 6 },
        { durationSec: 60, effort: 8 },
      ]),
      base,
    );
    expect(said(plan)).toEqual([[8.4, 'add-1']]);
  });

  it('never tells a trainer rider to turn a knob', () => {
    const segments = ride([
      { durationSec: 60, effort: 3 },
      { durationSec: 60, effort: 5 },
      { durationSec: 60, effort: 4 },
    ]);
    expect(ids(buildVoicePlan(segments, { ...base, knob: false, seed: 1 }))).toEqual([
      'start-2',
      'add-trainer',
      'ease-trainer',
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
    expect(plan.find((l) => l.id === 'last')?.atSec).toBe(420.4);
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

  it('keeps its limits and stays off the beeps in every built-in workout', () => {
    expect(builtIn.length).toBeGreaterThan(20);
    const broken: string[] = [];
    for (const w of builtIn) {
      for (const knob of [true, false]) {
        const segments = flattenWorkout(w, undefined, knob ? 'knob' : 'smart');
        for (const level of ['commands', 'tips'] as const) {
          const plan = buildVoicePlan(segments, { seconds, level, knob, silenceLastSec: 30 });
          plan.forEach((l, i) => {
            const end = l.atSec + seconds[l.id];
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

  it('a restarted block gets its announcement again', () => {
    const gate = createVoiceGate(seconds);
    expect(go(gate, 0, 52)).toHaveLength(2);
    // "Back" inside a block restarts it: the engine sends no event, the clock just goes back.
    expect(go(gate, 0, 60, 52)).toEqual([[50, 'pre-add']]);
  });

  it('says nothing at the end when the last block was skipped', () => {
    const gate = createVoiceGate(seconds);
    go(gate, 0, 80);
    expect(gate.finish(segments)).toBeNull();
  });

  it('the closing line fits the last block', () => {
    expect(finishLine(ride([{ durationSec: 60, effort: 3 }]))).toBe('finish-1');
    expect(finishLine(ride([{ durationSec: 60, effort: 8 }]))).toBe('finish-2');
  });
});
