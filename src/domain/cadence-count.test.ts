import { describe, expect, it } from 'vitest';
import manifest from '../client/voice/manifest.json';
import {
  beatSec,
  buildCountPlan,
  COUNT_DELTA_RPM,
  COUNT_GAP_SEC,
  COUNT_MAX_SEC,
  createClipPicker,
  createCountGate,
  measureOnset,
  scheduleCount,
  type CountClip,
  type CountClipId,
} from './cadence-count';
import { TONE_SEC, type VoiceLine, type VoiceLineId } from './coach-voice';
import type { Segment } from './segments';
import type { EngineState } from './session-engine';

const seconds = manifest.seconds['en-f'];

/** Blocks of [seconds, rpm]. */
function ride(...blocks: [number, number | undefined][]): Segment[] {
  let startSec = 0;
  return blocks.map(([durationSec, rpm], index) => {
    const seg = { index, startSec, durationSec, kind: 'steady', effortStart: 4, effortEnd: 4 };
    startSec += durationSec;
    return { ...seg, ...(rpm === undefined ? {} : { rpm }) } as Segment;
  });
}
const line = (atSec: number, id: VoiceLineId): VoiceLine => ({ atSec, id, key: `${id}${atSec}` });
const plan = (segments: Segment[], lines: VoiceLine[] = [], silenceLastSec = 0) =>
  buildCountPlan(segments, lines, { seconds, silenceLastSec });

describe('where it counts', () => {
  it('at a change of target of 15 rpm or more, up or down', () => {
    expect(plan(ride([60, 80], [60, 80 + COUNT_DELTA_RPM], [60, 80]))).toEqual([
      { atSec: 60 + TONE_SEC, rpm: 95 },
      { atSec: 120 + TONE_SEC, rpm: 80 },
    ]);
    expect(plan(ride([60, 80], [60, 94]))).toEqual([]);
  });

  it('not without a target before and after, in a free test, or in a short block', () => {
    expect(plan(ride([60, undefined], [60, 100], [60, undefined]))).toEqual([]);
    expect(plan(ride([60, 80], [13, 100]))).toEqual([]);
    const test = ride([60, 80], [60, 100]);
    test[1]!.freeTest = true;
    expect(plan(test)).toEqual([]);
  });

  it('takes the place of the cadence command; waits for any other line at the change', () => {
    const segments = ride([60, 80], [60, 100]);
    expect(plan(segments, [line(60 + TONE_SEC, 'cad-up')])[0]!.atSec).toBe(60 + TONE_SEC);
    const late = plan(segments, [line(60 + TONE_SEC, 'add-1')])[0]!.atSec;
    expect(late).toBeCloseTo(60 + TONE_SEC + seconds['add-1'] + 0.6);
  });

  it('gives way to a line that would overlap, and to the closing silence', () => {
    const segments = ride([60, 80], [60, 100]);
    expect(plan(segments, [line(66, 'form-1')])).toEqual([]);
    expect(plan(segments, [line(59.5, 'pre-cad-up')])).toEqual([]);
    expect(plan(segments, [line(50, 'pre-cad-up'), line(75, 'form-1')])).toHaveLength(1);
    expect(plan(segments, [], 55)).toEqual([]);
  });
});

describe('when it is due', () => {
  const state = (t: number, extra: Partial<EngineState> = {}): EngineState =>
    ({
      status: 'running',
      workoutElapsedSec: t,
      riddenSec: t,
      segmentRemainingSec: 60,
      ...extra,
    }) as EngineState;
  const counts = [60, 200, 280].map((atSec) => ({ atSec, rpm: 90 }));
  type Gate = ReturnType<typeof createCountGate>;
  const run = (gate: Gate, from: number, to: number, lines: VoiceLine[] = []): number[] => {
    const at: number[] = [];
    for (let t = from; t < to; t += 0.25) {
      if (gate.tick(state(t), counts, lines, true)) {
        gate.started();
        at.push(t);
      }
    }
    return at;
  };

  it(`at most once in ${COUNT_GAP_SEC} s`, () => {
    expect(run(createCountGate(), 0, 400)).toEqual([60, 280]);
  });

  it('a count that could not start does not use up the limit', () => {
    const gate = createCountGate();
    run(gate, 0, 59);
    expect(gate.tick(state(60), counts, [], true)).not.toBeNull();
    expect(run(gate, 199, 201)).toEqual([]); // the clock jumped to here: quiet
    expect(run(gate, 201, 300)).toEqual([280]);
  });

  it('waits for a line being said, then gives up', () => {
    const gate = createCountGate();
    run(gate, 0, 60);
    expect(gate.tick(state(60), counts, [], false)).toBeNull();
    expect(gate.tick(state(61), counts, [], true)).not.toBeNull();
    expect(gate.tick(state(62), counts, [], true)).toBeNull();
  });

  it('never runs into the next line or the beeps', () => {
    expect(run(createCountGate(), 0, 100, [line(68, 'form-1')])).toEqual([]);
    const gate = createCountGate();
    run(gate, 0, 60);
    expect(gate.tick(state(60, { segmentRemainingSec: 11 }), counts, [], true)).toBeNull();
  });

  it('is quiet right after a skip and a pause', () => {
    const skipped = createCountGate();
    run(skipped, 0, 59.5);
    skipped.skipped();
    expect(run(skipped, 59.5, 70)).toEqual([]);
    const paused = createCountGate();
    run(paused, 0, 59.5);
    paused.tick(state(59.5, { status: 'paused' }), counts, [], true);
    expect(run(paused, 59.5, 70)).toEqual([]);
  });
});

