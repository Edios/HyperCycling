/**
 * The cadence pulse (owner review v3, "Redesign pierścienia RPM"): one beat per crank turn at the
 * block's target cadence, in every ride. The TEMPO is always the target cadence, so the pulse
 * always shows how the rider must pedal. When a song with a beat grid plays at a matching tempo
 * (1:1 or 2x, within 3 %), only the PHASE is taken from the song: the block's first turn starts on
 * the song's beat nearest to the block start, then the turns run on at the target cadence.
 */

/** A song's beat grid at this moment: its tempo, a bar line and where the song is now. */
export interface SongBeat {
  bpm: number;
  downbeatSec: number;
  songSec: number;
}

/** How far a song's tempo may be from the cadence (or twice it) to set the pulse's phase. */
export const PULSE_TEMPO_TOLERANCE = 0.03;

const valid = (n: number): boolean => Number.isFinite(n) && n > 0;

/** Whether a song at `bpm` goes with `rpm`: one beat per turn, or two (a fast song), within 3 %. */
export function songFitsCadence(bpm: number, rpm: number): boolean {
  if (!valid(bpm) || !valid(rpm)) return false;
  return [1, 2].some((k) => Math.abs(bpm / (rpm * k) - 1) <= PULSE_TEMPO_TOLERANCE);
}

/**
 * Crank turns counted since the pulse's anchor, at `rpm`: the whole part counts the turns, the
 * fraction is the phase of the current one (0 = the pulse). Without a fitting song the anchor is
 * the block start; with one it is the song beat nearest to the block start. Null without a target.
 */
export function cadenceTurns(
  rpm: number | undefined,
  blockElapsedSec: number,
  song?: SongBeat | null,
): number | null {
  if (rpm === undefined || !valid(rpm) || !Number.isFinite(blockElapsedSec)) return null;
  const perSec = rpm / 60;
  if (song && songFitsCadence(song.bpm, rpm) && Number.isFinite(song.songSec)) {
    const beat = 60 / song.bpm;
    const blockStart = song.songSec - blockElapsedSec;
    const anchor = song.downbeatSec + Math.round((blockStart - song.downbeatSec) / beat) * beat;
    return (song.songSec - anchor) * perSec;
  }
  return Math.max(0, blockElapsedSec) * perSec;
}
