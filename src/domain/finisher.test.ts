import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CADENCE_COACH_TAG } from './cadence-coach';
import { buildCountPlan } from './cadence-count';
import { buildCuePlan } from './coach';
import { buildVoicePlan, createVoiceGate, type VoiceLine, type VoiceLineId } from './coach-voice';
import { canAddTabata, finisherSec, hasFinisher, withTabata } from './finisher';
import { flattenWorkout, type Segment } from './segments';
import {
  totalDurationSec,
  workoutSchema,
  type Block,
  type SteadyBlock,
  type Workout,
} from './workout';

const steady = (id: string, durationSec: number, effort: number): SteadyBlock => ({
  kind: 'steady',
  id,
  durationSec,
  intensity: { effort: effort as 1 },
});

const ride = (blocks: Block[], over: Partial<Workout> = {}): Workout => ({
  id: 'w',
  name: 'W',
  description: '',
  category: 'freestyle',
  tags: [],
  source: { kind: 'user' },
  blocks,
  musicCues: [],
  fallbackPlaylist: [],
  schemaVersion: 1,
  updatedAt: '2026-12-27T00:00:00.000Z',
  ...over,
});

const ids = (w: Workout): string[] => w.blocks.map((b) => b.id);
const TABATA = 'finisher-tabata';
const REST = 'finisher-rest';

