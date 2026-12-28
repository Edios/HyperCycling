import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DEFAULT_EFFORT_TABLE } from '../../domain/effort';
import { flattenWorkout } from '../../domain/segments';
import { restoreSessionEngine } from '../../domain/session-engine';
import { resolveChapters } from '../../domain/experience';
import {
  recordingChoreo,
  SECTION_KINDS,
  type CueSheet,
  type SectionKind,
} from '../../domain/choreography';
import { ROAD_VARIANTS, type RoadLayers, type RoadVariant } from '../../domain/living-road';
import { CAMERA_RIGS, type CameraRig } from '../../domain/camera-rig';
import {
  MOMENT_EFFECTS,
  type MomentEffect,
  type ThemeMoment,
  type Transition,
} from '../../domain/scene-kit';
import { beatPulse, musicClockAt, type MusicClock } from '../../domain/music-clock';
import type { TrackChoreo } from '../../domain/workout';
import { builtinCueSheets, builtinExperiences, getExperience, getWorkout } from '../data/builtin';
import { directorPlanFor } from '../data/director';
import { WorldCanvas } from '../world/WorldCanvas';
import type { FrameInput, PostFxLayers, WorldTheme } from '../world/world';
import { CINEMA_WORLDS, DEFAULT_WORLD, WORLDS, type WorldId } from '../world/worlds';
import { useT } from '../i18n';
import { useDevT } from './dev-strings';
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
 * Query: `t` start second, `rate` time multiplier, `quality` high|low|cinema (Desert and Scenes),
 * `compare=1` (the same worlds) Light and Cinematic in one picture with a divider to drag, `offset` view offset (0..1),
 * `world` world id (default neon-tunnel), `workout` built-in workout id (default demo-mixed),
 * `exp` built-in Experience id (its workout and theme; use with world=scenes).
 * `director=0`: an Experience with a director script (Desert 30, Neon Grid 30) without it.
 * Music clock demo: `music` = a cue sheet (index, or part of its title or artist) drives the
 * world's beat (Scenes pulse, default world=scenes, exp=neon-grid-30); `at` = song second to start
 * from, clamped to the recording (default 8 s before the first chorus or drop). "Start the click"
 * plays a metronome on the beat and the panel measures how far the pulse peak lands from it.
 */
