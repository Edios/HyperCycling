import { useMemo } from 'react';
import { EffortRing } from '../brand/EffortRing';
import { useLang, useT } from '../i18n';
import { Card } from '../ui/Card';
import type { WeekTotals } from './plan-week';
import styles from './WeekProgress.module.css';

export interface WeekProgressProps {
  week: number;
  weeks: number;
  totals: WeekTotals;
  /** Whole plan: sessions closed and all sessions. */
  planDone: number;
  planTotal: number;
  light: boolean;
  hardest?: { date: Date; name: string; level: number };
  nextWeek?: { rides: number; minutes: number };
}

/** Week progress: ring, rides and minutes, the whole-plan bar and the week's details. */
export function WeekProgress({
  week,
  weeks,
  totals,
  planDone,
  planTotal,
  light,
  hardest,
  nextWeek,
}: WeekProgressProps) {
  const t = useT();
  const [lang] = useLang();
  const dayFmt = useMemo(() => new Intl.DateTimeFormat(lang, { weekday: 'short' }), [lang]);
  const pct = planTotal > 0 ? Math.round((planDone / planTotal) * 100) : 0;
  const ringEffort = totals.rides > 0 ? (totals.ridesDone / totals.rides) * 10 : 0;

  return (
    <Card className={styles.card} data-testid="week-progress">
      <div className={styles.top}>
        <EffortRing
          effort={ringEffort}
          size={76}
          text={`${totals.ridesDone}/${totals.rides}`}
          label={t('plan.progress.ringLabel', { done: totals.ridesDone, total: totals.rides })}
        />
        <div>
          <span className={styles.eyebrow}>{t('plan.progress.eyebrow', { week, weeks })}</span>
          <div className={styles.num} data-testid="week-rides">
            {t('plan.progress.rides', { done: totals.ridesDone, total: totals.rides })}
          </div>
          <p className={styles.lead}>
            {t('plan.progress.minutes', { done: totals.minutesDone, total: totals.minutes })} ·{' '}
            {t('plan.progress.whole', { pct })}
          </p>
        </div>
      </div>
      <div className={styles.bar} role="presentation">
        <i style={{ width: `${pct}%` }} />
      </div>
      <div data-testid="plan-done" className={styles.count}>
        <b>{planDone}</b> <span>{t('plan.doneOf', { total: planTotal })}</span>
      </div>

      <div className={styles.details}>
        <span className={styles.eyebrow}>{t('plan.progress.details')}</span>
        <dl>
          <div className={styles.row}>
            <dt>{t('plan.progress.goal')}</dt>
            <dd>{t(light ? 'plan.progress.goalLight' : 'plan.progress.goalBuild')}</dd>
          </div>
          {hardest && (
            <div className={styles.row}>
              <dt>{t('plan.progress.hardest')}</dt>
              <dd>
                {t('plan.progress.hardestValue', {
                  day: dayFmt.format(hardest.date),
                  name: hardest.name,
                  level: hardest.level,
                })}
              </dd>
            </div>
          )}
          {totals.missed > 0 && (
            <div className={styles.row} data-testid="week-missed">
              <dt>{t('plan.progress.missed')}</dt>
              <dd>{t('plan.progress.missedValue', { n: totals.missed })}</dd>
            </div>
          )}
          {nextWeek && (
            <div className={styles.row}>
              <dt>{t('plan.progress.nextWeek')}</dt>
              <dd>
                {t('plan.progress.nextWeekValue', {
                  rides: nextWeek.rides,
                  minutes: nextWeek.minutes,
                })}
              </dd>
            </div>
          )}
        </dl>
      </div>
    </Card>
  );
}
