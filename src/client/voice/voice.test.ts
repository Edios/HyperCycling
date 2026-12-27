import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VOICE_LINES } from '../../domain/coach-voice';
import { settingsSchema, DEFAULT_SETTINGS, resolveCoachVoice } from '../../domain/settings';
import { createDuck, DUCK_SHARE } from './duck';
import { loadPack, packFor } from './files';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ducking', () => {
  beforeEach(() => void vi.useFakeTimers());

  it('goes down to 40% in 0.3 s and back in 0.6 s', () => {
    const seen: number[] = [];
    const duck = createDuck((s) => seen.push(s));
    duck.down();
    vi.advanceTimersByTime(300);
    expect(seen.at(-1)).toBe(DUCK_SHARE);
    duck.up();
    vi.advanceTimersByTime(480);
    expect(seen.at(-1)).toBeLessThan(1);
    vi.advanceTimersByTime(120);
    expect(seen.at(-1)).toBe(1);
  });

  it('follows the clock when timers come late (a throttled tab)', () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const seen: number[] = [];
    const duck = createDuck((s) => seen.push(s));
    duck.down();
    now = 1000;
    vi.advanceTimersByTime(60);
    expect(seen).toEqual([DUCK_SHARE]);
    duck.up();
    now = 1300;
    vi.advanceTimersByTime(60);
    expect(seen.at(-1)).toBeCloseTo(0.7);
  });

  it('comes back at once when the ride screen closes; unused, it never touches the music', () => {
    const seen: number[] = [];
    const duck = createDuck((s) => seen.push(s));
    duck.up();
    duck.reset();
    vi.advanceTimersByTime(1000);
    expect(seen).toEqual([]);
    duck.down();
    vi.advanceTimersByTime(120);
    duck.reset();
    expect(seen.at(-1)).toBe(1);
  });
});

describe('recordings', () => {
  it('a failed file is left out and a page instead of audio is not kept', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const put = vi.fn(() => Promise.resolve());
    vi.stubGlobal('caches', {
      open: () => Promise.resolve({ match: () => Promise.resolve(undefined), put }),
    });
    vi.stubGlobal('fetch', (url: string) =>
      Promise.resolve(
        new Response('x', {
          status: url.endsWith('/add-1.mp3') ? 404 : 200,
          headers: { 'content-type': url.endsWith('/add-2.mp3') ? 'text/html' : 'audio/mpeg' },
        }),
      ),
    );
    const got: string[] = [];
    await loadPack(packFor('pl', 'female'), (id) => void got.push(id));
    expect(got.sort()).toEqual(VOICE_LINES.filter((id) => !/^add-[12]$/.test(id)).sort());
    expect(put).toHaveBeenCalledTimes(VOICE_LINES.length - 2);
  });
});

describe('setting', () => {
  it('is off by default, with the female voice ready', () => {
    expect(resolveCoachVoice(DEFAULT_SETTINGS)).toMatchObject({
      on: false,
      voice: 'female',
      level: 'commands',
    });
  });

  it('a damaged value is dropped on its own', () => {
    const parsed = settingsSchema.parse({ ...DEFAULT_SETTINGS, coachVoice: { on: 'yes' } });
    expect(parsed.coachVoice).toBeUndefined();
    expect(parsed.sounds).toBe(true);
  });
});
