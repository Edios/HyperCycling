import { musicAt, nextTrackChange, type ScheduledTrack } from '../../domain/music-schedule';
import type { EngineEvent, EngineState } from '../../domain/session-engine';
import type { Segment } from '../../domain/segments';
import { trackPlaySec, type MusicCue, type TrackRef } from '../../domain/workout';
import type { MusicProvider, TrackInfo } from './types';

export const FADE_OUT_MS = 1500;
/** Fade used between two songs in a session: short, so the gap stays well under a second. */
export const SWITCH_FADE_MS = 300;
export const RETRY_DELAY_MS = 3000;
export const POLL_MS = 1000;
/** A provider call that has not settled by then counts as a rejection. */
export const CONNECT_TIMEOUT_MS = 10_000;
export const PLAY_TIMEOUT_MS = 10_000;
/** Pause and resume are quick; a fade gets its own length plus this slack. */
export const CONTROL_TIMEOUT_MS = 5_000;
export const FADE_SLACK_MS = 2_000;
/**
 * A track that ends (or cannot go on) this close to its planned end is left alone: the schedule
 * changes track in a moment anyway, and moving the rest of the queue up would only start the
 * fallback for a second or two.
 */
export const EARLY_END_MIN_SEC = 2;
/** The first song starts this late or later: it joins on a part of the song, not just anywhere. */
export const LATE_JOIN_SEC = 2;
/** A late song needs at least this much left of its time, else the next song takes over. */
export const LATE_JOIN_MIN_LEFT_SEC = 20;

export interface MusicDirectorOptions {
  segments: Segment[];
  cues: MusicCue[];
  fallback: TrackRef[];
  /** Provider for a track's service; `undefined` means it is not available (counts as a failure). */
  getProvider(kind: TrackRef['provider']): MusicProvider | undefined;
  /** Read-only view of the engine. The director never drives it. */
  getState(): EngineState;
  subscribeEvents(cb: (event: EngineEvent, state: EngineState) => void): () => void;
  /** Called on every state change; the director reacts only when the status changes. */
  subscribeState(cb: () => void): () => void;
  /** Called once per track that cannot be played (not for the retry), with the failure. */
  onWarning(track: TrackRef, error?: unknown): void;
  /** The track now playing (or paused), `null` once nothing is scheduled. */
  onPlaying?(track: TrackRef | null): void;
  /**
   * Told about every recording the director tried: which one of a song's chain it was, and
   * whether it played or failed (for the diagnostics log).
   */
  onCandidate?(event: CandidateEvent): void;
  /** Volume 0..1 applied to every provider; 1 by default. */
  volume?: number;
  /** Music fades out and stays off for this many seconds before the workout ends (0 = off). */
  silenceLastSec?: number;
  fadeMs?: number;
  /**
   * Fade length when one track is replaced by another (a cue cut or a seek). Shorter than `fadeMs`
   * keeps the silence between songs small; defaults to `fadeMs`.
   */
  switchFadeMs?: number;
  retryMs?: number;
  pollMs?: number;
}

export interface CandidateEvent {
  /** The recording tried (without its backups). */
  track: TrackRef;
  /** Place in the song's chain, 0 = the main recording. */
  index: number;
  total: number;
  outcome: 'played' | 'failed';
  error?: unknown;
}

export interface MusicDirector {
  /**
   * Gets the ride's first song ready before the ride (after the rider's tap, during the
   * countdown). Does nothing when it is under way already, when the ride has begun, when no song
   * plays at its start, or when that song's service cannot prepare one. Never warns: a song that
   * fails here gets its usual tries in the ride.
   */
  preload(): void;
  /** The first song is still on its way: worth a short wait before the ride starts. */
  preloading(): boolean;
  /** Mute/unmute: 0..1. Applies to the current track and to those that follow. */
  setVolume(v: number): void;
  /**
   * Lowers the music under the spoken coach: a share (0..1) of the volume, 1 = back to normal.
   * Only for YouTube: Spotify's volume is the rider's own device, set over the network.
   */
  duck(share: number): void;
  /**
   * "Next song": the song playing now ends here, as if its recording had ended (the rest of its
   * queue moves up, then the gap is filled like any other). The workout is untouched. False when
   * nothing plays, the song is over within 2 s anyway, or nothing would play after it (the last
   * song of a part with no fallback to fill the gap): a skip never asks for silence.
   */
  skip(): boolean;
  /**
   * The song clock: the recording that plays now and how far into it the player is, read from
   * the player; null when nothing plays or the player cannot tell (choreography is then off).
   */
  songPosition(): { track: TrackRef; sec: number } | null;
  start(): void;
  dispose(): void;
}

