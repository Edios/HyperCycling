import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrackRef } from '../../domain/workout';
import type { YTNamespace, YTPlayerEvent, YTPlayerOptions } from '../youtube/loadIframeApi';
import {
  createYoutubeMusicProvider,
  PLAY_START_TIMEOUT_MS,
  PRELOAD_TIMEOUT_MS,
  STALL_TIMEOUT_MS,
  type YoutubeMusicProvider,
} from './youtube-provider';

const track = (id: string): TrackRef => ({ provider: 'youtube', id, title: id, startAtSec: 0 });

interface FakePlayer {
  opts: YTPlayerOptions;
  calls: string[];
  volumes: number[];
  ready(): void;
  state(data: number): void;
  error(code: number): void;
  /** The browser refuses to start without a tap. */
  blocked(): void;
}

let players: FakePlayer[];
let autoReady: boolean;
let autoPlay: boolean;
/** What the fake player says about its clock (the song clock test). */
let clockState = { state: 1, time: 0, video: undefined as string | undefined };

function makeApi(): YTNamespace {
  return {
    Player: class {
      constructor(el: HTMLElement, opts: YTPlayerOptions) {
        el.replaceWith(document.createElement('iframe'));
        const calls: string[] = [];
        const volumes: number[] = [];
        const self = {
          loadVideoById: (o: { videoId: string; startSeconds?: number }) => {
            calls.push(`load:${o.videoId}@${o.startSeconds ?? 0}`);
            if (autoPlay) queueMicrotask(() => opts.events?.onStateChange?.(event(1)));
          },
          setVolume: (v: number) => {
            calls.push(`volume:${v}`);
            volumes.push(v);
          },
          playVideo: () => calls.push('play'),
          pauseVideo: () => calls.push('pause'),
          mute: () => calls.push('mute'),
          unMute: () => calls.push('unmute'),
          seekTo: (s: number) => calls.push(`seek:${s}`),
          destroy: () => calls.push('destroy'),
          getPlayerState: () => clockState.state,
          getCurrentTime: () => clockState.time,
          getVideoData: () => ({ video_id: clockState.video }),
        };
        const event = (data?: number): YTPlayerEvent => ({
          target: self,
          ...(data !== undefined ? { data } : {}),
        });
        const fake: FakePlayer = {
          opts,
          calls,
          volumes,
          ready: () => opts.events?.onReady?.(event()),
          state: (d) => opts.events?.onStateChange?.(event(d)),
          blocked: () => opts.events?.onAutoplayBlocked?.(event()),
          error: (c) => opts.events?.onError?.(event(c)),
        };
        players.push(fake);
        if (autoReady) {
          queueMicrotask(() => {
            fake.ready();
            if (autoPlay) fake.state(1);
          });
        }
      }
    } as unknown as YTNamespace['Player'],
  };
}

let provider: YoutubeMusicProvider;
let clock = 0;
const sleep = vi.fn((ms: number) => {
  clock += ms;
  return Promise.resolve();
});
const now = () => clock;

beforeEach(() => {
  players = [];
  autoReady = true;
  autoPlay = true;
  clockState = { state: 1, time: 0, video: undefined };
  sleep.mockClear();
  clock = 0;
  provider = createYoutubeMusicProvider({
    loadApi: () => Promise.resolve(makeApi()),
    sleep,
    now,
  });
});