export function DevWorld() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const startSec = Math.max(0, num(params.get('t'), 0));
  const rate = Math.max(0.1, num(params.get('rate'), 1));
  const quality = params.get('quality') === 'low' ? 'low' : 'high';
  const cinema = params.get('quality') === 'cinema' ? 'hold' : undefined;
  const offset = num(params.get('offset'), 0);
  // Everything follows the address, so a preview is a link and the panel only edits the address.
  const sheet = pickSheet(builtinCueSheets, params.get('music'));
  const sheetIndex = sheet ? builtinCueSheets.indexOf(sheet) : -1;
  const setParam = useCallback(
    (patch: Record<string, string | null>): void => {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v === null) next.delete(k);
          else next.set(k, v);
        }
        return next;
      });
    },
    [setParams],
  );
  const experience = getExperience(params.get('exp') ?? (sheet ? 'neon-grid-30' : ''));
  const workoutId = experience?.workoutRef.id ?? params.get('workout') ?? 'demo-mixed';
  const worldParam = params.get('world');
  // the address wins; else the Desert theme brings its own world, another Experience or a song
  // the Scenes world
  const world: WorldId =
    worldParam !== null && worldParam in WORLDS
      ? (worldParam as WorldId)
      : experience?.worldTheme.theme === 'desert'
        ? 'desert'
        : experience || sheet
          ? 'scenes'
          : DEFAULT_WORLD;
  const compare = params.get('compare') === '1' && CINEMA_WORLDS.includes(world);
  const atParam = params.get('at');
  const recording = sheet?.recordings[0];
  const at =
    atParam !== null && recording
      ? Math.max(0, Math.min(recording.durationSec, num(atParam, 0)))
      : undefined;
  const demo = useMusicDemo(sheet, at);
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
    const director = experience && directorPlanFor(experience.id, workout, segments);
    return { e, segments, theme, chapters: theme?.chapters ?? [], director };
  }, [startSec, rate, workoutId, experience]);

  // Scene Kit preview: the chapters' moments and transitions (on unless kit=0), plus the ones
  // tried from the panel: a moment fires now, a transition plays at the next chapter start.
  const kit = params.get('kit') !== '0';
  const camRaw = params.get('cam');
  const camParam: CameraRig | 'none' | undefined =
    camRaw === 'none'
      ? 'none'
      : (CAMERA_RIGS as readonly string[]).includes(camRaw ?? '')
        ? (camRaw as CameraRig)
        : undefined;
  // SK0 living road layers (each off with its own =0), and a part to play without a song
  const partParam = params.get('part');
  const rvRaw = params.get('rv');
  const variant = (ROAD_VARIANTS as readonly string[]).includes(rvRaw ?? '')
    ? (rvRaw as RoadVariant)
    : undefined;
  // SK4 PostFX layers: light shafts and the closing vignette (each off with its own =0)
  const postFx = useMemo(
    (): PostFxLayers | undefined =>
      !kit || params.get('fx') === '0'
        ? undefined
        : {
            bloom: params.get('fb') !== '0',
            rays: params.get('fr') !== '0',
            vignette: params.get('fv') !== '0',
          },
    [kit, params],
  );
  const road = useMemo((): RoadLayers | undefined => {
    if (!kit || params.get('road') === '0') return undefined;
    const part = (SECTION_KINDS as readonly string[]).includes(partParam ?? '')
      ? (partParam as SectionKind)
      : undefined;
    return {
      width: params.get('rw') !== '0',
      colour: params.get('rc') !== '0',
      bars: params.get('rb') !== '0',
      ...(part ? { part } : {}),
      ...(variant ? { variant } : {}),
    };
  }, [kit, params, partParam, variant]);
  const [tried, setTries] = useState<Tries>({ exp: '', moments: [], transitions: {} });
  // what was tried belongs to one Experience (chapter indexes); another one starts clean
  const expId = experience?.id ?? '';
  const tries = useMemo(
    (): Tries => (tried.exp === expId ? tried : { exp: expId, moments: [], transitions: {} }),
    [tried, expId],
  );
  const theme = useMemo((): WorldTheme | undefined => {
    if (!engine.theme) return undefined;
    const chapters = engine.theme.chapters.map((c, i) => {
      let base = kit ? c : { startSec: c.startSec, look: c.look };
      // a camera rig chosen in the panel replaces every chapter's own ('none' removes them)
      if (kit && camParam) {
        const { camera: _own, ...rest } = base;
        void _own;
        base = camParam === 'none' ? rest : { ...rest, camera: camParam };
      }
      const extra = tries.moments.filter((x) => x.chapter === i).map((x) => x.moment);
      const transition = tries.transitions[i] ?? base.transition;
      return {
        ...base,
        ...(extra.length > 0 ? { moments: [...(base.moments ?? []), ...extra] } : {}),
        ...(transition ? { transition } : {}),
      };
    });
    return { ...engine.theme, chapters };
  }, [engine, kit, tries, camParam]);
  const chapterAt = (t: number): number => {
    let i = 0;
    engine.chapters.forEach((c, j) => {
      if (c.startSec <= t) i = j;
    });
    return i;
  };
  const tryMoment = (effect: MomentEffect): void => {
    const t = engine.e.getState().workoutElapsedSec;
    const i = chapterAt(t);
    const start = engine.chapters[i]?.startSec ?? 0;
    setTries({
      ...tries,
      moments: [...tries.moments, { chapter: i, moment: { effect, at: t - start + 0.1 } }],
    });
  };
  const tryTransition = (kind: Exclude<Transition, 'wash'>): void => {
    const t = engine.e.getState().workoutElapsedSec;
    const next = engine.chapters.findIndex((c, j) => j > 0 && c.startSec > t + 5);
    const i = next > 0 ? next : Math.max(1, chapterAt(t));
    const c = engine.chapters[i];
    if (!c) return;
    setTries({ ...tries, transitions: { ...tries.transitions, [i]: kind } });
    setParam({ t: String(Math.max(0, Math.floor(c.startSec - 5))) });
  };

  useEffect(() => {
    engine.e.resume();
  }, [engine]);

  const directed = params.get('director') !== '0';
  const getFrameInput = useCallback((): FrameInput => {
    engine.e.tick();
    return {
      segments: engine.segments,
      state: engine.e.getState(),
      table: DEFAULT_EFFORT_TABLE,
      theme,
      ...(demo.frame() ?? {}),
      ...(road ? { road } : {}),
      ...(postFx ? { postFx } : {}),
      ...(directed && engine.director ? { director: engine.director } : {}),
    };
  }, [engine, demo, theme, road, postFx, directed]);

  return (
    <main
      data-testid="dev-world"
      style={{ position: 'fixed', inset: 0, background: '#020308', overflow: 'hidden' }}
    >
      {unavailable ? (
        <p role="status" style={{ color: '#ccd', padding: '2vh' }}>
          {t('world.unavailable')}
        </p>
      ) : compare ? (
        <Compare
          getFrameInput={getFrameInput}
          world={world}
          onUnavailable={() => setUnavailable(true)}
        />
      ) : (
        <WorldCanvas
          key={quality + (cinema ?? '')}
          getFrameInput={getFrameInput}
          quality={quality}
          cinema={cinema}
          world={world}
          viewOffsetX={offset}
          onUnavailable={() => setUnavailable(true)}
        />
      )}
      <PreviewPanel
        experienceId={experience?.id ?? ''}
        onExperience={(id) => setParam({ exp: id, t: null, world: null, at: null })}
        chapters={engine.chapters}
        startSec={startSec}
        onChapter={(sec) => setParam({ t: String(sec) })}
        sheetIndex={sheetIndex}
        onSheet={(i) => setParam({ music: i < 0 ? null : String(i), at: null })}
        kit={kit}
        onKit={(on) => setParam({ kit: on ? null : '0' })}
        cam={camParam ?? ''}
        onCam={(v) => setParam({ cam: v || null })}
        onTryMoment={tryMoment}
        onTryTransition={tryTransition}
        postFx={postFx}
        fxParams={{
          on: params.get('fx') !== '0',
          bloom: params.get('fb') !== '0',
          rays: params.get('fr') !== '0',
          vignette: params.get('fv') !== '0',
        }}
        road={road}
        roadParams={{
          on: params.get('road') !== '0',
          width: params.get('rw') !== '0',
          colour: params.get('rc') !== '0',
          bars: params.get('rb') !== '0',
          part: partParam ?? '',
          variant: variant ?? '',
        }}
        onRoad={(patch) => setParam(patch)}
      >
        {sheet ? (
          <MusicPanel clicking={demo.clicking} onClick={demo.toggleClick} read={demo.read} />
        ) : null}
      </PreviewPanel>
    </main>
  );
}