interface Playing {
  key: string;
  track: TrackRef;
  /** Which recording of the song's chain plays (0 = the main one). */
  index: number;
  provider: MusicProvider;
  /** Paused because the engine is not running; resumed when it runs again on the same track. */
  halted: boolean;
}

interface FailureRecord {
  count: number;
  retryReady: boolean;
}

/**
 * Runs `call` but gives up on waiting after `ms`: the returned promise then rejects. If the
 * call settles successfully after that, `onLateSuccess` is told (its result is stale by then).
 */
function bounded(
  call: () => Promise<void>,
  ms: number,
  label: string,
  onLateSuccess?: () => void,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let timedOut = false;
    let done = false;
    const timer = setTimeout(() => {
      timedOut = true;
      reject(new Error(`Music provider ${label} timed out after ${ms} ms`));
    }, ms);
    let pending: Promise<void>;
    try {
      pending = call();
    } catch (err) {
      clearTimeout(timer);
      reject(err);
      return;
    }
    pending.then(
      () => {
        if (timedOut) {
          onLateSuccess?.();
          return;
        }
        done = true;
        clearTimeout(timer);
        resolve();
      },
      (err: unknown) => {
        if (timedOut || done) return;
        done = true;
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * Keeps the music in step with the workout: desired track = `musicAt(elapsed)`. A changed key
 * fades the old track out (1.5 s) and then starts the new one at its current offset. Pause and
 * resume follow the engine; a seek is just a state change that the same reconcile loop picks up.
 *
 * It only reads the engine. Whatever a provider does (or fails to do), the workout is untouched.
 * Every provider call is bounded by a timeout, so a call that never settles cannot wedge the
 * director: it is treated like a rejection.
 */
export function createMusicDirector(options: MusicDirectorOptions): MusicDirector {
  const fadeMs = options.fadeMs ?? FADE_OUT_MS;
  const switchFadeMs = options.switchFadeMs ?? fadeMs;
  const retryMs = options.retryMs ?? RETRY_DELAY_MS;
  const pollMs = options.pollMs ?? POLL_MS;

  let current: Playing | null = null;
  let volume = options.volume ?? 1;
  /** Share of the volume left while the coach speaks, and whether it was ever used. */
  let duckShare = 1;
  let ducked = false;
  const levelFor = (provider: MusicProvider): number =>
    provider.kind === 'youtube' ? volume * duckShare : volume;
  let disposed = false;
  let started = false;
  let running = false;
  let dirty = false;
  let lastStatus: EngineState['status'] | undefined;
  let unsubscribeEvents: (() => void) | undefined;
  let unsubscribeState: (() => void) | undefined;
  let poll: ReturnType<typeof setInterval> | undefined;
  const failures = new Map<string, FailureRecord>();
  /** Per scheduled track: the chain positions that failed (in the current attempt). */
  const failedCandidates = new Map<string, Set<number>>();
  /** Id of the newest `play` issued to each provider; older completions are stale. */
  const latestPlay = new Map<MusicProvider, number>();
  let playCounter = 0;
  let boundaryTimer: ReturnType<typeof setTimeout> | undefined;
  const retryTimers = new Set<ReturnType<typeof setTimeout>>();
  /**
   * Playbacks that are over before the schedule planned it (the recording ended, none reaches the
   * position, or the whole chain gave up): key -> song position where it stopped. The schedule then
   * moves the rest of the queue up and fills the time like any other gap.
   */
  const ended = new Map<string, number>();

  /** The song made ready before the ride, until something plays. */
  let first: { key: string; loading: boolean } | undefined;

  const silenceFromSec = (() => {
    const quiet = options.silenceLastSec ?? 0;
    if (!(quiet > 0)) return Infinity;
    let total = 0;
    for (const s of options.segments) total = Math.max(total, s.startSec + s.durationSec);
    return total - quiet;
  })();

  const desiredNow = (state: EngineState): ScheduledTrack | null =>
    state.status === 'running' && state.workoutElapsedSec < silenceFromSec
      ? musicAt({
          segments: options.segments,
          cues: options.cues,
          fallback: options.fallback,
          tSec: state.workoutElapsedSec,
          ended,
        })
      : null;

  /**
   * The playback `key` is over at song position `posSec`, sooner than planned. Returns true when
   * that changed the schedule (the loop should look again); false when the planned end is so close
   * that the schedule moves on by itself.
   */
  function endEarly(key: string, posSec: number): boolean {
    const state = options.getState();
    const next = nextTrackChange({
      segments: options.segments,
      cues: options.cues,
      fallback: options.fallback,
      tSec: state.workoutElapsedSec,
      ended,
    });
    const left = next ? next.atSec - state.workoutElapsedSec : 0;
    if (left <= EARLY_END_MIN_SEC) return false;
    const before = ended.get(key);
    ended.set(key, before === undefined ? posSec : Math.min(before, posSec));
    return true;
  }

  /** Provider calls whose failure matters little (fade, pause): log and carry on. */
  async function quietly(
    label: string,
    call: () => Promise<void>,
    timeoutMs: number = CONTROL_TIMEOUT_MS,
  ): Promise<void> {
    try {
      await bounded(call, timeoutMs, label);
    } catch (err) {
      console.warn(`Music ${label} failed`, err);
    }
  }

  function recordFailure(track: TrackRef, key: string, err: unknown): void {
    if (disposed) return; // a failure caused by tearing down is not worth a warning
    console.warn('Music track could not be played', err);
    const record = failures.get(key) ?? { count: 0, retryReady: false };
    record.count += 1;
    failures.set(key, record);
    if (record.count !== 1) {
      // One warning and one retry per scheduled track. After the retry the track is given up:
      // the rest of its queue (or the fallback) takes over now instead of silence until its end.
      const fresh = desiredNow(options.getState());
      if (fresh?.key === key && endEarly(key, fresh.offsetSec)) void reconcile();
      return;
    }
    try {
      options.onWarning(track, err);
    } catch (warnErr) {
      console.error('Music warning handler failed', warnErr);
    }
    const timer = setTimeout(() => {
      retryTimers.delete(timer);
      record.retryReady = true;
      failedCandidates.delete(key);
      void reconcile();
    }, retryMs);
    retryTimers.add(timer);
  }

  /** A recording shorter than the planned song by more than this still plays, but only last. */
  const SHORT_TOLERANCE_SEC = 10;

  /**
   * The recordings to try, best first, for the song position `posSec`. A recording that ends
   * before that position is dropped (a seek past its end would only stall), one that is shorter
   * than the planned song or known to be unplayable goes after the others, and the order of the
   * rest is kept. Returns the position in the original chain with each recording.
   */
  const chainOf = (track: TrackRef, posSec: number): { cand: TrackRef; index: number }[] => {
    const { alternates, ...main } = track;
    // The planned song is what the main recording plays: from its start to its (trimmed) end.
    const plannedSec = trackPlaySec(main);
    return [main, ...(alternates ?? [])]
      .map((cand, index) => ({ cand, index }))
      .filter(
        ({ cand }) => cand.durationSec === undefined || cand.startAtSec + posSec < cand.durationSec,
      )
      .map((x) => {
        const have =
          x.cand.durationSec === undefined ? undefined : x.cand.durationSec - x.cand.startAtSec;
        const short =
          have !== undefined && plannedSec !== undefined && have < plannedSec - SHORT_TOLERANCE_SEC;
        return { ...x, rank: (x.cand.notEmbeddable ? 2 : 0) + (short ? 1 : 0) };
      })
      .sort((a, b) => a.rank - b.rank || a.index - b.index)
      .map(({ cand, index }) => ({ cand, index }));
  };

  /** Tries the recordings of the first song, best first, until one is ready. */
  async function runPreload(
    mine: { key: string; loading: boolean },
    desired: ScheduledTrack,
  ): Promise<void> {
    const songPos = desired.offsetSec - desired.track.startAtSec;
    const skip = failedCandidates.get(mine.key) ?? new Set<number>();
    let ready = false;
    for (const { cand, index } of chainOf(desired.track, songPos)) {
      const provider = options.getProvider(cand.provider);
      if (!provider?.preload) break;
      try {
        if (!provider.isReady()) {
          await bounded(() => provider.connect(), CONNECT_TIMEOUT_MS, 'connect');
        }
        if (disposed || first !== mine) return;
        await provider.preload(cand, Math.max(0, cand.startAtSec + songPos));
        ready = true;
        break;
      } catch (err) {
        if (disposed || first !== mine) return;
        console.warn('Music recording could not be preloaded', err);
        if (!provider.isReady()) break; // the service is out of reach, not this recording
        skip.add(index);
      }
    }
    if (disposed || first !== mine) return;
    // The recordings that failed are not tried again before the one that is ready; when all
    // failed, the ride gives them their usual tries (and its warning).
    if (ready && skip.size > 0) failedCandidates.set(mine.key, skip);
    mine.loading = false;
    void reconcile();
  }

  /**
   * Where the first song joins a ride that is already on its way: `join` seconds past its planned
   * place, so that it comes in on the next part of the song (a song without known parts joins at
   * its planned place). 'next' = too little of the song is left.
   */
  function lateJoin(desired: ScheduledTrack, cand: TrackRef): number | 'next' {
    const state = options.getState();
    const change = nextTrackChange({
      segments: options.segments,
      cues: options.cues,
      fallback: options.fallback,
      tSec: state.workoutElapsedSec,
      ended,
    });
    const left = change ? change.atSec - state.workoutElapsedSec : Infinity;
    const at = cand.startAtSec + (desired.offsetSec - desired.track.startAtSec);
    const marks = cand.choreo?.marks;
    const target = marks?.length ? marks.find((m) => m.t >= at)?.t : at;
    if (target === undefined || left - (target - at) < LATE_JOIN_MIN_LEFT_SEC) return 'next';
    return target - at;
  }

  const emit = (event: CandidateEvent): void => {
    try {
      options.onCandidate?.(event);
    } catch (err) {
      console.error('Music candidate handler failed', err);
    }
  };

  /**
   * Plays one recording of the chain. Returns undefined on success, else the failure. Only a
   * rejection of this recording counts: a connect that outlasts the schedule ends the attempt.
   */
  async function tryCandidate(
    desired: ScheduledTrack,
    cand: TrackRef,
  ): Promise<
    | { stale: true; wait?: boolean }
    | { error: unknown }
    | { provider: MusicProvider; level: number }
  > {
    const provider = options.getProvider(cand.provider);
    try {
      if (!provider) throw new Error(`No ${cand.provider} music provider available`);
      if (!provider.isReady()) {
        await bounded(() => provider.connect(), CONNECT_TIMEOUT_MS, 'connect');
        if (disposed) return { stale: true };
        // Connecting can take a while; the engine has moved on.
        if (desiredNow(options.getState())?.key !== desired.key) return { stale: true };
      }
      // The same place of the song in this recording, whatever time the failures took.
      const fresh = desiredNow(options.getState());
      if (fresh?.key !== desired.key) return { stale: true };
      let join = 0;
      if (first?.key === desired.key && fresh.offsetSec - fresh.track.startAtSec >= LATE_JOIN_SEC) {
        const late = lateJoin(fresh, cand);
        if (late === 'next') {
          first = undefined;
          // Within 2 s of its end the schedule moves on by itself.
          return { stale: true, wait: !endEarly(desired.key, fresh.offsetSec) };
        }
        join = late;
      }
      const offsetSec = Math.max(
        0,
        cand.startAtSec + (fresh.offsetSec - desired.track.startAtSec) + join,
      );
      // A muted session must not start audible: set the level before the track begins.
      // (After ducking, a provider may still hold the lowered level of the previous song.)
      const level = levelFor(provider);
      if (level !== 1 || (ducked && provider.kind === 'youtube')) {
        await quietly('volume', () => provider.setVolume(level));
      }
      const playId = ++playCounter;
      latestPlay.set(provider, playId);
      await bounded(
        () => provider.play(cand, offsetSec),
        PLAY_TIMEOUT_MS,
        'play',
        // The timed-out play started after all. Silence it, unless a newer play has taken over
        // that provider or the track is now the one we track as playing.
        () => {
          if (latestPlay.get(provider) === playId && current?.provider !== provider) {
            void quietly('pause', () => provider.pause());
          }
        },
      );
      return { provider, level };
    } catch (err) {
      return { error: err };
    }
  }

  /**
   * Starts the desired track: the main recording, and when it fails the next one of its chain,
   * at once and at the same place of the song. Returns true when the loop should look again.
   */
  async function startTrack(desired: ScheduledTrack): Promise<boolean> {
    const record = failures.get(desired.key);
    if (record && !(record.count === 1 && record.retryReady)) return false; // waiting or given up
    if (disposed) return false;
    // Still on its way since before the ride: `runPreload` looks here again when it is done.
    if (first?.key === desired.key && first.loading) return false;
    // The ride moved on to another song before the first one was ready.
    if (first && first.key !== desired.key) first = undefined;
    const chain = chainOf(desired.track, desired.offsetSec - desired.track.startAtSec);
    // No recording reaches this position: the song is over here. The next song of the queue (or
    // the fallback) plays instead of silence.
    if (chain.length === 0) return endEarly(desired.key, desired.offsetSec);
    const skip = failedCandidates.get(desired.key) ?? new Set<number>();
    failedCandidates.set(desired.key, skip);
    let lastError: unknown;
    for (const { cand, index } of chain) {
      if (skip.has(index)) continue;
      const result = await tryCandidate(desired, cand);
      if ('stale' in result) return !disposed && !result.wait;
      if ('error' in result) {
        if (disposed) return false;
        skip.add(index);
        lastError = result.error;
        console.warn('Music recording could not be played', result.error);
        emit({ track: cand, index, total: chain.length, outcome: 'failed', error: result.error });
        continue;
      }
      const { provider, level } = result;
      failures.delete(desired.key);
      // `failedCandidates` stays: if this recording breaks later, the ones that already failed
      // are not tried again (it is cleared only when the whole chain failed and is retried).
      if (disposed) {
        void quietly('pause', () => provider.pause());
        return false;
      }
      const playing: Playing = {
        key: desired.key,
        track: cand,
        index,
        provider,
        halted: false,
      };
      current = playing;
      first = undefined;
      // Muted, unmuted or ducked while the song was starting: nobody told this provider yet.
      if (levelFor(provider) !== level) {
        void quietly('volume', () => provider.setVolume(levelFor(provider)));
      }
      provider.setFailureHandler?.((err) => onPlaybackFailure(playing, err));
      provider.setEndHandler?.(() => onPlaybackEnded(playing));
      emit({ track: cand, index, total: chain.length, outcome: 'played' });
      announce(cand);
      if (!cand.title) void resolveTitle(playing);
      return true;
    }
    // Every recording failed: one warning and one retry, then silence. The workout goes on.
    failedCandidates.delete(desired.key);
    recordFailure(desired.track, desired.key, lastError);
    return false;
  }

  /** A recording that was playing broke down (player error, stalled): move on along the chain. */
  function onPlaybackFailure(playing: Playing, err: unknown): void {
    if (disposed || current !== playing) return;
    console.warn('Music recording failed while playing', err);
    emit({ track: playing.track, index: playing.index, total: 0, outcome: 'failed', error: err });
    const skip = failedCandidates.get(playing.key) ?? new Set<number>();
    skip.add(playing.index);
    failedCandidates.set(playing.key, skip);
    current = null;
    announce(null);
    void quietly('pause', () => playing.provider.pause());
    void reconcile();
  }

  /**
   * The recording that was playing reached its end. When the schedule still expected it to play
   * (a shorter upload than planned), the song is marked over at this point, so the next song of
   * the queue or the fallback starts at once. Near the planned end it is simply left to the
   * schedule.
   */
  function onPlaybackEnded(playing: Playing): void {
    if (disposed || current !== playing) return;
    const fresh = desiredNow(options.getState());
    if (fresh?.key !== playing.key || !endEarly(playing.key, fresh.offsetSec)) return;
    current = null;
    announce(null);
    // Spotify may have moved on to a track of its own (autoplay): keep that one silent, unless
    // the next song plays on the same provider and replaces it anyway (a pause sent next to that
    // play could land after it).
    const next = desiredNow(options.getState());
    if (next?.track.provider !== playing.provider.kind) {
      void quietly('pause', () => playing.provider.pause());
    }
    void reconcile();
  }

  /**
   * A track saved without a title gets its name from the provider, in the background: playback
   * never waits for it, a failure is only logged, and a name that arrives after the track
   * changed is dropped.
   */
  async function resolveTitle(playing: Playing): Promise<void> {
    const describe = playing.provider.describeTrack?.bind(playing.provider);
    if (!describe) return;
    let info: TrackInfo | undefined;
    try {
      await bounded(
        async () => {
          info = await describe(playing.track);
        },
        CONTROL_TIMEOUT_MS,
        'describe',
      );
    } catch (err) {
      console.warn('Music track name lookup failed', err);
      return;
    }
    if (disposed || current !== playing || !info?.title) return;
    announce({
      ...playing.track,
      title: info.title,
      ...(info.artist && !playing.track.artist ? { artist: info.artist } : {}),
    });
  }

  function announce(track: TrackRef | null): void {
    try {
      options.onPlaying?.(track);
    } catch (err) {
      console.error('Music now-playing handler failed', err);
    }
  }

  const fade = (playing: Playing, ms: number = fadeMs): Promise<void> =>
    quietly('fade out', () => playing.provider.fadeOut(ms), ms + FADE_SLACK_MS);

  /** One decision. Returns true when it did something, so the loop looks again. */
  async function step(): Promise<boolean> {
    const state = options.getState();

    if (state.status !== 'running' && state.status !== 'finished') {
      const playing = current;
      if (!playing || playing.halted) return false;
      playing.halted = true;
      await quietly('pause', () => playing.provider.pause());
      return true;
    }

    const desired = desiredNow(state);
    if (!desired) {
      const playing = current;
      if (!playing) return false;
      current = null;
      announce(null);
      if (!playing.halted) await fade(playing);
      return true;
    }

    if (current && current.key === desired.key) {
      const playing = current;
      if (!playing.halted) return false;
      playing.halted = false;
      try {
        await bounded(() => playing.provider.resume(), CONTROL_TIMEOUT_MS, 'resume');
      } catch (err) {
        console.warn('Music resume failed', err);
        if (current === playing) current = null; // start the track again from the right offset
      }
      return true;
    }

    if (current) {
      // The old track fades out first; the new one then starts from a fresh offset.
      const playing = current;
      current = null;
      announce(null);
      if (!playing.halted) await fade(playing, switchFadeMs);
      return true;
    }

    return startTrack(desired);
  }

  /**
   * Wakes the loop right when the schedule changes track (the next song of a slot's queue), so the
   * switch does not wait for the next poll. Only a timer: the decision stays in `step`.
   */
  function armBoundary(): void {
    if (boundaryTimer !== undefined) clearTimeout(boundaryTimer);
    boundaryTimer = undefined;
    const state = options.getState();
    if (disposed || state.status !== 'running') return;
    const next = nextTrackChange({
      segments: options.segments,
      cues: options.cues,
      fallback: options.fallback,
      tSec: state.workoutElapsedSec,
      ended,
    });
    if (!next) return;
    const ms = Math.max(0, (next.atSec - state.workoutElapsedSec) * 1000);
    if (ms > pollMs) return; // the regular poll gets there first or close enough
    boundaryTimer = setTimeout(() => {
      boundaryTimer = undefined;
      void reconcile();
    }, ms);
  }

  async function reconcile(): Promise<void> {
    if (disposed || !started) return;
    if (running) {
      dirty = true;
      return;
    }
    running = true;
    try {
      let again = true;
      while (again && !disposed) {
        dirty = false;
        try {
          again = (await step()) || dirty;
        } catch (err) {
          console.error('Music director step failed', err);
          again = dirty; // a trigger that arrived meanwhile must not wait for the next poll
        }
      }
    } finally {
      running = false;
      armBoundary();
    }
  }

  return {
    preload() {
      if (!started || disposed || first || current) return;
      const state = options.getState();
      if (state.status !== 'idle' && state.status !== 'countdown') return;
      const desired = desiredNow({ ...state, status: 'running' });
      if (!desired || !options.getProvider(desired.track.provider)?.preload) return;
      first = { key: desired.key, loading: true };
      void runPreload(first, desired);
    },

    preloading: () => !disposed && first?.loading === true,

    setVolume(v) {
      const next = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
      if (next === volume) return;
      volume = next;
      const playing = current;
      if (playing && !disposed) {
        void quietly('volume', () => playing.provider.setVolume(levelFor(playing.provider)));
      }
    },

    duck(share) {
      const next = Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 1;
      if (next === duckShare) return;
      duckShare = next;
      ducked = true;
      const playing = current;
      if (!playing || disposed || volume === 0 || playing.provider.kind !== 'youtube') return;
      void quietly('volume', () => playing.provider.setVolume(levelFor(playing.provider)));
    },

    skip() {
      if (!started || disposed) return false;
      const state = options.getState();
      const now = desiredNow(state);
      if (!now) return false;
      // What would play once this song ends here: nothing means silence on request, so no skip.
      const trial = new Map(ended);
      trial.set(now.key, Math.min(trial.get(now.key) ?? Infinity, now.offsetSec));
      const after = musicAt({
        segments: options.segments,
        cues: options.cues,
        fallback: options.fallback,
        tSec: state.workoutElapsedSec,
        ended: trial,
      });
      if (!after || after.key === now.key) return false;
      if (!endEarly(now.key, now.offsetSec)) return false;
      void reconcile();
      return true;
    },

    songPosition() {
      const playing = current;
      if (!playing || playing.halted || disposed) return null;
      let sec: number | undefined;
      try {
        sec = playing.provider.position?.();
      } catch {
        sec = undefined;
      }
      return sec === undefined ? null : { track: playing.track, sec };
    },

    start() {
      if (started || disposed) return;
      if (options.cues.length === 0 && options.fallback.length === 0) return; // nothing to play
      started = true;
      lastStatus = options.getState().status;
      unsubscribeEvents = options.subscribeEvents(() => void reconcile());
      unsubscribeState = options.subscribeState(() => {
        const status = options.getState().status;
        if (status === lastStatus) return;
        lastStatus = status;
        void reconcile();
      });
      poll = setInterval(() => void reconcile(), pollMs);
      void reconcile();
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribeEvents?.();
      unsubscribeState?.();
      if (poll !== undefined) clearInterval(poll);
      if (boundaryTimer !== undefined) clearTimeout(boundaryTimer);
      for (const timer of retryTimers) clearTimeout(timer);
      retryTimers.clear();
      const playing = current;
      current = null;
      if (playing && !playing.halted) void quietly('pause', () => playing.provider.pause());
    },
  };
}
