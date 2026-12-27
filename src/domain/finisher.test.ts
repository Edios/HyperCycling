import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CADENCE_COACH_TAG } from './cadence-coach';
import { buildCuePlan } from './coach';
import { buildVoicePlan, VOICE_LINES, type VoiceLineId } from './coach-voice';
import { canAddTabata, finisherSec, hasFinisher, withTabata } from './finisher';
import { flattenWorkout } from './segments';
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
    withTabata(ride([steady('a', 300, 3), steady('b', 300, 5), steady('cool', 300, 2)])),
  );

  it('announces it once, 10 s ahead', () => {
    const cues = buildCuePlan(segments).filter((c) => c.cue.kind === 'preFinisher');
    expect(cues).toEqual([
      { atSec: 590, key: 'pre:1', cue: { kind: 'preFinisher', finisher: 'tabata', inSec: 10 } },
    ]);
  });

  it('has no recording of its own yet: the voice announces a hard effort', () => {
    const seconds = Object.fromEntries(VOICE_LINES.map((id) => [id, 2])) as Record<
      VoiceLineId,
      number
    >;
    const plan = buildVoicePlan(segments, { seconds, level: 'commands', knob: true });
    expect(plan.find((l) => l.atSec === 590)?.id).toMatch(/^pre-attack/);
  });
});