const dir = 'src/content/workouts';
const builtin = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => workoutSchema.parse(JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'))));

describe('withTabata', () => {
  it('goes in before the cool-down and adds 4 minutes, 8 times 20 s and 10 s', () => {
    const w = ride([steady('a', 300, 3), steady('b', 300, 6), steady('cool', 300, 2)]);
    const copy = structuredClone(w);
    const out = withTabata(w);
    expect(ids(out)).toEqual(['a', 'b', TABATA, 'cool']);
    expect(totalDurationSec(out) - totalDurationSec(w)).toBe(240);
    const added = flattenWorkout(out).slice(2, 18);
    expect(added.map((s) => s.durationSec)).toEqual(Array(8).fill([20, 10]).flat());
    expect(w).toEqual(copy);
  });

  it('goes last when the ride does not end with a cool-down', () => {
    expect(ids(withTabata(ride([steady('a', 300, 3), steady('b', 300, 6)])))).toEqual([
      'a',
      'b',
      TABATA,
    ]);
    // An easy ride all the way: its long last block is the ride, not a cool-down.
    expect(ids(withTabata(ride([steady('a', 300, 2), steady('b', 1800, 3)])))).toEqual([
      'a',
      'b',
      TABATA,
    ]);
    expect(ids(withTabata(ride([steady('a', 1800, 3)])))).toEqual(['a', TABATA]);
  });

  it('a last ramp down to easy is a cool-down', () => {
    const cool: Block = {
      kind: 'ramp',
      id: 'cool',
      durationSec: 300,
      from: { effort: 5 },
      to: { effort: 1 },
    };
    expect(ids(withTabata(ride([steady('a', 600, 5), cool])))).toEqual(['a', TABATA, 'cool']);
  });

  it('takes the cool-down the workout names', () => {
    const w = ride([steady('warm', 300, 3), steady('main', 600, 3), steady('cool', 300, 3)], {
      scaling: { warmupBlockId: 'warm', cooldownBlockId: 'cool' },
    });
    expect(ids(withTabata(w))).toEqual(['warm', 'main', TABATA, 'cool']);
  });

  it('adds a minute of rest when the part before it is hard', () => {
    const w = ride([steady('a', 300, 3), steady('hard', 120, 8), steady('cool', 300, 2)]);
    const out = withTabata(w);
    expect(ids(out)).toEqual(['a', 'hard', REST, TABATA, 'cool']);
    expect(totalDurationSec(out) - totalDurationSec(w)).toBe(300);
    expect(finisherSec(flattenWorkout(out))).toBe(300);
    expect(finisherSec(flattenWorkout(w))).toBe(0);
  });

  it('a hard series that ends on a short rest is hard, one that ends on a minute off is not', () => {
    const series = (restSec: number): Workout =>
      ride([
        steady('a', 300, 3),
        {
          kind: 'repeat',
          id: 'r',
          times: 4,
          blocks: [steady('on', 40, 8), steady('off', restSec, 2)],
        },
        steady('cool', 300, 1),
      ]);
    expect(ids(withTabata(series(20)))).toContain(REST);
    expect(ids(withTabata(series(60)))).not.toContain(REST);
  });

  it('is not offered where the music or a test leads the ride, nor twice', () => {
    const blocks = [steady('a', 300, 3), steady('b', 300, 6)];
    expect(canAddTabata(ride(blocks))).toBe(true);
    for (const w of [
      ride(blocks, { format: 'songs' }),
      ride(blocks, { songs: [{ id: 's', firstBlockId: 'a', lastBlockId: 'b' }] }),
      ride(blocks, { silenceLastSec: 60 }),
      ride(blocks, { id: 'ftp-test-20' }),
      withTabata(ride(blocks)),
    ]) {
      expect(canAddTabata(w)).toBe(false);
      expect(withTabata(w)).toBe(w);
    }
  });

  it('sets no target cadence in a workout scored on cadence', () => {
    const w = ride([steady('a', 300, 3)], { tags: [CADENCE_COACH_TAG] });
    expect(flattenWorkout(withTabata(w)).every((s) => s.rpm === undefined)).toBe(true);
  });

  it('gives a valid workout for every built-in one, with its cool-down kept last', () => {
    const offered = builtin.filter(canAddTabata);
    expect(offered.length).toBeGreaterThan(50);
    for (const w of offered) {
      const out = withTabata(w);
      expect(workoutSchema.safeParse(out).success, w.id).toBe(true);
      expect(hasFinisher(out)).toBe(true);
      const extra = totalDurationSec(out) - totalDurationSec(w);
      expect([240, 300], w.id).toContain(extra);
      if (w.scaling) expect(ids(out).at(-1), w.id).toBe(w.scaling.cooldownBlockId);
    }
  });
});

describe('the coach before a Tabata', () => {
  const segments = flattenWorkout(
    withTabata(ride([steady('a', 600, 3), steady('b', 300, 5), steady('cool', 300, 2)])),
  );

  it('announces it once, 10 s ahead', () => {
    const cues = buildCuePlan(segments).filter((c) => c.cue.kind === 'preFinisher');
    expect(cues).toEqual([
      { atSec: 890, key: 'pre:1', cue: { kind: 'preFinisher', finisher: 'tabata', inSec: 10 } },
    ]);
  });
});

describe('the voice in a Tabata', () => {
  const manifest = JSON.parse(readFileSync('src/client/voice/manifest.json', 'utf8')) as {
    seconds: Record<string, Record<VoiceLineId, number>>;
  };
  const ridden = (lastEffort: number, lastSec = 300) =>
    flattenWorkout(
      withTabata(
        ride([steady('a', 600, 3), steady('b', lastSec, lastEffort), steady('cool', 300, 2)]),
      ),
    );
  const planOf = (segments: Segment[], seed = 0, pack = 'pl-m') =>
    buildVoicePlan(segments, { seconds: manifest.seconds[pack]!, level: 'tips', knob: true, seed });
  const own = (plan: VoiceLine[]) =>
    plan
      .filter((l) => l.id.startsWith('tabata-'))
      .map((l) => l.id.replace(/^tabata-(.+)-\d$/, '$1'));
  const ROUNDS = 'go off go off go off go half go off go off go off last done'.split(' ');

  it('announces it, explains it, and calls every round, halfway, the last one and the end', () => {
    const plan = planOf(ridden(5));
    expect(own(plan)).toEqual(['next', 'how', ...ROUNDS]);
    expect(plan.find((l) => l.id.startsWith('tabata-next'))!.atSec).toBe(884);
  });

  it('speaks of the rest when there is one, as it begins', () => {
    const plan = planOf(ridden(8));
    expect(own(plan)).toEqual(['rest', 'how', ...ROUNDS]);
    expect(plan.find((l) => l.id.startsWith('tabata-rest'))!.atSec).toBeCloseTo(900.7);
  });

  it('a short block before it has room for the announcement alone, a tiny one for none', () => {
    expect(own(planOf(ridden(5, 14)))).toEqual(['next', ...ROUNDS]);
    expect(own(planOf(ridden(5, 5)))).toEqual(ROUNDS);
  });

  it('never talks over itself, the sound of a change or the beeps, in any voice', () => {
    for (const pack of Object.keys(manifest.seconds)) {
      const seconds = manifest.seconds[pack]!;
      for (const effort of [5, 8]) {
        for (let seed = 0; seed < 12; seed++) {
          const segments = ridden(effort);
          const plan = planOf(segments, seed, pack);
          plan.forEach((line, i) => {
            const end = line.atSec + seconds[line.id];
            const next = plan[i + 1];
            if (next) expect(end, `${pack} ${line.id}`).toBeLessThan(next.atSec);
            if (!line.id.startsWith('tabata-')) return;
            const seg = segments.findLast((s) => s.startSec <= line.atSec)!;
            expect(line.atSec - seg.startSec).toBeGreaterThan(0.66);
            expect(end).toBeLessThan(seg.startSec + seg.durationSec - 3);
          });
        }
      }
    }
  });

  it('no cadence is counted in during the rounds', () => {
    const slow = { ...steady('b', 300, 5), rpm: 60 };
    const segments = flattenWorkout(
      withTabata(ride([steady('a', 600, 3), slow, steady('cool', 300, 2)])),
    );
    const seconds = manifest.seconds['pl-m']!;
    expect(buildCountPlan(segments, planOf(segments), { seconds })).toEqual([]);
  });

  it('takes turns between the wordings, and in another order from ride to ride', () => {
    const orders = new Set<string>();
    for (let seed = 0; seed < 20; seed++) {
      const ids = planOf(ridden(5), seed).map((l) => l.id);
      for (const kind of ['tabata-go', 'tabata-off']) {
        const said = ids.filter((id) => id.startsWith(kind));
        said.forEach((id, i) => expect(id).not.toBe(said[i + 1]));
      }
      orders.add(ids.filter((id) => id.startsWith('tabata-go')).join());
    }
    expect(orders.size).toBeGreaterThan(3);
  });

  it('is said in the ride, and the cool-down keeps its own lines and the closing one', () => {
    const segments = ridden(5);
    const seconds = manifest.seconds['en-f']!;
    const plan = planOf(segments, 0, 'en-f');
    const gate = createVoiceGate(seconds);
    const said: VoiceLineId[] = [];
    const total = segments.at(-1)!.startSec + segments.at(-1)!.durationSec;
    for (let t = 0; t < total; t += 0.25) {
      const i = segments.findLastIndex((s) => s.startSec <= t);
      const seg = segments[i]!;
      const id = gate.tick(
        {
          status: 'running',
          segmentIndex: i,
          workoutElapsedSec: t,
          segmentElapsedSec: t - seg.startSec,
          segmentRemainingSec: seg.startSec + seg.durationSec - t,
        },
        plan,
      );
      if (id) said.push(id);
    }
    expect(said).toEqual(plan.map((l) => l.id));
    expect(gate.finish(segments)).toMatch(/^finish-/);
  });
});
