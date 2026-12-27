import { useCallback, useEffect, useMemo, useRef } from 'react';
import { effectiveMusicCues, type TrackRef } from '../../domain/workout';
import {
  subscribeSessionEvents,
  useSessionStore,
  type SessionRuntime,
} from '../training/session-store';
import { createMusicDirector, SWITCH_FADE_MS, type MusicDirector } from './director';
import { logMusicEvent } from './play-log';
import { createMusicProviders } from './providers';

/**
 * Runs the music director for the loaded session when its config has music on and the workout
 * has something to play. Otherwise it does nothing. `onWarning` is told about unplayable tracks.
 * Returns `skip` ("next song"): false when no music plays.
 */
export function useMusicDirector(
  runtime: SessionRuntime,
  onWarning: (track: TrackRef, error?: unknown) => void,
  options: {
    /** 0..1; 0 while the session is muted. Changes are applied to the running director. */
    volume?: number;
    onPlaying?: (track: TrackRef | null) => void;
    /** The browser holds the music back until the rider taps (true), or lets it play (false). */
    onBlocked?: (blocked: boolean) => void;
    /**
     * The element that holds YouTube's player (the music player dock). Without it the player is
     * kept off screen. It is asked for once, when the director starts: the dock only shows or
     * hides what it holds.
     */
    getPlayerSlot?: () => HTMLElement | null;
  } = {},
): {
  /** Gets the first song ready; call it after the rider's tap (see MusicDirector.preload). */
  preload(): void;
  /** The ride may wait a moment for its first song: it is on its way and will be heard. */
  worthWaiting(): boolean;
  skip(): boolean;
  /** The song clock (see MusicDirector.songPosition); null without music. */
  songPosition(): { track: TrackRef; sec: number } | null;
  /** Lowers the music under the spoken coach (see MusicDirector.duck). */
  duck(share: number): void;
} {
  const volume = options.volume ?? 1;
  const warningRef = useRef(onWarning);
  const playingRef = useRef(options.onPlaying);
  const blockedRef = useRef(options.onBlocked);
  const volumeRef = useRef(volume);
  const slotRef = useRef(options.getPlayerSlot);
  const directorRef = useRef<MusicDirector | undefined>(undefined);
  useEffect(() => {
    warningRef.current = onWarning;
    playingRef.current = options.onPlaying;
    blockedRef.current = options.onBlocked;
    slotRef.current = options.getPlayerSlot;
    volumeRef.current = volume;
    directorRef.current?.setVolume(volume);
  });

  const { segments, config, workout } = runtime;
  const enabled = config.music;
  const cues = useMemo(() => effectiveMusicCues(workout), [workout]);
  const fallback = workout.fallbackPlaylist;
  const silenceLastSec = workout.silenceLastSec;

  useEffect(() => {
    if (!enabled || (cues.length === 0 && fallback.length === 0)) return undefined;
    const slot = slotRef.current?.();
    const providers = createMusicProviders(
      slot ? { parent: slot, visible: true } : undefined,
      (blocked) => blockedRef.current?.(blocked),
    );
    const director = createMusicDirector({
      segments,
      cues,
      fallback,
      getProvider: (kind) => providers.get(kind),
      // The store snapshot is refreshed by the engine loop (requestAnimationFrame). In a hidden tab
      // that loop stops, so the schedule freezes with it and the poll sees the same snapshot; the
      // music catches up through the engine's `skipped` segment event when the tab returns.
      getState: () => useSessionStore.getState().state,
      subscribeEvents: subscribeSessionEvents,
      subscribeState: (cb) => useSessionStore.subscribe(cb),
      onWarning: (track, error) => warningRef.current(track, error),
      onPlaying: (track) => playingRef.current?.(track),
      onCandidate: logMusicEvent,
      volume: volumeRef.current,
      ...(silenceLastSec ? { silenceLastSec } : {}),
      switchFadeMs: SWITCH_FADE_MS,
    });
    directorRef.current = director;
    director.start();
    return () => {
      directorRef.current = undefined;
      playingRef.current?.(null);
      director.dispose();
      providers.dispose();
    };
  }, [enabled, segments, cues, fallback, silenceLastSec]);

  const skip = useCallback(() => directorRef.current?.skip() ?? false, []);
  const songPosition = useCallback(() => directorRef.current?.songPosition() ?? null, []);
  const preload = useCallback(() => {
    if (navigator.onLine !== false) directorRef.current?.preload();
  }, []);
  const worthWaiting = useCallback(
    () =>
      volumeRef.current > 0 &&
      navigator.onLine !== false &&
      (directorRef.current?.preloading() ?? false),
    [],
  );
  const duck = useCallback((share: number) => directorRef.current?.duck(share), []);
  return { preload, worthWaiting, skip, songPosition, duck };
}
