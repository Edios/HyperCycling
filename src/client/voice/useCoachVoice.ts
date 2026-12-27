import { useEffect, useMemo, useRef } from 'react';
import { bikeOf, hasKnob } from '../../domain/bike';
import {
  buildVoicePlan,
  createVoiceGate,
  namesTrainer,
  NEUTRAL,
  VOICE_LINES,
  wentBack,
  type VoiceLine,
  type VoiceLineId,
} from '../../domain/coach-voice';
import { resolveCoachVoice } from '../../domain/settings';
import { useSettings } from '../data/useSettings';
import type { ErgStatus } from '../devices/erg-driver';
import { useLang } from '../i18n';
import {
  subscribeSessionEvents,
  useSessionStore,
  type SessionRuntime,
} from '../training/session-store';
import { createDuck } from './duck';
import { loadPack, packFor, secondsOf } from './files';
import { decodeVoice, playVoice, stopVoice } from './player';

/** The closing line waits for the finish sound (1.3 s). */
const AFTER_TONES_MS = 1400;
/** Not in the plan: which one is said is known at the end. */
const CLOSING: readonly VoiceLineId[] = ['finish-1', 'finish-2', 'finish-3'];
const ABOUT_MUSIC: ReadonlySet<VoiceLineId> = new Set<VoiceLineId>(['silence', 'long-steady-3']);

interface Options {
  runtime: SessionRuntime;
  /** False while the ride is muted, its sounds are off, or a live instructor leads. */
  active: boolean;
  /** A smart trainer sets the load: "a bit harder now" instead of "add resistance". */
  trainerMode: boolean;
  /** What the ERG driver does now: a line may name the trainer only while it holds the target. */
  ergStatus: ErgStatus | undefined;
  /** A song plays now: without one, no line speaks of the music or the beat. */
  musicHeard: boolean;
  music: { duck(share: number): void; songPosition(): unknown };
}

const seedOf = (id: string): number => [...id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);

/** The spoken coach of a ride. With the setting off it subscribes to nothing and loads nothing. */
export function useCoachVoice({
  runtime,
  active,
  trainerMode,
  ergStatus,
  musicHeard,
  music,
}: Options): void {
  const { settings } = useSettings();
  const [lang] = useLang();
  const { on, voice, level, volume } = resolveCoachVoice(settings);
  const pack = packFor(lang, voice);
  const { segments, workout, players } = runtime;
  // A group shares one voice: only commands that hold for everyone.
  const spoken = players.length > 1 ? 'commands' : level;
  const knob = !trainerMode && hasKnob(bikeOf(settings));
  const withMusic = runtime.config.music;
  const silenceLastSec = withMusic ? (workout.silenceLastSec ?? 0) : 0;
  const seed = seedOf(runtime.rideId ?? workout.id);
  const plan = useMemo(
    (): VoiceLine[] =>
      on
        ? buildVoicePlan(segments, {
            seconds: secondsOf(pack),
            level: spoken,
            knob,
            trainer: trainerMode,
            music: withMusic,
            silenceLastSec,
            seed,
          })
        : [],
    [on, segments, pack, spoken, knob, trainerMode, withMusic, silenceLastSec, seed],
  );

  const now = useRef({ plan, active, volume, musicHeard, ergStatus });
  useEffect(() => {
    now.current = { plan, active, volume, musicHeard, ergStatus };
  });
  useEffect(() => {
    if (!active) stopVoice();
  }, [active]);

  // The lines of this ride first, in their order, and only they are decoded: a slow phone has the
  // first line in time. The others are just kept for offline, in case the plan changes.
  const buffers = useRef(new Map<string, AudioBuffer>());
  const keptPack = useRef('');
  useEffect(() => {
    if (!on) return undefined;
    let closed = false;
    const cancelled = (): boolean => closed;
    const ready = buffers.current;
    const lines = [...new Set([...plan.flatMap((l) => [l.id, NEUTRAL[l.id] ?? l.id]), ...CLOSING])];
    void (async () => {
      await loadPack(
        pack,
        async (id, data) => void ready.set(`${pack}/${id}`, await decodeVoice(data)),
        cancelled,
        lines.filter((id) => !ready.has(`${pack}/${id}`)),
      );
      if (closed || keptPack.current === pack) return;
      const others = VOICE_LINES.filter((id) => !lines.includes(id));
      await loadPack(pack, undefined, cancelled, others);
      if (!closed) keptPack.current = pack;
    })();
    return () => {
      closed = true;
    };
  }, [on, pack, plan]);

  const { duck: setDuck, songPosition } = music;
  useEffect(() => {
    if (!on) return undefined;
    const ready = buffers.current;
    const gate = createVoiceGate(secondsOf(pack));
    const duck = createDuck(setDuck);
    /** Asked when a line is due: the trainer and the music may stop holding at any time. */
    const may = (id: VoiceLineId): boolean =>
      (!namesTrainer(id) || now.current.ergStatus === 'erg') &&
      (!ABOUT_MUSIC.has(id) || now.current.musicHeard);
    const say = (id: VoiceLineId | null): void => {
      const buffer = id && now.current.active ? ready.get(`${pack}/${id}`) : undefined;
      if (!buffer || !playVoice(buffer, now.current.volume, duck.up)) return;
      // No song clock = no song: silence, or an advert, whose volume is not ours to change.
      if (songPosition() !== null) duck.down();
    };
    let { status, workoutElapsedSec: elapsed } = useSessionStore.getState().state;
    const offState = useSessionStore.subscribe(({ state }) => {
      if (status === 'finished') return; // the store is emptied while the closing line is said
      if (state.status !== status) {
        status = state.status;
        if (status !== 'running' && status !== 'finished') stopVoice();
      }
      if (wentBack(elapsed, state.workoutElapsedSec)) stopVoice();
      elapsed = state.workoutElapsedSec;
      say(gate.tick(state, now.current.plan, may));
    });
    const offEvents = subscribeSessionEvents((e) => {
      if (e.type === 'segmentChanged' && e.skipped) {
        gate.skipped();
        stopVoice();
      } else if (e.type === 'countdownTick') stopVoice();
      else if (e.type === 'finished') {
        const id = gate.finish(segments, seed);
        const buffer = id && now.current.active ? ready.get(`${pack}/${id}`) : undefined;
        const { volume: level } = now.current;
        // Said over the summary: the ride screen and its music are gone by then.
        if (buffer) setTimeout(() => playVoice(buffer, level, () => undefined), AFTER_TONES_MS);
      }
    });
    return () => {
      offState();
      offEvents();
      duck.reset();
      // The closing line goes on over the summary; anything else ends with the ride screen.
      if (status !== 'finished') stopVoice();
    };
  }, [on, pack, segments, seed, setDuck, songPosition]);
}
