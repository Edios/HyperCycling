import { useEffect, useMemo, useRef } from 'react';
import { bikeOf, hasKnob, showsHands } from '../../domain/bike';
import {
  buildCountPlan,
  COUNT_ENDS,
  COUNT_LEADS,
  COUNT_WORDS,
  createClipPicker,
  createCountGate,
  measureOnset,
  numberClip,
  scheduleCount,
  type CountClip,
  type CountClipId,
} from '../../domain/cadence-count';
import {
  buildVoicePlan,
  createVoiceGate,
  namesTrainer,
  NEUTRAL,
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
import {
  dropOldVoiceCaches,
  loadPack,
  packFor,
  secondsOf,
  VOICE_FILES,
  type VoiceFileId,
} from './files';
import { decodeVoice, playPhrase, playVoice, stopVoice } from './player';

/** The closing line waits for the finish sound (1.3 s). */
const AFTER_TONES_MS = 1400;
/** Not in the plan: which one is said is known at the end. */
const CLOSING: readonly VoiceLineId[] = ['finish-1', 'finish-2', 'finish-3'];
const ABOUT_MUSIC: ReadonlySet<VoiceLineId> = new Set<VoiceLineId>(['silence', 'long-steady-3']);

/** Of the whole session: two rides in a row do not count in with the same words either. */
const pickClip = createClipPicker();
/** Every count needs these; the number comes on top. */
const COUNT_BASE: readonly CountClipId[] = [...COUNT_LEADS, ...COUNT_WORDS.flat(), ...COUNT_ENDS];

const measured = new WeakMap<AudioBuffer, CountClip>();
function clipOf(buffer: AudioBuffer): CountClip {
  const known = measured.get(buffer);
  if (known) return known;
  const onsetSec = measureOnset(buffer.getChannelData(0), buffer.sampleRate);
  const clip = { durationSec: buffer.duration, onsetSec };
  measured.set(buffer, clip);
  return clip;
}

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
  const { settings, loaded } = useSettings();
  const [lang] = useLang();
  const { on: wantsVoice, voice, level, volume } = resolveCoachVoice(settings);
  const on = loaded && wantsVoice; // until then the default "on" may hide a saved "off"
  const pack = packFor(lang, voice);
  const { segments, workout, players } = runtime;
  // A group shares one voice: only commands that hold for everyone.
  const spoken = players.length > 1 ? 'commands' : level;
  const knob = !trainerMode && hasKnob(bikeOf(settings));
  const hands = showsHands(settings, trainerMode);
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
            hands,
            music: withMusic,
            silenceLastSec,
            seed,
          })
        : [],
    [on, segments, pack, spoken, knob, trainerMode, hands, withMusic, silenceLastSec, seed],
  );

  // Counting in the cadence is one of the tips. Not in an Experience: a director script and its music
  // lead there, texts come at the same changes and a count would beat against the song.
  const counting = on && spoken === 'tips' && !runtime.options?.experienceId;
  const counts = useMemo(
    () =>
      counting ? buildCountPlan(segments, plan, { seconds: secondsOf(pack), silenceLastSec }) : [],
    [counting, segments, plan, pack, silenceLastSec],
  );

  const now = useRef({ plan, counts, active, volume, musicHeard, ergStatus });
  useEffect(() => {
    now.current = { plan, counts, active, volume, musicHeard, ergStatus };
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
    const pieces = counts.flatMap(({ rpm }) => numberClip(rpm) ?? []);
    const wanted: VoiceFileId[] = [
      ...lines,
      ...(counts.length > 0 ? [...COUNT_BASE, ...new Set(pieces)] : []),
    ];
    void (async () => {
      void dropOldVoiceCaches();
      await loadPack(
        pack,
        async (id, data) => void ready.set(`${pack}/${id}`, await decodeVoice(data)),
        cancelled,
        wanted.filter((id) => !ready.has(`${pack}/${id}`)),
      );
      if (closed || keptPack.current === pack) return;
      const others = VOICE_FILES.filter((id) => !wanted.includes(id));
      await loadPack(pack, undefined, cancelled, others);
      if (!closed) keptPack.current = pack;
    })();
    return () => {
      closed = true;
    };
  }, [on, pack, plan, counts]);

  const { duck: setDuck, songPosition } = music;
  useEffect(() => {
    if (!on) return undefined;
    const ready = buffers.current;
    const gate = createVoiceGate(secondsOf(pack));
    const countGate = createCountGate();
    const duck = createDuck(setDuck);
    /** What is heard now. */
    let speaking: 'line' | 'count' | undefined;
    const ended = (): void => {
      speaking = undefined;
      duck.up();
    };
    const began = (what: 'line' | 'count'): void => {
      speaking = what;
      // No song clock = no song: silence, or an advert, whose volume is not ours to change.
      if (songPosition() !== null) duck.down();
    };
    /** Asked when a line is due: the trainer and the music may stop holding at any time. */
    const may = (id: VoiceLineId): boolean =>
      (!namesTrainer(id) || now.current.ergStatus === 'erg') &&
      (!ABOUT_MUSIC.has(id) || now.current.musicHeard);
    const say = (id: VoiceLineId | null): void => {
      const buffer = id && now.current.active ? ready.get(`${pack}/${id}`) : undefined;
      if (!buffer || !playVoice(buffer, now.current.volume, ended)) return;
      began('line');
    };
    const count = (rpm: number): boolean => {
      const number = numberClip(rpm);
      const bufferOf = (id: CountClipId): AudioBuffer | undefined => ready.get(`${pack}/${id}`);
      if (![...COUNT_BASE, ...(number ? [number] : [])].every(bufferOf)) return false;
      const phrase = scheduleCount(rpm, (id) => clipOf(bufferOf(id)!), pickClip);
      const clips = phrase.map(({ id, atSec }) => ({ buffer: bufferOf(id)!, atSec }));
      if (!playPhrase(clips, now.current.volume, ended)) return false;
      began('count');
      return true;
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
      const { plan: lines, counts: due, active: heard } = now.current;
      const next = countGate.tick(state, due, lines, heard && speaking === undefined);
      if (next && count(next.rpm)) countGate.started();
      // While it counts nothing else is said; what was due meanwhile is dropped as late.
      say(gate.tick(state, speaking === 'count' ? [] : lines, may));
    });
    const offEvents = subscribeSessionEvents((e) => {
      if (e.type === 'segmentChanged' && e.skipped) {
        gate.skipped();
        countGate.skipped();
        stopVoice();
      } else if (e.type === 'countdownTick') stopVoice();
      else if (e.type === 'finished') {
        if (speaking === 'count') stopVoice();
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
