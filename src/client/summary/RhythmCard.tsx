import { useMemo } from 'react';
import { RHYTHM_BAND_RPM, type RhythmResult } from '../../domain/cadence-coach';
import { useT } from '../i18n';
import { formatClock } from '../training/format';
import { Card } from '../ui/Card';
import { rhythmPaths, RHYTHM_CHART_H, RHYTHM_CHART_W } from './rhythm-chart';
import styles from './RhythmCard.module.css';

function Stat({ label, value, id }: { label: string; value: string; id: string }) {
  return (
    <div className={styles.stat}>
      <span className={styles.value} data-testid={id}>
        {value}
      </span>
      <span className={styles.label}>{label}</span>
    </div>
  );
}

/**
 * After a cadence-coach ride: the rhythm score (share of the time in the band, best streak), a
 * small chart of the cadence against the target, or, without a cadence reading, the plain fact
 * that nothing was scored.
 */
export function RhythmCard({ rhythm }: { rhythm: RhythmResult | null }) {
  const t = useT();
  const paths = useMemo(() => (rhythm ? rhythmPaths(rhythm.points) : null), [rhythm]);
  const scored = rhythm !== null && !rhythm.noSensor && rhythm.pct !== null;
  return (
    <Card className={styles.card} data-testid="summary-rhythm">
      <h2 className={styles.title}>{t('summary.rhythm.title')}</h2>
      {scored ? (
        <>
          <div className={styles.stats}>
            <Stat id="rhythm-pct" label={t('summary.rhythm.inBand')} value={`${rhythm.pct} %`} />
            <Stat
              id="rhythm-best"
              label={t('summary.rhythm.best')}
              value={formatClock(rhythm.bestStreakSec)}
            />
            <Stat
              id="rhythm-scored"
              label={t('summary.rhythm.scored')}
              value={formatClock(rhythm.scoredSec)}
            />
          </div>
          {paths && (
            <svg
              className={styles.chart}
              viewBox={`0 0 ${RHYTHM_CHART_W} ${RHYTHM_CHART_H}`}
              preserveAspectRatio="none"
              role="img"
              aria-label={t('summary.rhythm.chart')}
              data-testid="rhythm-chart"
            >
              <path className={styles.band} d={paths.band} />
              <path className={styles.target} d={paths.target} />
              <path className={styles.cadence} d={paths.cadence} />
            </svg>
          )}
          <ul className={styles.legend} aria-hidden="true">
            <li>
              <span className={styles.swatch} style={{ background: 'var(--z5)' }} />
              {t('summary.rhythm.legendCadence')}
            </li>
            <li>
              <span className={styles.swatch} style={{ background: 'var(--mut)' }} />
              {t('summary.rhythm.legendTarget', { band: RHYTHM_BAND_RPM })}
            </li>
          </ul>
          <p className={styles.hint}>{t('summary.rhythm.inBandHint', { band: RHYTHM_BAND_RPM })}</p>
        </>
      ) : (
        <p className={styles.note} data-testid="rhythm-no-sensor">
          {t('summary.rhythm.noSensor')}
        </p>
      )}
    </Card>
  );
}
