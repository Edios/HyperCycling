import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const sources: {
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  onended?: () => void;
}[] = [];

beforeEach(() => {
  vi.resetModules();
  sources.length = 0;
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running';
      currentTime = 10;
      destination = {};
      createGain = () => ({ gain: { value: 1 }, connect: () => undefined });
      createBufferSource = () => {
        const source = { start: vi.fn(), stop: vi.fn(), connect: () => undefined };
        sources.push(source);
        return source;
      };
    },
  );
});
afterEach(() => void vi.unstubAllGlobals());

const buffer = {} as AudioBuffer;
const phrase = [0, 1.25, 1.75].map((atSec) => ({ buffer, atSec }));

it('puts a phrase on the audio clock and ends it with its last recording', async () => {
  const { playPhrase } = await import('./player');
  const onEnd = vi.fn();
  expect(playPhrase(phrase, 1, onEnd)).toBe(true);
  const at = sources.map((s) => s.start.mock.calls[0]![0] as number);
  expect(at[1]! - at[0]!).toBeCloseTo(1.25, 9);
  expect(at[2]! - at[1]!).toBeCloseTo(0.5, 9);
  expect(at[0]).toBeGreaterThan(10);
  sources[0]!.onended!();
  sources[1]!.onended!();
  expect(onEnd).not.toHaveBeenCalled();
  sources[2]!.onended!();
  expect(onEnd).toHaveBeenCalledTimes(1);
});

it('stopping cuts every part, also those not heard yet', async () => {
  const { playPhrase, stopVoice } = await import('./player');
  const onEnd = vi.fn();
  playPhrase(phrase, 1, onEnd);
  stopVoice();
  expect(sources.every((s) => s.stop.mock.calls.length === 1)).toBe(true);
  sources.forEach((s) => s.onended!());
  expect(onEnd).toHaveBeenCalledTimes(1);
});
