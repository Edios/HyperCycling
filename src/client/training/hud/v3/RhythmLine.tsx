import type { RhythmState } from '../../../../domain/cadence-coach';
import { useT } from '../../../i18n';
import { formatClock } from '../../format';
import styles from './RhythmLine.module.css';

/**
 * The cadence-coach readout under the cadence bar: the share of the time in the band, the current
 * streak and the best one. It lights green while the rider is in the band and amber when not.
 */
export function RhythmLine({ rhythm }: { rhythm: RhythmState }) {
  const t = useT();
  return (
    <div className={styles.line} data-testid="rhythm-line" data-state={rhythm.last}>
      <span className={styles.pct} data-testid="rhythm-live-pct">
        {t('training.rhythm.label')} {rhythm.pct === null ? '—' : `${rhythm.pct} %`}
      </span>
      <span data-testid="rhythm-live-streak">
        {t('training.rhythm.streak')} {formatClock(rhythm.streakSec)}
      </span>
      <span className={styles.best} data-testid="rhythm-live-best">
        {t('training.rhythm.best')} {formatClock(rhythm.bestStreakSec)}
      </span>
    </div>
  );
}
