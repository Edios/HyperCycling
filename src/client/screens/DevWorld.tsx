import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DEFAULT_EFFORT_TABLE } from '../../domain/effort';
import { flattenWorkout } from '../../domain/segments';
import { restoreSessionEngine } from '../../domain/session-engine';
import { resolveChapters } from '../../domain/experience';
import { recordingChoreo, type CueSheet } from '../../domain/choreography';
import { beatPulse, musicClockAt, type MusicClock } from '../../domain/music-clock';
import type { TrackChoreo } from '../../domain/workout';
import { builtinCueSheets, getExperience, getWorkout } from '../data/builtin';
import { WorldCanvas } from '../world/WorldCanvas';
import type { FrameInput, WorldTheme } from '../world/world';
import { DEFAULT_WORLD, WORLDS, type WorldId } from '../world/worlds';
import { useT } from '../i18n';
import {
  audioSongTime,
  createPulseMeter,
  freeSongTime,
  startClick,
  type PulseHitStats,
  type SongTime,
} from './dev-music-clock';

const num = (v: string | null, fallback: number): number => {
  const n = v === null ? NaN : Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/** The cue sheet a `music` value names: an index, or part of the title or artist. */
export function pickSheet(sheets: readonly CueSheet[], v: string | null): CueSheet | undefined {
  if (v === null) return undefined;
  const i = Number(v);
  if (v.trim() !== '' && Number.isInteger(i)) return sheets[i];
  const q = v.toLowerCase();
  return sheets.find(
    (x) => x.title.toLowerCase().includes(q) || x.artist.toLowerCase().includes(q),
  );
}

/** Where the demo starts in the song: 8 s before its first chorus or drop, else the start. */
function demoStart(c: TrackChoreo): number {
  const peak = c.marks.find((m) => m.kind === 'chorus' || m.kind === 'drop');
  return peak ? Math.max(0, peak.t - 8) : 0;
}

/** Monotonic clock starting at 0, running `rate` times faster than real time. */
function scaledClock(rate: number): () => number {
  const origin = performance.now();
  return () => (performance.now() - origin) * rate;
}

/**
 * Developer page: a World world driven by a running engine over the built-in demo-mixed workout.
 * Query: `t` start second, `rate` time multiplier, `quality` high|low, `offset` view offset (0..1),
 * `world` world id (default neon-tunnel), `workout` built-in workout id (default demo-mixed),
 * `exp` built-in Experience id (its workout and theme; use with world=scenes).
 * Music clock demo: `music` = a cue sheet (index, or part of its title or artist) drives the
 * world's beat (Scenes pulse, default world=scenes, exp=neon-grid-30); `at` = song second to start
 * from (default 8 s before the first chorus or drop). "Start the click" plays a metronome on the
 * beat and the panel measures how far the pulse peak lands from it.
 */
export function DevWorld() {
  const t = useT();
  const [params] = useSearchParams();
  const startSec = Math.max(0, num(params.get('t'), 0));
  const rate = Math.max(0.1, num(params.get('rate'), 1));
  const quality = params.get('quality') === 'low' ? 'low' : 'high';
  const offset = num(params.get('offset'), 0);
  const [sheetIndex, setSheetIndex] = useState(() => {
    const sheet = pickSheet(builtinCueSheets, params.get('music'));
    return sheet ? builtinCueSheets.indexOf(sheet) : -1;
  });
  const sheet = builtinCueSheets[sheetIndex];
  const experience = getExperience(params.get('exp') ?? (sheet ? 'neon-grid-30' : ''));
  const workoutId = experience?.workoutRef.id ?? params.get('workout') ?? 'demo-mixed';
  const worldParam = params.get('world');
  const world: WorldId =
    worldParam !== null && worldParam in WORLDS
      ? (worldParam as WorldId)
      : sheet
        ? 'scenes'
        : DEFAULT_WORLD;
  const atParam = params.get('at');
  const demo = useMusicDemo(sheet, atParam === null ? undefined : num(atParam, 0));
  const [unavailable, setUnavailable] = useState(false);

  const engine = useMemo(() => {
    const workout = getWorkout(workoutId) ?? getWorkout('demo-mixed');
    if (!workout) throw new Error('Built-in workout demo-mixed is missing');
    const segments = flattenWorkout(workout, DEFAULT_EFFORT_TABLE);
    const e = restoreSessionEngine(segments, scaledClock(rate), {
      segmentIndex: 0,
      workoutElapsedSec: startSec,
      status: 'paused',
    });
    const theme: WorldTheme | undefined =
      experience && experience.worldTheme.theme !== 'abstract'
        ? { id: experience.worldTheme.theme, chapters: resolveChapters(experience, workout) }
        : undefined;
    return { e, segments, theme };
  }, [startSec, rate, workoutId, experience]);

  useEffect(() => {
    engine.e.resume();
  }, [engine]);

  const getFrameInput = useCallback((): FrameInput => {
    engine.e.tick();
    return {
      segments: engine.segments,
      state: engine.e.getState(),
      table: DEFAULT_EFFORT_TABLE,
      theme: engine.theme,
      ...(demo.frame() ?? {}),
    };
  }, [engine, demo]);

  return (
    <main
      data-testid="dev-world"
      style={{ position: 'fixed', inset: 0, background: '#020308', overflow: 'hidden' }}
    >
      {unavailable ? (
        <p role="status" style={{ color: '#ccd', padding: '2vh' }}>
          {t('world.unavailable')}
        </p>
      ) : (
        <WorldCanvas
          getFrameInput={getFrameInput}
          quality={quality}
          world={world}
          viewOffsetX={offset}
          onUnavailable={() => setUnavailable(true)}
        />
      )}
      {sheet ? (
        <MusicPanel
          sheetIndex={sheetIndex}
          onSheet={setSheetIndex}
          clicking={demo.clicking}
          onClick={demo.toggleClick}
          read={demo.read}
        />
      ) : null}
    </main>
  );
}

interface MusicDemo {
  /** The FrameInput part for this frame (the music clock), and the pulse meter fed with it. */
  frame(): { music: MusicClock } | undefined;
  clicking: boolean;
  toggleClick(): void;
  /** The latest clock and measurement, for the panel. */
  read(): { clock: MusicClock | undefined; pulse: number; stats: PulseHitStats | undefined };
}

/** The song clock of the demo: free-running, then on the audio clock once the click starts. */
function useMusicDemo(sheet: CueSheet | undefined, at: number | undefined): MusicDemo {
  // The song whose click plays (a new song stops it, so the button shows "start" again).
  const [clickingFor, setClickingFor] = useState<TrackChoreo | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const choreo = useMemo(
    () => (sheet?.recordings[0] ? recordingChoreo(sheet, sheet.recordings[0].id) : undefined),
    [sheet],
  );
  const state = useRef<{
    time: SongTime | undefined;
    meter: ReturnType<typeof createPulseMeter> | undefined;
    clock: MusicClock | undefined;
    pulse: number;
  }>({ time: undefined, meter: undefined, clock: undefined, pulse: 0 });

  useEffect(() => {
    stopRef.current?.();
    stopRef.current = null;
    state.current = {
      time: choreo ? freeSongTime(at ?? demoStart(choreo), performance.now()) : undefined,
      meter: choreo ? createPulseMeter(choreo) : undefined,
      clock: undefined,
      pulse: 0,
    };
  }, [choreo, at]);

  useEffect(
    () => () => {
      stopRef.current?.();
      void ctxRef.current?.close();
    },
    [],
  );

  const frame = useCallback((): { music: MusicClock } | undefined => {
    const s = state.current;
    if (!choreo || !s.time) return undefined;
    const clock = musicClockAt(choreo, s.time(performance.now()));
    s.clock = clock;
    s.pulse = beatPulse(clock);
    s.meter?.onFrame(clock.songSec, s.pulse);
    return { music: clock };
  }, [choreo]);

  const toggleClick = useCallback((): void => {
    const s = state.current;
    if (!choreo || !s.time) return;
    if (stopRef.current) {
      stopRef.current();
      stopRef.current = null;
      const now = s.time(performance.now());
      s.time = freeSongTime(now, performance.now());
      setClickingFor(null);
      return;
    }
    const ctx = ctxRef.current ?? new AudioContext();
    ctxRef.current = ctx;
    void ctx.resume();
    const songAtZero = s.time(performance.now()) - ctx.currentTime;
    s.time = audioSongTime(ctx, songAtZero);
    s.meter = createPulseMeter(choreo);
    stopRef.current = startClick(ctx, choreo, songAtZero);
    setClickingFor(choreo);
  }, [choreo]);

  const read = useCallback(
    () => ({
      clock: state.current.clock,
      pulse: state.current.pulse,
      stats: state.current.meter?.stats(),
    }),
    [],
  );
  const clicking = choreo !== undefined && clickingFor === choreo;
  return useMemo(
    () => ({ frame, clicking, toggleClick, read }),
    [frame, clicking, toggleClick, read],
  );
}

const fmt = (v: number): string => v.toFixed(1);

function MusicPanel(props: {
  sheetIndex: number;
  onSheet(i: number): void;
  clicking: boolean;
  onClick(): void;
  read: MusicDemo['read'];
}) {
  const t = useT();
  const [, setTick] = useState(0);
  const dotRef = useRef<HTMLSpanElement>(null);
  const { read } = props;
  // The dot follows the pulse every frame; the text refreshes a few times a second.
  useEffect(() => {
    let raf = 0;
    const loop = (): void => {
      raf = requestAnimationFrame(loop);
      const { pulse } = read();
      if (dotRef.current) dotRef.current.style.transform = `scale(${0.4 + 0.6 * pulse})`;
    };
    raf = requestAnimationFrame(loop);
    const timer = setInterval(() => setTick((n) => n + 1), 200);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(timer);
    };
  }, [read]);
  const { clock, stats } = read();
  return (
    <section
      data-testid="music-clock-panel"
      style={{
        position: 'absolute',
        top: 12,
        left: 12,
        padding: '10px 12px',
        background: 'rgba(2, 3, 8, 0.8)',
        color: '#dde',
        font: '14px/1.5 system-ui, sans-serif',
        borderRadius: 8,
        maxWidth: 'min(92vw, 420px)',
        display: 'grid',
        gap: 6,
      }}
    >
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        {t('dev.musicClock.song')}
        <select
          data-testid="music-clock-song"
          value={props.sheetIndex}
          onChange={(e) => props.onSheet(Number(e.target.value))}
        >
          {builtinCueSheets.map((x, i) => (
            <option key={`${x.artist}-${x.title}`} value={i}>
              {`${x.artist} – ${x.title} (${Math.round(x.bpm)})`}
            </option>
          ))}
        </select>
      </label>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <button type="button" data-testid="music-clock-click" onClick={props.onClick}>
          {props.clicking ? t('dev.musicClock.stopClick') : t('dev.musicClock.startClick')}
        </button>
        <span
          ref={dotRef}
          data-testid="music-clock-dot"
          style={{
            width: 22,
            height: 22,
            borderRadius: '50%',
            background: '#7fe7ff',
            display: 'inline-block',
          }}
        />
      </div>
      {clock ? (
        <span
          data-testid="music-clock-position"
          data-bar={clock.bar}
          data-beat={clock.beatInBar}
          data-section={clock.section ?? ''}
        >
          {t('dev.musicClock.position', {
            bar: String(clock.bar + 1),
            beat: String(clock.beatInBar + 1),
            section: clock.section ?? t('dev.musicClock.noSection'),
          })}
        </span>
      ) : null}
      <span
        data-testid="music-clock-hit"
        data-n={stats?.n ?? 0}
        data-max-ms={stats ? fmt(stats.maxMs) : ''}
        data-frame-ms={stats ? fmt(stats.frameMs) : ''}
      >
        {stats && stats.n > 0
          ? t('dev.musicClock.hit', {
              mean: fmt(stats.meanMs),
              max: fmt(stats.maxMs),
              frame: fmt(stats.frameMs),
              n: String(stats.n),
            })
          : t('dev.musicClock.measuring')}
      </span>
    </section>
  );
}
