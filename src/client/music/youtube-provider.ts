import type { TrackRef } from '../../domain/workout';
import {
  NOCOOKIE_HOST,
  loadIframeApi,
  type YTNamespace,
  type YTPlayer,
  type YTPlayerEvent,
} from '../youtube/loadIframeApi';
import type { MusicProvider } from './types';

/** The part of the IFrame player the music provider needs beyond what the background uses. */
export interface YTMusicPlayer extends YTPlayer {
  loadVideoById(options: { videoId: string; startSeconds?: number }): void;
  setVolume(volume: number): void;
  /** Song clock: seconds into the loaded video (optional so older stubs still type). */
  getCurrentTime?(): number;
  /** Moves within the loaded video; a paused one stays paused. */
  seekTo?(seconds: number, allowSeekAhead: boolean): void;
  getPlayerState?(): number;
  getVideoData?(): { video_id?: string } | undefined;
}

const STATE_ENDED = 0;
const STATE_PLAYING = 1;
const STATE_PAUSED = 2;
const STATE_BUFFERING = 3;
/** Planned steps of the fade-out; each one is a `setVolume` call. */
const FADE_STEPS = 10;
const MAX_FADE_STEPS = 100;
/** The player must start playing this soon after `play`, else the track counts as failed. */
export const PLAY_START_TIMEOUT_MS = 7_000;
/** Buffering this long while the track should be playing counts as a stalled (failed) track. */
export const STALL_TIMEOUT_MS = 8_000;
/** A preload may take this long (a slow network): the ride does not wait for it. */
export const PRELOAD_TIMEOUT_MS = 25_000;
/** A preloaded player that does not report its pause within this time counts as paused. */
export const PRELOAD_PAUSE_MS = 500;
/** A preloaded song this close to the wanted place starts as it is, without a new seek. */
const PRELOAD_NEAR_SEC = 2;
/**
 * Safari pauses a muted video that a page unmutes without a tap. A pause this soon after a
 * preloaded song was started, and not over within the grace, means that the rider has to tap.
 */
const UNMUTE_PAUSE_WINDOW_MS = 2_000;
const UNMUTE_PAUSE_GRACE_MS = 700;

/** What browsers count as the rider's own action (a touch counts when it ends). */
const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'] as const;

export interface YoutubeMusicProviderOptions {
  /** Test seam. Defaults to the shared IFrame API loader. */
  loadApi?: () => Promise<YTNamespace>;
  /** Where the player is mounted. Defaults to `document.body`. */
  parent?: HTMLElement;
  /**
   * False (default): the frame is kept off screen (audio only). True: it stays where `parent`
   * puts it, 200 x 200 px, and the parent decides whether it is seen: the player is not moved
   * between elements, because moving an iframe reloads it and the music would stop.
   */
  visible?: boolean;
  /**
   * Told when the browser refuses to start a song without a tap (true) and when the music plays
   * or is dropped after that (false). With it the song waits for the rider's next tap or key, which starts it;
   * without it a refused song counts as failed.
   */
  onAutoplayBlocked?: (blocked: boolean) => void;
  /** Test seam for the wait between fade steps. */
  sleep?: (ms: number) => Promise<void>;
  /** Test seam for the clock the fade follows (milliseconds, monotonic). */
  now?: () => number;
}

export interface YoutubeMusicProvider extends MusicProvider {
  readonly kind: 'youtube';
  /** Destroys the hidden player. The provider can be connected again afterwards. */
  dispose(): void;
}

