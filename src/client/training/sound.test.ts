import { describe, expect, it, vi } from 'vitest';
import { createSound, primeSound, sectionSound } from './sound';
import type { Segment } from '../../domain/segments';

interface FakeOsc {
  type: string;
  frequency: { value: number };
  connect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

function fakeContext() {
  const oscs: FakeOsc[] = [];
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  const ctx = {
    currentTime: 10,
    state: 'running',
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    createOscillator: vi.fn(() => {
      const o: FakeOsc = {
        type: '',
        frequency: { value: 0 },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscs.push(o);
      return o;
    }),
    createGain: vi.fn(() => ({ gain: param(), connect: vi.fn() })),
  };
  return { ctx: ctx as unknown as AudioContext, oscs, raw: ctx };
}

describe('createSound', () => {
  it('tick is a 660 Hz sine of 120 ms', () => {
    const { ctx, oscs } = fakeContext();
    createSound(ctx).tick();
    expect(oscs).toHaveLength(1);
    expect(oscs[0]?.type).toBe('sine');
    expect(oscs[0]?.frequency.value).toBe(660);
    expect(oscs[0]?.start).toHaveBeenCalledWith(10);
    expect(oscs[0]?.stop).toHaveBeenCalledWith(10 + 0.12 + 0.02);
  });

  it('segment is 880 Hz for 250 ms', () => {
    const { ctx, oscs } = fakeContext();
    createSound(ctx).segment('go');
    expect(oscs[0]?.frequency.value).toBe(880);
    expect(oscs[0]?.stop).toHaveBeenCalledWith(10 + 0.25 + 0.02);
  });

  it('finish plays three rising tones', () => {
    const { ctx, oscs } = fakeContext();
    createSound(ctx).finish();
    const freqs = oscs.map((o) => o.frequency.value);
    expect(freqs).toHaveLength(3);
    expect(freqs[0]).toBeLessThan(freqs[1] ?? 0);
    expect(freqs[1]).toBeLessThan(freqs[2] ?? 0);
  });

  it('is silent when disabled', () => {
    const { ctx, oscs } = fakeContext();
    const s = createSound(ctx);
    s.setEnabled(false);
    s.tick();
    s.segment('up');
    s.finish();
    expect(oscs).toHaveLength(0);
    s.setEnabled(true);
    s.tick();
    expect(oscs).toHaveLength(1);
  });

  it('survives a missing AudioContext', () => {
    const s = createSound();
    expect(() => {
      s.unlock();
      s.tick();
    }).not.toThrow();
  });

  it('dispose closes the context', () => {
    const { ctx, raw } = fakeContext();
    (raw as unknown as { close: () => Promise<void> }).close = vi.fn(() => Promise.resolve());
    createSound(ctx).dispose();
    expect((raw as unknown as { close: ReturnType<typeof vi.fn> }).close).toHaveBeenCalled();
  });

  it('unlock resumes a suspended context', () => {
    const { ctx, raw } = fakeContext();
    raw.state = 'suspended';
    createSound(ctx).unlock();
    expect(raw.resume).toHaveBeenCalled();
  });
});

describe('sectionSound', () => {
  const seg = (effort: number, ftpPct: number) =>
    ({
      effortStart: effort,
      effortEnd: effort,
      ftpPctStart: ftpPct,
      ftpPctEnd: ftpPct,
    }) as Segment;

  it('follows the direction of the effort', () => {
    expect(sectionSound(seg(3, 55), seg(7, 95))).toBe('up');
    expect(sectionSound(seg(7, 95), seg(3, 55))).toBe('down');
    expect(sectionSound(seg(5, 75), seg(5, 76))).toBe('go');
    expect(sectionSound(undefined, seg(5, 75))).toBe('go');
  });
});

// Last: the decoded files stay for the life of the module.
describe('sound files', () => {
  function fileContext() {
    const base = fakeContext();
    const started: string[] = [];
    Object.assign(base.raw, {
      close: vi.fn(() => Promise.resolve()),
      decodeAudioData: vi.fn((data: ArrayBuffer) =>
        Promise.resolve({ name: new TextDecoder().decode(data), duration: 1.3 }),
      ),
      createBufferSource: vi.fn(() => {
        const source = {
          buffer: null as { name: string } | null,
          connect: vi.fn(),
          start: () => started.push(source.buffer?.name ?? ''),
        };
        return source;
      }),
    });
    return { ...base, started };
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('beeps while a file fails to load, then plays the files', async () => {
    const fetchMock = vi.fn(() => Promise.reject(new Error('offline')));
    vi.stubGlobal('fetch', fetchMock);
    const { ctx, oscs, started } = fileContext();
    const s = createSound(ctx);
    s.unlock();
    await settle();
    s.tick();
    expect(oscs).toHaveLength(1);
    expect(started).toEqual([]);
    await settle();

    fetchMock.mockImplementation(((url: string) =>
      Promise.resolve(new Response(url.split('/').pop()))) as never);
    s.unlock();
    await settle();
    s.tick();
    s.segment('up');
    s.segment('down');
    s.segment('go');
    s.finish();
    expect(started).toEqual(['tick.mp3', 'up.mp3', 'down.mp3', 'go.mp3', 'finish.mp3']);
    expect(oscs).toHaveLength(1);
    s.setEnabled(false);
    s.tick();
    expect(started).toHaveLength(5);
    vi.unstubAllGlobals();
  });

  it('lets a playing file end before the context closes', () => {
    vi.useFakeTimers();
    const { ctx, raw } = fileContext();
    const s = createSound(ctx);
    s.finish();
    s.dispose();
    const close = (raw as unknown as { close: ReturnType<typeof vi.fn> }).close;
    expect(close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1300);
    expect(close).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('primeSound survives a missing AudioContext', () => {
    expect(() => primeSound()).not.toThrow();
  });
});
