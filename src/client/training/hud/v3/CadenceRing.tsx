import type { SongBeat } from '../../../../domain/cadence-pulse';
import { useT } from '../../../i18n';
import { useCadenceTurn } from './useCadenceTurn';
import styles from './CadenceRing.module.css';

export interface CadenceRingProps {
  /** The block's target cadence. */
  rpm: number;
  /** No pulse, a still ring (Ogranicz ruch). */
  reducedMotion: boolean;
  /** The beat grid of the song playing now, when it has one; null without. */
  getSong?: () => SongBeat | null;
}

/**
 * The cadence ring (owner review v3): the target cadence inside a ring that pulses once per crank
 * turn at that cadence, so the rider sees how to pedal without a cadence sensor. A song with a
 * beat grid at a matching tempo only sets when the turns start (on its beat); the tempo is always
 * the target (`cadenceTurns`). The pulse follows the ride's own clock and stops with a pause.
 */
export function CadenceRing({ rpm, reducedMotion, getSong }: CadenceRingProps) {
  const t = useT();
  // Still with reduced motion: no turn, no pulse.
  const shownTurn = useCadenceTurn(rpm, reducedMotion, getSong);
  return (
    <div
      className={styles.ring}
      data-testid="cadence-ring"
      data-turn={shownTurn ?? undefined}
      data-motion={reducedMotion ? 'off' : 'on'}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true" className={styles.svg}>
        <circle cx="50" cy="50" r="44" className={styles.track} />
        <circle cx="50" cy="50" r="44" className={styles.arc} />
      </svg>
      {/* A new element per turn restarts the pulse; none before the first turn or when still. */}
      {shownTurn !== null && shownTurn >= 0 && (
        <span
          key={shownTurn}
          className={styles.pulse}
          data-testid="cadence-pulse"
          aria-hidden="true"
        />
      )}
      <span className={styles.mid}>
        <b data-testid="rpm-value-number">{Math.round(rpm)}</b>
        <small>{t('training.hud.rpmUnit')}</small>
        <small className={styles.cap}>{t('training.hud.cadenceTarget')}</small>
      </span>
    </div>
  );
}