describe('the phrase', () => {
  const onsets: Record<string, number> = { one: 0.01, two: 0.15, end: 0.09, lead: 0.05, rpm: 0.1 };
  const lengths: Record<string, number> = { one: 0.33, two: 0.3, end: 1.3, lead: 1.4, rpm: 1.7 };
  const kind = (id: CountClipId): string => id.split('-')[1]!;
  const clip = (id: CountClipId): CountClip => ({
    durationSec: lengths[kind(id)]!,
    onsetSec: onsets[kind(id)]!,
  });
  const phrase = (rpm: number) => scheduleCount(rpm, clip, createClipPicker());

  it('a word for every half turn up to 80 rpm, for every turn above', () => {
    expect(beatSec(60)).toBe(0.5);
    expect(beatSec(80)).toBe(0.375);
    expect(beatSec(81)).toBeCloseTo(0.741, 3);
    expect(beatSec(90)).toBeCloseTo(0.667, 3);
  });

  it.each([45, 60, 72, 80, 81, 90, 100, 115, 125])('%i rpm: even beats, one-two, ~8 s', (rpm) => {
    const all = phrase(rpm);
    const counted = all.filter((c) => /^(one|two|end)$/.test(kind(c.id)));
    const heard = counted.map((c) => c.atSec + clip(c.id).onsetSec);
    heard.slice(1).forEach((t, i) => expect(t - heard[i]!).toBeCloseTo(beatSec(rpm), 9));
    counted.slice(0, -1).forEach((c, i) => expect(kind(c.id)).toBe(i % 2 ? 'two' : 'one'));
    expect(counted.length % 2).toBe(1); // pairs, then the ending
    const last = all.at(-1)!;
    const length = last.atSec + clip(last.id).durationSec;
    expect(length).toBeGreaterThan(6.5);
    expect(length).toBeLessThanOrEqual(COUNT_MAX_SEC);
    expect(all.every((c) => c.atSec >= 0)).toBe(true);
  });

  it('says the number only when exactly that one is recorded', () => {
    const number = (rpm: number) => phrase(rpm).find((c) => kind(c.id) === 'rpm')?.id;
    expect(number(90)).toBe('count-rpm-90');
    expect(number(92)).toBeUndefined();
    expect(number(55)).toBeUndefined();
    expect(number(120)).toBeUndefined();
  });

  it('never picks the same recording twice in a row', () => {
    const pick = createClipPicker(() => 0);
    const runs = [90, 90, 90, 90].map((rpm) => scheduleCount(rpm, clip, pick).map((c) => c.id));
    for (const of of ['lead', 'end', 'one', 'two']) {
      const ids = runs.flat().filter((id) => kind(id) === of);
      expect(ids.slice(1).some((id, i) => id === ids[i])).toBe(false);
    }
  });

  it('finds where the word begins after silence and a quiet breath', () => {
    const rate = 44100;
    const samples = Float32Array.from({ length: rate * 0.3 }, (_, i) => {
      const level = i < rate * 0.05 ? 0 : i < rate * 0.12 ? 0.05 : 0.8;
      return level * Math.sin((2 * Math.PI * 200 * i) / rate);
    });
    expect(Math.abs(measureOnset(samples, rate) - 0.12)).toBeLessThan(0.006);
    expect(measureOnset(new Float32Array(100), rate)).toBe(0);
  });
});