/** Light on the left of the divider, Cinematic on the right: the same ride at the same second. */
function Compare(props: { getFrameInput(): FrameInput; world: WorldId; onUnavailable(): void }) {
  const dt = useDevT();
  const [split, setSplit] = useState(50);
  const label = {
    position: 'absolute',
    bottom: 48,
    padding: '2px 10px',
    background: 'rgba(5,7,13,.75)',
    color: '#dfe3ee',
    font: '14px system-ui, sans-serif',
  } as const;
  return (
    <div data-testid="dev-compare" style={{ position: 'absolute', inset: 0 }}>
      <div style={{ position: 'absolute', inset: 0, clipPath: `inset(0 ${100 - split}% 0 0)` }}>
        <WorldCanvas {...props} quality="high" />
      </div>
      <div style={{ position: 'absolute', inset: 0, clipPath: `inset(0 0 0 ${split}%)` }}>
        <WorldCanvas {...props} quality="high" cinema="hold" />
      </div>
      <span style={{ ...label, right: `calc(${100 - split}% + 8px)` }}>{dt('compare.light')}</span>
      <span style={{ ...label, left: `calc(${split}% + 8px)` }}>{dt('compare.cinema')}</span>
      <input
        type="range"
        min={0}
        max={100}
        value={split}
        aria-label={dt('compare.split')}
        onChange={(e) => setSplit(Number(e.target.value))}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 12, width: '100%', margin: 0 }}
      />
    </div>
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
    if (!Number.isSafeInteger(clock.beat) || !Number.isFinite(clock.beatPhase)) return undefined;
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

