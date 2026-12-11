import type { SectionKind } from './choreography';
import type { TrackChoreo } from './workout';

/**
 * The music clock of the world: where the song is on its beat grid (beat, bar, phase) and which
 * part of it plays, from the song's cue sheet and the player's position. The world reads it every
 * frame to breathe on the beat instead of on a fixed sine.
 */
export interface MusicClock {
  bpm: number;
  beatsPerBar: number;
  /** Seconds into the recording. */
  songSec: number;
  /** Index of the beat now, counted from the grid's first bar line (negative before it). */
  beat: number;
  /** How far into the beat, 0..1 (0 = on the beat). */
  beatPhase: number;
  /** Index of the bar now (negative before the first bar line). */
  bar: number;
  /** 0 = the first beat of a bar. */
  beatInBar: number;
  /** Part of the song now; undefined before the first mark. */
  section?: SectionKind;
  /** Index of that part among the song's marks; -1 before the first one. */
  sectionIndex: number;
  /** Seconds since that part started (0 before the first one). */
  sectionSec: number;
  /** Which one of its kind that part is in the song, 1 = the first (0 before the first part). */
  sectionNth: number;
}

/** The beat pulse never runs faster than this (no flashing: WCAG 2.3.1 and the owner's 1.5 Hz). */
export const MAX_PULSE_HZ = 1.5;

export function musicClockAt(c: TrackChoreo, songSec: number): MusicClock {
  const period = 60 / c.bpm;
  const pos = (songSec - c.downbeatSec) / period;
  const beat = Math.floor(pos);
  const bpb = c.beatsPerBar;
  let sectionIndex = -1;
  for (let i = 0; i < c.marks.length; i++) {
    if ((c.marks[i]?.t ?? Infinity) <= songSec) sectionIndex = i;
    else break;
  }
  const mark = sectionIndex >= 0 ? c.marks[sectionIndex] : undefined;
  let nth = 0;
  for (let i = 0; i <= sectionIndex; i++) if (c.marks[i]?.kind === mark?.kind) nth++;
  return {
    bpm: c.bpm,
    beatsPerBar: bpb,
    songSec,
    beat,
    beatPhase: pos - beat,
    bar: Math.floor(beat / bpb),
    beatInBar: ((beat % bpb) + bpb) % bpb,
    ...(mark ? { section: mark.kind } : {}),
    sectionIndex,
    sectionSec: mark ? songSec - mark.t : 0,
    sectionNth: nth,
  };
}

/**
 * How many beats one pulse spans so that it stays at or under `maxHz`: 1, 2 or 4 (a bar in 4/4),
 * always counted from the bar line, so every pulse starts on a beat the listener hears as strong.
 */
export function pulseBeats(bpm: number, beatsPerBar = 4, maxHz = MAX_PULSE_HZ): number {
  const bps = bpm / 60;
  for (const n of [1, 2, 4]) {
    if (n <= beatsPerBar && bps / n <= maxHz + 1e-9) return n;
  }
  return beatsPerBar;
}

/**
 * The beat pulse 0..1: a smooth swell that peaks exactly on the pulse's beat (cosine, so it never
 * flashes) and is lowest halfway to the next one.
 */
export function beatPulse(clock: MusicClock, maxHz = MAX_PULSE_HZ): number {
  const n = pulseBeats(clock.bpm, clock.beatsPerBar, maxHz);
  const inPulse = ((clock.beat % n) + n) % n;
  const p = (inPulse + clock.beatPhase) / n;
  return 0.5 + 0.5 * Math.cos(p * 2 * Math.PI);
}