interface Pending {
  resolve(): void;
  reject(err: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

/** A song being made ready before the ride: played muted until it runs, then paused at its start. */
interface Preload {
  id: string;
  startSec: number;
  state: 'loading' | 'pausing' | 'ready';
  resolve(): void;
  reject(err: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Plays YouTube tracks through a hidden IFrame player that is separate from the video
 * background. Only audio is wanted, so the frame is kept off screen.
 */
export function createYoutubeMusicProvider(
  options: YoutubeMusicProviderOptions = {},
): YoutubeMusicProvider {
  const loadApi = options.loadApi ?? (() => loadIframeApi());
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? (() => performance.now());

  let api: YTNamespace | undefined;
  let player: YTMusicPlayer | undefined;
  let playerReady: Promise<YTMusicPlayer> | undefined;
  let host: HTMLDivElement | undefined;
  let volume = 1;
  /** Bumped by anything that must stop a running fade. */
  let fadeGeneration = 0;
  let pending: Pending | undefined;
  let playToken = 0;
  /** Bumped when a player is created or dropped; callbacks of an older player are ignored. */
  let instance = 0;
  /** False while the track should be silent (paused, faded out, timed out, disposed). */
  let wantPlaying = false;
  /** Id of the video the latest `play` asked for (the song clock reads only that one). */
  let playingId: string | undefined;
  let failureHandler: ((err: Error) => void) | undefined;
  let endHandler: (() => void) | undefined;
  let stallTimer: ReturnType<typeof setTimeout> | undefined;
  let preload: Preload | undefined;
  /** The player was muted for a preload and has to be unmuted before it is heard. */
  let muted = false;
  /** When a preloaded song was started (`now()`), while a pause may still mean "tap first". */
  let unmutedAt: number | undefined;
  let unmutePauseTimer: ReturnType<typeof setTimeout> | undefined;

  /** The browser holds the music back until the rider taps. */
  let blocked = false;

  /** Runs inside the rider's own tap or key: the moment a browser lets a player start. */
  const onGesture = (): void => {
    if (blocked && wantPlaying) player?.playVideo();
  };
  const setBlocked = (on: boolean): void => {
    if (blocked === on) return;
    blocked = on;
    for (const type of GESTURES) {
      if (on) window.addEventListener(type, onGesture, true);
      else window.removeEventListener(type, onGesture, true);
    }
    options.onAutoplayBlocked?.(on);
  };

  const clearStall = (): void => {
    if (stallTimer !== undefined) clearTimeout(stallTimer);
    stallTimer = undefined;
  };
  /** The track broke down after it had started: tell the director, once. */
  const breakDown = (err: Error): void => {
    clearStall();
    wantPlaying = false;
    player?.pauseVideo();
    const handler = failureHandler;
    failureHandler = undefined;
    endHandler = undefined;
    handler?.(err);
  };
  /** The track played to its end: tell the director, once. */
  const finish = (): void => {
    clearStall();
    wantPlaying = false;
    const handler = endHandler;
    endHandler = undefined;
    failureHandler = undefined;
    handler?.();
  };

  const settle = (err?: Error): void => {
    const p = pending;
    if (!p) return;
    pending = undefined;
    clearTimeout(p.timer);
    if (err) p.reject(err);
    else p.resolve();
  };

  const clearUnmuteWatch = (): void => {
    unmutedAt = undefined;
    if (unmutePauseTimer !== undefined) clearTimeout(unmutePauseTimer);
    unmutePauseTimer = undefined;
  };

  const preloadDone = (): void => {
    const p = preload;
    if (!p || p.state === 'ready') return;
    clearTimeout(p.timer);
    p.state = 'ready';
    p.resolve();
  };
  /** Forgets the preload; one that is still loading rejects. */
  const dropPreload = (err: Error): void => {
    const p = preload;
    if (!p) return;
    preload = undefined;
    clearTimeout(p.timer);
    if (p.state !== 'ready') p.reject(err);
  };
  /** Player states while a song is made ready. */
  const onPreloadState = (p: Preload, state: number | undefined): void => {
    if (state === STATE_ENDED) {
      dropPreload(new Error('YouTube track ended before it played'));
    } else if (state === STATE_PLAYING && p.state === 'loading') {
      // It runs, so its data is here: back to the start, silent until the ride begins.
      p.state = 'pausing';
      clearTimeout(p.timer);
      p.timer = setTimeout(preloadDone, PRELOAD_PAUSE_MS);
      player?.pauseVideo();
      player?.seekTo?.(p.startSec, true);
    } else if (state === STATE_PAUSED && p.state === 'pausing') {
      preloadDone();
    }
  };

  const unmute = (): void => {
    if (!muted) return;
    muted = false;
    player?.unMute();
  };

  const apply = (): void => player?.setVolume(Math.round(volume * 100));

  function createPlayer(
    YT: YTNamespace,
    videoId: string,
    startSec: number,
    autoplay = true,
  ): Promise<YTMusicPlayer> {
    const parent = options.parent ?? document.body;
    const frame = document.createElement('div');
    if (options.visible) {
      // YouTube's terms: a player of at least 200 x 200 px that the rider can see.
      frame.dataset.testid = 'music-player-frame';
      frame.style.cssText = 'width:200px;height:200px;';
    } else {
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText =
        'position:fixed;left:-10000px;top:0;width:200px;height:200px;opacity:0;pointer-events:none;';
    }
    const target = document.createElement('div');
    frame.appendChild(target);
    parent.appendChild(frame);
    host = frame;
    const mine = ++instance;

    return new Promise<YTMusicPlayer>((resolve, reject) => {
      new YT.Player(target, {
        videoId,
        host: NOCOOKIE_HOST,
        width: 200,
        height: 200,
        playerVars: {
          autoplay: autoplay ? 1 : 0,
          controls: 0,
          playsinline: 1,
          start: startSec,
          rel: 0,
          fs: 0,
          disablekb: 1,
        },
        events: {
          onReady: (e: YTPlayerEvent) => {
            if (mine !== instance) {
              // The player was dropped while it loaded; do not leave a detached one running.
              try {
                (e.target as YTMusicPlayer).destroy?.();
              } catch (err) {
                console.warn('Stopping a stale YouTube music player failed', err);
              }
              return;
            }
            player = e.target as YTMusicPlayer;
            apply();
            resolve(player);
          },
          onStateChange: (e: YTPlayerEvent) => {
            if (mine !== instance) return;
            if (preload && preload.state !== 'ready') {
              onPreloadState(preload, e.data);
              return;
            }
            if (e.data === STATE_BUFFERING) {
              // Started but stuck buffering: after a while it counts as failed.
              if (!pending && wantPlaying && !blocked && stallTimer === undefined) {
                stallTimer = setTimeout(() => {
                  stallTimer = undefined;
                  if (mine === instance && wantPlaying) {
                    breakDown(new Error('YouTube track stalled while buffering'));
                  }
                }, STALL_TIMEOUT_MS);
              }
              return;
            }
            clearStall();
            if (e.data === STATE_ENDED) {
              // Ended before it ever played (a start past the end of this upload): that is a
              // failed start, so the next recording is tried at once instead of after the timeout.
              if (pending) settle(new Error('YouTube track ended before it played'));
              else if (wantPlaying) finish();
              return;
            }
            if (e.data === STATE_PAUSED && wantPlaying && unmutedAt !== undefined) {
              if (now() - unmutedAt < UNMUTE_PAUSE_WINDOW_MS && options.onAutoplayBlocked) {
                unmutePauseTimer ??= setTimeout(() => {
                  clearUnmuteWatch();
                  if (mine !== instance || !wantPlaying) return;
                  setBlocked(true);
                  settle();
                }, UNMUTE_PAUSE_GRACE_MS);
              }
              return;
            }
            if (e.data !== STATE_PLAYING) return;
            if (unmutePauseTimer !== undefined) clearTimeout(unmutePauseTimer);
            unmutePauseTimer = undefined;
            setBlocked(false);
            if (pending) settle();
            // Playing although nobody waits for it (a track that timed out, or a pause that
            // lost a race): keep it silent.
            else if (!wantPlaying) player?.pauseVideo();
          },
          onAutoplayBlocked: () => {
            if (mine !== instance) return;
            // Not even a muted start is allowed: nothing to wait for before the ride. `play`
            // then asks again and the rider is told to tap.
            if (preload && preload.state !== 'ready') {
              preloadDone();
              return;
            }
            if (!wantPlaying) return;
            if (!options.onAutoplayBlocked) {
              settle(new Error('The browser blocked YouTube autoplay'));
              return;
            }
            // Not a broken song: trying the next recordings would be refused just the same. The
            // song counts as started and waits for a tap.
            clearStall();
            setBlocked(true);
            settle();
          },
          onError: (e: YTPlayerEvent) => {
            if (mine !== instance) return;
            const err = new Error(`YouTube player error ${String(e.data)}`);
            dropPreload(err);
            const waiting = pending !== undefined;
            settle(err);
            reject(err); // no-op once the player is ready
            // An error while playing (not while starting): the director moves to the next recording.
            if (!waiting && wantPlaying) breakDown(err);
          },
        },
      });
    });
  }

  function waitForPlayback(): Promise<void> {
    settle(new Error('Superseded by a newer track'));
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        // The video may still start later; it must stay silent then.
        wantPlaying = false;
        settle(new Error('YouTube track did not start playing'));
        player?.pauseVideo();
      }, PLAY_START_TIMEOUT_MS);
      pending = { resolve, reject, timer };
    });
  }