function MusicPanel(props: { clicking: boolean; onClick(): void; read: MusicDemo['read'] }) {
  const dt = useDevT();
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
    <div data-testid="music-clock-panel" style={{ display: 'grid', gap: 6 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <button type="button" data-testid="music-clock-click" onClick={props.onClick}>
          {props.clicking ? dt('musicClock.stopClick') : dt('musicClock.startClick')}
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
          {dt('musicClock.position', {
            bar: String(clock.bar + 1),
            beat: String(clock.beatInBar + 1),
            section: clock.section ?? dt('musicClock.noSection'),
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
          ? dt('musicClock.hit', {
              mean: fmt(stats.meanMs),
              max: fmt(stats.maxMs),
              frame: fmt(stats.frameMs),
              n: String(stats.n),
            })
          : dt('musicClock.measuring')}
      </span>
    </div>
  );
}

/** Moments and transitions tried from the /dev/world panel (chapter index -> what was tried). */
interface Tries {
  exp: string;
  moments: { chapter: number; moment: ThemeMoment }[];
  transitions: Record<number, Exclude<Transition, 'wash'>>;
}

const mmss = (sec: number): string =>
  `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

/**
 * The /dev/world controls: which Experience and which of its chapters (looks) to show, and which
 * song's cue sheet drives the music clock ("off" = the look's own pulse, as in a ride without the
 * flag). Folds away so the world fills a phone screen.
 */
function PreviewPanel(props: {
  experienceId: string;
  onExperience(id: string): void;
  chapters: readonly { startSec: number; look: string }[];
  startSec: number;
  onChapter(sec: number): void;
  sheetIndex: number;
  onSheet(i: number): void;
  kit: boolean;
  onKit(on: boolean): void;
  cam: string;
  onCam(v: string): void;
  onTryMoment(effect: MomentEffect): void;
  onTryTransition(kind: Exclude<Transition, 'wash'>): void;
  postFx: PostFxLayers | undefined;
  fxParams: { on: boolean; bloom: boolean; rays: boolean; vignette: boolean };
  road: RoadLayers | undefined;
  roadParams: {
    on: boolean;
    width: boolean;
    colour: boolean;
    bars: boolean;
    part: string;
    variant: string;
  };
  onRoad(patch: Record<string, string | null>): void;
  children?: ReactNode;
}) {
  const dt = useDevT();
  const [open, setOpen] = useState(true);
  const chapter = [...props.chapters].reverse().find((c) => c.startSec <= props.startSec);
  return (
    <section
      data-testid="dev-preview-panel"
      style={{
        position: 'absolute',
        top: 12,
        left: 12,
        padding: '10px 12px',
        background: 'rgba(2, 3, 8, 0.82)',
        color: '#dde',
        font: '14px/1.5 system-ui, sans-serif',
        borderRadius: 8,
        maxWidth: 'min(92vw, 440px)',
        display: 'grid',
        gap: 8,
      }}
    >
      <button type="button" onClick={() => setOpen((o) => !o)} style={{ justifySelf: 'start' }}>
        {open ? dt('preview.hide') : dt('preview.show')}
      </button>
      {open ? (
        <>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {dt('preview.experience')}
            <select
              data-testid="dev-preview-experience"
              value={props.experienceId}
              onChange={(e) => props.onExperience(e.target.value)}
            >
              <option value="">{dt('preview.noExperience')}</option>
              {builtinExperiences
                .filter((x) => x.worldTheme.theme !== 'abstract')
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
            </select>
          </label>
          {props.chapters.length > 0 ? (
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {dt('preview.chapter')}
              <select
                data-testid="dev-preview-chapter"
                value={chapter?.startSec ?? 0}
                onChange={(e) => props.onChapter(Number(e.target.value))}
              >
                {props.chapters.map((c) => (
                  <option key={`${c.startSec}-${c.look}`} value={c.startSec}>
                    {`${c.look} · ${mmss(c.startSec)}`}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {dt('musicClock.song')}
            <select
              data-testid="music-clock-song"
              value={props.sheetIndex}
              onChange={(e) => props.onSheet(Number(e.target.value))}
            >
              <option value={-1}>{dt('preview.noMusic')}</option>
              {builtinCueSheets.map((x, i) => (
                <option key={`${x.artist}-${x.title}`} value={i}>
                  {`${x.artist} – ${x.title} (${Math.round(x.bpm)})`}
                </option>
              ))}
            </select>
          </label>
          {props.kit ? (
            <div data-testid="dev-postfx" style={{ display: 'grid', gap: 4 }}>
              <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  data-testid="dev-fx-toggle"
                  checked={props.fxParams.on}
                  onChange={(e) => props.onRoad({ fx: e.target.checked ? null : '0' })}
                />
                {dt('preview.postfx')}
              </label>
              {props.postFx ? (
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      data-testid="dev-fx-bloom"
                      checked={props.fxParams.bloom}
                      onChange={(e) => props.onRoad({ fb: e.target.checked ? null : '0' })}
                    />
                    {dt('preview.fxBloom')}
                  </label>
                  <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      data-testid="dev-fx-rays"
                      checked={props.fxParams.rays}
                      onChange={(e) => props.onRoad({ fr: e.target.checked ? null : '0' })}
                    />
                    {dt('preview.fxRays')}
                  </label>
                  <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      data-testid="dev-fx-vignette"
                      checked={props.fxParams.vignette}
                      onChange={(e) => props.onRoad({ fv: e.target.checked ? null : '0' })}
                    />
                    {dt('preview.fxVignette')}
                  </label>
                </div>
              ) : null}
            </div>
          ) : null}
          {props.kit ? (
            <div data-testid="dev-living-road" style={{ display: 'grid', gap: 4 }}>
              <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  data-testid="dev-road-toggle"
                  checked={props.roadParams.on}
                  onChange={(e) => props.onRoad({ road: e.target.checked ? null : '0' })}
                />
                {dt('preview.road')}
              </label>
              {props.road ? (
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  {(
                    [
                      ['rw', 'width', dt('preview.roadWidth')],
                      ['rc', 'colour', dt('preview.roadColour')],
                      ['rb', 'bars', dt('preview.roadBars')],
                    ] as const
                  ).map(([key, layer, label]) => (
                    <label
                      key={key}
                      style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}
                    >
                      <input
                        type="checkbox"
                        data-testid={`dev-road-${layer}`}
                        checked={props.roadParams[layer]}
                        onChange={(e) => props.onRoad({ [key]: e.target.checked ? null : '0' })}
                      />
                      {label}
                    </label>
                  ))}
                  <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                    {dt('preview.roadVariant')}
                    <select
                      data-testid="dev-road-variant"
                      value={props.roadParams.variant}
                      onChange={(e) => props.onRoad({ rv: e.target.value || null })}
                    >
                      <option value="">{dt('preview.roadVariantAuto')}</option>
                      {ROAD_VARIANTS.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                    {dt('preview.roadPart')}
                    <select
                      data-testid="dev-road-part"
                      value={props.roadParams.part}
                      onChange={(e) => props.onRoad({ part: e.target.value || null })}
                    >
                      <option value="">{dt('preview.roadPartAuto')}</option>
                      {SECTION_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : null}
            </div>
          ) : null}
          {props.chapters.length > 0 ? (
            <div data-testid="dev-scene-kit" style={{ display: 'grid', gap: 6 }}>
              <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  data-testid="dev-kit-toggle"
                  checked={props.kit}
                  onChange={(e) => props.onKit(e.target.checked)}
                />
                {dt('preview.kit')}
              </label>
              <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                {dt('preview.camera')}
                <select
                  data-testid="dev-camera"
                  value={props.cam}
                  onChange={(e) => props.onCam(e.target.value)}
                >
                  <option value="">{dt('preview.cameraAuto')}</option>
                  <option value="none">{dt('preview.cameraNone')}</option>
                  {CAMERA_RIGS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {dt('preview.tryMoment')}
                {MOMENT_EFFECTS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    data-testid={`dev-try-${m}`}
                    onClick={() => props.onTryMoment(m)}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {dt('preview.tryTransition')}
                {(['dark', 'rise', 'portal', 'break'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    data-testid={`dev-try-${k}`}
                    onClick={() => props.onTryTransition(k)}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {props.children}
        </>
      ) : null}
    </section>
  );
}
