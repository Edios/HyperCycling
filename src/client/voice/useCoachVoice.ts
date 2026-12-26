import { useEffect, useMemo, useRef } from 'react';
import { bikeOf, hasKnob } from '../../domain/bike';
import {
  buildVoicePlan,
  createVoiceGate,
  wentBack,
  type VoiceLine,
  type VoiceLineId,
} from '../../domain/coach-voice';
import { resolveCoachVoice } from '../../domain/settings';
import { useSettings } from '../data/useSettings';
import { useLang } from '../i18n';
import {
  subscribeSessionEvents,
  useSessionStore,
  type SessionRuntime,
} from '../training/session-store';
import { createDuck } from './duck';
import { loadPack, packFor, secondsOf } from './files';
import { decodeVoice, playVoice, stopVoice } from './player';

/** The closing line waits for the three closing tones. */
const AFTER_TONES_MS = 900;

interface Options {
  runtime: SessionRuntime;
  /** False while the ride is muted, its sounds are off, or a live instructor leads. */
  active: boolean;
  /** A smart trainer sets the load: "a bit harder now" instead of "add resistance". */
  trainerMode: boolean;
  /** A song plays now: without one, nobody is told that the music drops out. */
  musicHeard: boolean;
  music: { duck(share: number): void; songPosition(): unknown };
}

const seedOf = (id: string): number => [...id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);

/** The spoken coach of a ride. With the setting off it subscribes to nothing and loads nothing. */
export function useCoachVoice({ runtime, active, trainerMode, musicHeard, music }: Options): void {
  const { settings } = useSettings();
  const [lang] = useLang();
  const { on, voice, level, volume } = resolveCoachVoice(settings);
  const pack = packFor(lang, voice);
  const { segments, workout, players } = runtime;
  // A group shares one voice: only commands that hold for everyone.
  const spoken = players.length > 1 ? 'commands' : level;
  const knob = !trainerMode && hasKnob(bikeOf(settings));
  const silenceLastSec = runtime.config.music ? (workout.silenceLastSec ?? 0) : 0;
  const seed = seedOf(runtime.rideId ?? workout.id);
  const plan = useMemo(
    (): VoiceLine[] =>
      on
        ? buildVoicePlan(segments, {
            seconds: secondsOf(pack),
            level: spoken,
            knob,
            silenceLastSec,
            seed,
          })
        : [],
    [on, segments, pack, spoken, knob, silenceLastSec, seed],
  );

  const now = useRef({ plan, active, volume, musicHeard });
  useEffect(() => {
    now.current = { plan, active, volume, musicHeard };
  });
  useEffect(() => {
    if (!active) stopVoice();
  }, [active]);

  const { duck: setDuck, songPosition } = music;
  useEffect(() => {
    if (!on) return undefined;
    const buffers = new Map<VoiceLineId, AudioBuffer>();
    let closed = false;
    void loadPack(
      pack,
      async (id, data) => void buffers.set(id, await decodeVoice(data)),
      () => closed,
    );

    const gate = createVoiceGate(secondsOf(pack));
    const duck = createDuck(setDuck);
    const say = (id: VoiceLineId | null): void => {
      if (id === 'silence' && !now.current.musicHeard) return;
      const buffer = id && now.current.active ? buffers.get(id) : undefined;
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
      say(gate.tick(state, now.current.plan));
    });
    const offEvents = subscribeSessionEvents((e) => {
      if (e.type === 'segmentChanged' && e.skipped) {
        gate.skipped();
        stopVoice();
      } else if (e.type === 'countdownTick') stopVoice();
      else if (e.type === 'finished') {
        const id = gate.finish(segments);
        const buffer = id && now.current.active ? buffers.get(id) : undefined;
        const { volume: level } = now.current;
        // Said over the summary: the ride screen and its music are gone by then.
        if (buffer) setTimeout(() => playVoice(buffer, level, () => undefined), AFTER_TONES_MS);
      }
    });
    return () => {
      closed = true;
      offState();
      offEvents();
      duck.reset();
      // The closing line goes on over the summary; anything else ends with the ride screen.
      if (status !== 'finished') stopVoice();
    };
  }, [on, pack, segments, setDuck, songPosition]);
}