afterEach(() => {
  provider.dispose();
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('YouTube music provider', () => {
  it('reads the song clock from the player only while the asked-for video plays', async () => {
    await provider.connect();
    expect(provider.position?.()).toBeUndefined(); // no player yet
    await provider.play(track('abc'), 30);
    clockState = { state: 1, time: 31.25, video: 'abc' };
    expect(provider.position?.()).toBe(31.25);
    clockState = { state: 1, time: 5, video: 'advert00000' }; // something else in the player
    expect(provider.position?.()).toBeUndefined();
    clockState = { state: 3, time: 31.5, video: 'abc' }; // buffering
    expect(provider.position?.()).toBeUndefined();
    clockState = { state: 1, time: 32, video: 'abc' };
    await provider.pause();
    expect(provider.position?.()).toBeUndefined();
  });

  it('is not ready until connected, and refuses to play before that', async () => {
    expect(provider.kind).toBe('youtube');
    expect(provider.isReady()).toBe(false);
    await expect(provider.play(track('abc'), 0)).rejects.toThrow(/not connected/);
    await provider.connect();
    expect(provider.isReady()).toBe(true);
  });

  it('a failing API load rejects connect and stays not ready', async () => {
    const broken = createYoutubeMusicProvider({
      loadApi: () => Promise.reject(new Error('blocked')),
    });
    await expect(broken.connect()).rejects.toThrow('blocked');
    expect(broken.isReady()).toBe(false);
  });

  it('keeps the frame where its parent puts it, 200 x 200, when it is visible', async () => {
    const slot = document.createElement('div');
    document.body.appendChild(slot);
    const seen = createYoutubeMusicProvider({
      loadApi: () => Promise.resolve(makeApi()),
      parent: slot,
      visible: true,
    });
    await seen.connect();
    await seen.play(track('abc'), 0);
    const frame = slot.querySelector<HTMLElement>('[data-testid="music-player-frame"]');
    expect(frame).not.toBeNull();
    expect(frame?.style.width).toBe('200px');
    expect(frame?.style.height).toBe('200px');
    expect(frame?.style.left).toBe('');
    expect(frame?.getAttribute('aria-hidden')).toBeNull();
    expect(players[0]?.opts).toMatchObject({ width: 200, height: 200 });
    // The next track reuses the player (an iframe is never moved or reloaded).
    await seen.play(track('def'), 0);
    expect(players).toHaveLength(1);
    expect(slot.querySelectorAll('[data-testid="music-player-frame"]')).toHaveLength(1);
    seen.dispose();
    expect(slot.querySelector('[data-testid="music-player-frame"]')).toBeNull();
  });

  it('a song the browser holds back waits for a tap instead of failing', async () => {
    autoPlay = false;
    const onAutoplayBlocked = vi.fn();
    const p = createYoutubeMusicProvider({
      loadApi: () => Promise.resolve(makeApi()),
      onAutoplayBlocked,
    });
    await p.connect();
    const playing = p.play(track('abc'), 0);
    await vi.waitFor(() => expect(players[0]?.calls).toContain('volume:100'));
    players[0]!.blocked();
    await playing; // not a failure: no other recording is tried
    expect(onAutoplayBlocked.mock.calls).toEqual([[true]]);
    // Paused meanwhile: a tap does not start the music.
    await p.pause();
    window.dispatchEvent(new Event('pointerup'));
    expect(players[0]!.calls).not.toContain('play');
    await p.resume();
    players[0]!.calls.length = 0;
    window.dispatchEvent(new Event('pointerup'));
    expect(players[0]!.calls).toEqual(['play']);
    players[0]!.state(1);
    expect(onAutoplayBlocked.mock.calls).toEqual([[true], [false]]);
    // Once it plays, taps are the ride's alone.
    window.dispatchEvent(new Event('pointerup'));
    expect(players[0]!.calls).toEqual(['play']);
    p.dispose();
  });

  it('a held back song counts as failed when nobody can ask for a tap', async () => {
    autoPlay = false;
    await provider.connect();
    const playing = provider.play(track('abc'), 0);
    const failed = expect(playing).rejects.toThrow('blocked YouTube autoplay');
    await vi.waitFor(() => expect(players[0]?.calls).toContain('volume:100'));
    players[0]!.blocked();
    await failed;
  });

  it('creates one hidden, off-screen player for the first track and starts at the offset', async () => {
    await provider.connect();
    await provider.play(track('abc'), 42.9);
    expect(players).toHaveLength(1);
    expect(players[0]?.opts.videoId).toBe('abc');
    expect(players[0]?.opts.host).toBe('https://www.youtube-nocookie.com');
    expect(players[0]?.opts.playerVars).toMatchObject({ autoplay: 1, start: 42, controls: 0 });
    const hidden = document.body.querySelector<HTMLElement>('div[aria-hidden="true"]');
    expect(hidden).not.toBeNull();
    expect(hidden?.style.opacity).toBe('0');
    expect(hidden?.style.left).toBe('-10000px');
    expect(hidden?.style.pointerEvents).toBe('none');
  });

  it('loads later tracks into the same player', async () => {
    await provider.connect();
    await provider.play(track('abc'), 0);
    await provider.play(track('def'), 90);
    expect(players).toHaveLength(1);
    expect(players[0]?.calls).toEqual(['volume:100', 'volume:100', 'load:def@90']);
  });

  it('keeps the volume it was given across tracks', async () => {
    await provider.connect();
    await provider.setVolume(0.5);
    await provider.play(track('abc'), 0);
    await provider.play(track('def'), 0);
    expect(players[0]?.calls).toEqual(['volume:50', 'volume:50', 'load:def@0']);
  });

  it('fades out in steps down to silence, then pauses', async () => {
    await provider.connect();
    await provider.play(track('abc'), 0);
    players[0]?.calls.splice(0);
    await provider.fadeOut(1500);
    const volumes = players[0]?.volumes.slice(-10) ?? [];
    expect(volumes).toHaveLength(10);
    expect(volumes[0]).toBe(90);
    expect(volumes[9]).toBe(0);
    expect([...volumes].sort((a, b) => b - a)).toEqual(volumes);
    expect(sleep).toHaveBeenCalledTimes(10);
    expect(sleep).toHaveBeenCalledWith(150);
    expect(players[0]?.calls.at(-1)).toBe('pause');
  });

  it('a fade that is overtaken by a new track stops without pausing it', async () => {
    let release: () => void = () => undefined;
    const gated = createYoutubeMusicProvider({
      loadApi: () => Promise.resolve(makeApi()),
      sleep: () => new Promise<void>((resolve) => (release = resolve)),
    });
    await gated.connect();
    await gated.play(track('abc'), 0);
    const fade = gated.fadeOut(1500);
    await Promise.resolve();
    await gated.play(track('def'), 0);
    release();
    await fade;
    expect(players[0]?.calls).not.toContain('pause');
    expect(players[0]?.calls.at(-1)).toBe('load:def@0');
    gated.dispose();
  });

  it('pause and resume drive the player and restore the volume', async () => {
    await provider.connect();
    await provider.play(track('abc'), 0);
    players[0]?.calls.splice(0);
    await provider.pause();
    await provider.resume();
    expect(players[0]?.calls).toEqual(['pause', 'volume:100', 'play']);
  });

  it('clamps the volume to 0..1', async () => {
    await provider.connect();
    await provider.play(track('abc'), 0);
    await provider.setVolume(3);
    await provider.setVolume(-1);
    expect(players[0]?.volumes.slice(-2)).toEqual([100, 0]);
  });

  it('rejects play when the player reports an error (blocked video)', async () => {
    autoPlay = false;
    await provider.connect();
    const playing = provider.play(track('abc'), 0);
    await vi.waitFor(() => expect(players).toHaveLength(1));
    players[0]?.error(150);
    await expect(playing).rejects.toThrow(/150/);
  });

  it('rejects a later track that errors, and can play the one after it', async () => {
    await provider.connect();
    await provider.play(track('abc'), 0);
    autoPlay = false;
    const bad = provider.play(track('bad'), 0);
    await vi.waitFor(() => expect(players[0]?.calls).toContain('load:bad@0'));
    players[0]?.error(101);
    await expect(bad).rejects.toThrow(/101/);
    autoPlay = true;
    await provider.play(track('good'), 5);
    expect(players).toHaveLength(1);
  });

  it('rejects when the video never starts (autoplay blocked)', async () => {
    vi.useFakeTimers();
    autoPlay = false;
    await provider.connect();
    const playing = provider.play(track('abc'), 0);
    const assertion = expect(playing).rejects.toThrow(/did not start/);
    await vi.advanceTimersByTimeAsync(PLAY_START_TIMEOUT_MS);
    await assertion;
  });

  it('starts over with a new player after one that never became ready', async () => {
    vi.useFakeTimers();
    autoReady = false;
    await provider.connect();
    const first = provider.play(track('abc'), 0);
    const assertion = expect(first).rejects.toThrow(/did not start/);
    await vi.advanceTimersByTimeAsync(PLAY_START_TIMEOUT_MS);
    await assertion;
    expect(document.body.querySelector('div[aria-hidden="true"]')).toBeNull();

    autoReady = true;
    await provider.play(track('abc'), 0);
    expect(players).toHaveLength(2);
  });

  it('a fade follows elapsed time, so late timers still end it in silence', async () => {
    const throttled = createYoutubeMusicProvider({
      loadApi: () => Promise.resolve(makeApi()),
      // Every wait takes four times as long as asked, as in a throttled background tab.
      sleep: (ms) => {
        clock += ms * 4;
        return Promise.resolve();
      },
      now,
    });
    await throttled.connect();
    await throttled.play(track('abc'), 0);
    players[0]?.calls.splice(0);
    await throttled.fadeOut(1500);
    const volumes = players[0]?.volumes.slice(-3) ?? [];
    expect(volumes.at(-1)).toBe(0);
    expect(players[0]?.volumes.length).toBeLessThan(10);
    expect(players[0]?.calls.at(-1)).toBe('pause');
    throttled.dispose();
  });

  it('keeps a track that starts after its timeout silent', async () => {
    vi.useFakeTimers();
    autoPlay = false;
    await provider.connect();
    const playing = provider.play(track('abc'), 0);
    const assertion = expect(playing).rejects.toThrow(/did not start/);
    await vi.advanceTimersByTimeAsync(PLAY_START_TIMEOUT_MS);
    await assertion;
    const pausesBefore = players[0]?.calls.filter((c) => c === 'pause').length ?? 0;
    players[0]?.state(1); // the video starts audibly after all
    const pausesAfter = players[0]?.calls.filter((c) => c === 'pause').length ?? 0;
    expect(pausesAfter).toBe(pausesBefore + 1);
  });

  it('ignores callbacks of a player that was dropped', async () => {
    vi.useFakeTimers();
    autoReady = false;
    await provider.connect();
    const first = provider.play(track('abc'), 0);
    const assertion = expect(first).rejects.toThrow(/did not start/);
    await vi.advanceTimersByTimeAsync(PLAY_START_TIMEOUT_MS);
    await assertion;

    autoReady = true;
    await provider.play(track('def'), 0);
    expect(players).toHaveLength(2);
    // The abandoned player wakes up late: it is destroyed and cannot disturb the live one.
    players[0]?.ready();
    expect(players[0]?.calls).toContain('destroy');
    players[0]?.error(150);
    players[0]?.state(1);
    expect(players[1]?.calls).not.toContain('destroy');
    expect(players[1]?.calls).not.toContain('pause');
    await expect(provider.play(track('ghi'), 3)).resolves.toBeUndefined();
    expect(players).toHaveLength(2);
  });

  it('dispose destroys the player and removes its frame', async () => {
    await provider.connect();
    await provider.play(track('abc'), 0);
    provider.dispose();
    expect(players[0]?.calls).toContain('destroy');
    expect(document.body.querySelector('div[aria-hidden="true"]')).toBeNull();
  });

  it('pause, resume and fadeOut before any track do nothing', async () => {
    await provider.connect();
    await provider.pause();
    await provider.resume();
    await provider.fadeOut(1500);
    expect(players).toHaveLength(0);
  });

  it('tells the failure handler when the player errors after the track has started', async () => {
    await provider.connect();
    const failed: string[] = [];
    await provider.play(track('abc'), 0);
    provider.setFailureHandler?.((e) => failed.push(e.message));
    players[0]?.error(150);
    expect(failed).toEqual(['YouTube player error 150']);
    // Reported once; the track is paused so nothing plays on by itself.
    players[0]?.error(150);
    expect(failed).toHaveLength(1);
    expect(players[0]?.calls).toContain('pause');
  });

  it('counts buffering for too long as a failure, but not a short stall', async () => {
    vi.useFakeTimers();
    await provider.connect();
    const failed: string[] = [];
    await provider.play(track('abc'), 0);
    provider.setFailureHandler?.((e) => failed.push(e.message));
    players[0]?.state(3);
    await vi.advanceTimersByTimeAsync(STALL_TIMEOUT_MS - 1000);
    players[0]?.state(1); // recovered
    await vi.advanceTimersByTimeAsync(STALL_TIMEOUT_MS);
    expect(failed).toEqual([]);
    players[0]?.state(3);
    await vi.advanceTimersByTimeAsync(STALL_TIMEOUT_MS);
    expect(failed).toEqual(['YouTube track stalled while buffering']);
  });

  it('tells the end handler once when the track plays to its end, not the failure handler', async () => {
    await provider.connect();
    const ended: number[] = [];
    const failed: string[] = [];
    await provider.play(track('abc'), 0);
    provider.setEndHandler?.(() => ended.push(1));
    provider.setFailureHandler?.((e) => failed.push(e.message));
    players[0]?.state(0);
    players[0]?.state(0);
    expect(ended).toEqual([1]);
    expect(failed).toEqual([]);
  });

  it('does not report an end after a pause or once a newer track started', async () => {
    await provider.connect();
    const ended: string[] = [];
    await provider.play(track('abc'), 0);
    provider.setEndHandler?.(() => ended.push('abc'));
    await provider.pause();
    players[0]?.state(0);
    await provider.play(track('def'), 0); // drops the handler of the first track
    players[0]?.state(0);
    expect(ended).toEqual([]);
  });

  it('rejects at once a track that ends before it plays (a start past its end)', async () => {
    autoPlay = false;
    autoReady = false;
    await provider.connect();
    const playing = provider.play(track('abc'), 9999);
    await vi.waitFor(() => expect(players).toHaveLength(1));
    players[0]?.ready();
    players[0]?.state(0);
    await expect(playing).rejects.toThrow('ended before it played');
  });

  it.each([2, 5, 100, 101, 150])('rejects play on player error %i', async (code) => {
    autoPlay = false;
    await provider.connect();
    const playing = provider.play(track('abc'), 0);
    await vi.waitFor(() => expect(players).toHaveLength(1));
    players[0]?.error(code);
    await expect(playing).rejects.toThrow(String(code));
  });
});

describe('YouTube music provider: preload', () => {
  const only = (...names: string[]) =>
    (players[0]?.calls ?? []).filter((c) => names.some((n) => c.startsWith(n)));

  /** Preloads `id` up to the point where the player has the video running, muted. */
  async function primed(id = 'abc', offset = 0) {
    autoPlay = false;
    await provider.connect();
    const done = provider.preload?.(track(id), offset);
    await vi.waitFor(() => expect(only('play')).toHaveLength(1));
    players[0]?.state(1);
    players[0]?.state(2);
    await done;
  }

  it('starts muted, pauses at the start of the song, then plays with sound and no new load', async () => {
    await primed('abc', 4);
    expect(players[0]?.opts.playerVars?.autoplay).toBe(0);
    expect(only('mute', 'play', 'pause', 'seek', 'load')).toEqual([
      'mute',
      'play',
      'pause',
      'seek:4',
    ]);
    const playing = provider.play(track('abc'), 4.6);
    await vi.waitFor(() => expect(only('play')).toHaveLength(2));
    players[0]?.state(1);
    await playing;
    expect(only('unmute', 'load', 'seek')).toEqual(['seek:4', 'unmute']);
    expect(players).toHaveLength(1);
  });

  it('seeks when the ride is already further on', async () => {
    await primed();
    const playing = provider.play(track('abc'), 16);
    await vi.waitFor(() => expect(only('seek')).toEqual(['seek:0', 'seek:16']));
    players[0]?.state(1);
    await playing;
  });

  it('another song is loaded as usual, with sound', async () => {
    await primed();
    const playing = provider.play(track('xyz'), 0);
    await vi.waitFor(() => expect(only('load')).toEqual(['load:xyz@0']));
    expect(only('unmute')).toHaveLength(1);
    players[0]?.state(1);
    await playing;
  });

  it('rejects on a player error and when it takes too long', async () => {
    autoPlay = false;
    await provider.connect();
    const broken = provider.preload?.(track('abc'), 0);
    await vi.waitFor(() => expect(only('play')).toHaveLength(1));
    players[0]?.error(150);
    await expect(broken).rejects.toThrow(/150/);
    vi.useFakeTimers();
    const slow = expect(provider.preload?.(track('xyz'), 0)).rejects.toThrow(/in time/);
    await vi.advanceTimersByTimeAsync(PRELOAD_TIMEOUT_MS);
    await slow;
  });

  it('a play for a song still loading takes over', async () => {
    autoPlay = false;
    await provider.connect();
    const loading = expect(provider.preload?.(track('abc'), 0)).rejects.toThrow(/Superseded/);
    await vi.waitFor(() => expect(only('play')).toHaveLength(1));
    const playing = provider.play(track('abc'), 9);
    await loading;
    await vi.waitFor(() => expect(only('load')).toEqual(['load:abc@9']));
    players[0]?.state(1);
    await playing;
  });

  it('asks for a tap when the browser pauses the song as it is unmuted', async () => {
    const blocked = vi.fn();
    provider.dispose();
    players = [];
    provider = createYoutubeMusicProvider({
      loadApi: () => Promise.resolve(makeApi()),
      now,
      onAutoplayBlocked: blocked,
    });
    await primed();
    const playing = provider.play(track('abc'), 0);
    await vi.waitFor(() => expect(only('unmute')).toHaveLength(1));
    players[0]?.state(2);
    await playing;
    expect(blocked).toHaveBeenLastCalledWith(true);
    window.dispatchEvent(new Event('pointerup'));
    players[0]?.state(1);
    expect(blocked).toHaveBeenLastCalledWith(false);
  });

  it('a browser that refuses even a muted start does not hold the ride', async () => {
    autoPlay = false;
    await provider.connect();
    const done = provider.preload?.(track('abc'), 0);
    await vi.waitFor(() => expect(only('play')).toHaveLength(1));
    players[0]?.blocked();
    await expect(done).resolves.toBeUndefined();
  });
});