  const dropPlayer = (): void => {
    instance++;
    clearStall();
    clearUnmuteWatch();
    dropPreload(new Error('YouTube music player was disposed'));
    muted = false;
    setBlocked(false);
    failureHandler = undefined;
    endHandler = undefined;
    wantPlaying = false;
    settle(new Error('YouTube music player was disposed'));
    const p = player;
    player = undefined;
    playerReady = undefined;
    try {
      p?.destroy?.();
    } catch (err) {
      console.warn('Stopping the YouTube music player failed', err);
    }
    host?.remove();
    host = undefined;
  };

  return {
    kind: 'youtube',

    async connect() {
      api ??= await loadApi();
    },

    // `cueVideoById` would fetch only the thumbnail: the video itself is requested by a start. So
    // the song starts muted (which browsers allow most readily) and is paused as soon as it runs.
    async preload(track: TrackRef, offsetSec: number) {
      if (!api) throw new Error('YouTube music provider is not connected');
      if (wantPlaying) throw new Error('A YouTube track is playing');
      dropPreload(new Error('Superseded by a newer preload'));
      const startSec = Math.max(0, Math.floor(offsetSec));
      const YT = api;
      let mine!: Preload;
      const done = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          dropPreload(new Error('YouTube track could not be preloaded in time'));
          player?.pauseVideo();
        }, PRELOAD_TIMEOUT_MS);
        mine = { id: track.id, startSec, state: 'loading', resolve, reject, timer };
        preload = mine;
      });
      const start = (async (): Promise<void> => {
        const fresh = !playerReady;
        playerReady ??= createPlayer(YT, track.id, startSec, false);
        const ready = await playerReady;
        if (preload !== mine) return; // replaced or dropped while the player loaded
        muted = true;
        ready.mute();
        if (fresh) ready.playVideo();
        else ready.loadVideoById({ videoId: track.id, startSeconds: startSec });
      })();
      try {
        await Promise.all([start, done]);
      } catch (err) {
        // A player that never became ready would block every later track: start over. Not when
        // something newer is waiting for the same player.
        if (!player && !preload && !pending) dropPlayer();
        throw err;
      }
    },

    async play(track: TrackRef, offsetSec: number) {
      if (!api) throw new Error('YouTube music provider is not connected');
      const token = ++playToken;
      clearStall();
      failureHandler = undefined;
      endHandler = undefined;
      fadeGeneration++;
      const startSec = Math.max(0, Math.floor(offsetSec));
      const YT = api;
      clearUnmuteWatch();
      const primed = preload?.state === 'ready' && preload.id === track.id ? preload : undefined;
      if (primed) preload = undefined;
      else dropPreload(new Error('Superseded by a play'));
      wantPlaying = true;
      playingId = track.id;
      const playback = waitForPlayback();
      const start = (async (): Promise<void> => {
        if (!playerReady) {
          playerReady = createPlayer(YT, track.id, startSec);
          await playerReady;
          return;
        }
        const ready = await playerReady;
        if (token !== playToken) return; // a newer play took over while waiting
        unmute();
        apply();
        if (primed) {
          unmutedAt = now();
          if (Math.abs(startSec - primed.startSec) >= PRELOAD_NEAR_SEC) {
            ready.seekTo?.(startSec, true);
          }
          ready.playVideo();
          return;
        }
        ready.loadVideoById({ videoId: track.id, startSeconds: startSec });
      })();
      try {
        await Promise.all([start, playback]);
      } catch (err) {
        // A player that never became ready would block every later track: start over.
        if (token === playToken && !player) dropPlayer();
        throw err;
      }
    },

    async fadeOut(ms) {
      const current = player;
      if (!current) return;
      const generation = ++fadeGeneration;
      const startedAt = now();
      // The volume follows elapsed time, not the step count, so a throttled tab (late timers)
      // still ends the fade on schedule. The cap only guards against a stuck clock.
      let silent = false;
      for (let step = 0; step < MAX_FADE_STEPS && !silent; step++) {
        await sleep(ms / FADE_STEPS);
        if (generation !== fadeGeneration) return; // a newer play/pause took over
        const progress = ms <= 0 ? 1 : Math.min(1, (now() - startedAt) / ms);
        current.setVolume(Math.round(volume * 100 * (1 - progress)));
        silent = progress >= 1;
      }
      if (!silent) current.setVolume(0);
      wantPlaying = false;
      current.pauseVideo();
    },

    pause() {
      clearStall();
      clearUnmuteWatch();
      fadeGeneration++;
      wantPlaying = false;
      player?.pauseVideo();
      return Promise.resolve();
    },

    resume() {
      fadeGeneration++;
      wantPlaying = true;
      apply();
      player?.playVideo();
      return Promise.resolve();
    },

    setVolume(v) {
      volume = Math.min(1, Math.max(0, v));
      apply();
      return Promise.resolve();
    },

    isReady() {
      return api !== undefined;
    },

    position() {
      const p = player;
      if (!p || !wantPlaying || pending || !p.getCurrentTime || !p.getPlayerState) return undefined;
      try {
        if (p.getPlayerState() !== STATE_PLAYING) return undefined;
        // An advert or another video in the player: the song clock is not this song's.
        const shown = p.getVideoData?.()?.video_id;
        if (shown !== undefined && shown !== '' && shown !== playingId) return undefined;
        const t = p.getCurrentTime();
        return Number.isFinite(t) && t >= 0 ? t : undefined;
      } catch {
        return undefined;
      }
    },

    setFailureHandler(handler) {
      failureHandler = handler;
    },

    setEndHandler(handler) {
      endHandler = handler;
    },

    dispose() {
      fadeGeneration++;
      dropPlayer();
    },
  };
}
