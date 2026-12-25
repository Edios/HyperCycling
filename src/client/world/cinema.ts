import type { ExperienceQuality, Settings } from '../../domain/settings';

/**
 * Which picture an Experience gets: Cinematic (the `cinema` world quality) or Light (the picture as
 * it always was, at the rider's own World quality). On "Auto" a short measurement on the setup
 * screen decides (cinema-benchmark.ts); its answer belongs to this device, so it is kept in the
 * browser and not in the settings. No answer yet always means Light: a ride never waits for it.
 */

/** `auto` = may go down to Light when it runs slowly; `hold` = the rider asked for it. */
export type CinemaMode = 'auto' | 'hold';

export interface CinemaPick {
  cinema: boolean;
  /** Graphics card it was measured on: a laptop may start the browser on another one next time. */
  gpu: string;
}

export const CINEMA_PICK_KEY = 'hc.cinema.pick.v1';

export function readCinemaPick(): CinemaPick | undefined {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(CINEMA_PICK_KEY) ?? 'null');
    if (typeof v !== 'object' || v === null) return undefined;
    const { cinema, gpu } = v as Partial<CinemaPick>;
    return typeof cinema === 'boolean' && typeof gpu === 'string' ? { cinema, gpu } : undefined;
  } catch {
    return undefined;
  }
}

export function saveCinemaPick(pick: CinemaPick): void {
  try {
    localStorage.setItem(CINEMA_PICK_KEY, JSON.stringify(pick));
  } catch {
    // not remembered: the next visit measures again
  }
}

export function forgetCinemaPick(): void {
  try {
    localStorage.removeItem(CINEMA_PICK_KEY);
  } catch {
    // nothing was stored either
  }
}

/** Cinematic was too slow (or failed) in a ride: the next one starts Light. */
export function rejectCinema(): void {
  saveCinemaPick({ cinema: false, gpu: readCinemaPick()?.gpu ?? '' });
}

type QualitySettings = Pick<Settings, 'experienceQuality' | 'hyperrideQuality'>;

export const experienceQualityOf = (s: QualitySettings): ExperienceQuality =>
  s.experienceQuality ?? 'auto';

/** Auto has something to decide; a rider who set the World quality to Low already did. */
export const cinemaUndecided = (s: QualitySettings): boolean =>
  experienceQualityOf(s) === 'auto' && s.hyperrideQuality !== 'low';

/** How the ride that starts now is drawn; undefined = Light. */
export function cinemaMode(s: QualitySettings): CinemaMode | undefined {
  if (experienceQualityOf(s) === 'cinema') return 'hold';
  return cinemaUndecided(s) && readCinemaPick()?.cinema ? 'auto' : undefined;
}
