import { useMemo } from 'react';
import { EASY_RIDE_ID } from '../../domain/plan';
import { Link } from 'react-router-dom';
import type { Segment } from '../../domain/segments';
import { EffortRing } from '../brand/EffortRing';
import { useLang, useT, type MessageKey } from '../i18n';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ProfileChart } from '../ui/ProfileChart';
import type { DayState, WeekDay } from './plan-week';
import styles from './PlanWeek.module.css';
import { RideSplit } from '../ui/RideSplit';

export interface SessionInfo {
  name: string;
  minutes: number;
  /** Peak effort 1..10 of the served workout. */
  level: number;
  segments: readonly Segment[];
}

export interface PlanWeekProps {
  days: readonly WeekDay[];
  selected: number;
  onSelect: (index: number) => void;
  info: (workoutId: string) => SessionInfo | undefined;
  /** The day's session: rides it at once (today), or opens its settings. */
  onOpen: (day: WeekDay, ride: boolean) => void;
}

const STATE_KEY: Record<DayState, MessageKey> = {
  done: 'plan.week.done',
  today: 'plan.week.today',
  planned: 'plan.week.planned',
  rest: 'plan.week.rest',
  missed: 'plan.week.missed',
};

/** Label of a day's state; a day before the plan start and a skipped slot say so. */
function stateKey(d: WeekDay): MessageKey {
  if (d.beforeStart) return 'plan.week.beforeStart';
  if (d.skipped) return 'plan.week.skipped';
  return STATE_KEY[d.state];
}

function useDayFormats() {
  const [lang] = useLang();
  return useMemo(
    () => ({
      short: new Intl.DateTimeFormat(lang, { weekday: 'short' }),
      long: new Intl.DateTimeFormat(lang, { weekday: 'long' }),
      dayMonth: new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long' }),
      day: new Intl.DateTimeFormat(lang, { day: 'numeric' }),
    }),
    [lang],
  );
}

/** Week calendar (Mon..Sun) of the current plan week, with the tapped day's details below. */
export function PlanWeek({ days, selected, onSelect, info, onOpen }: PlanWeekProps) {
  const t = useT();
  const fmt = useDayFormats();
  const first = days[0]?.date;
  const last = days[days.length - 1]?.date;
  const range = first && last ? fmt.dayMonth.formatRange(first, last) : '';
  const current = days[selected];

  return (
    <section className={styles.week} data-testid="plan-week">
      <div className={styles.head}>
        <span className={styles.eyebrow}>{t('plan.week.title', { range })}</span>
        <span className={styles.hint}>{t('plan.week.hint')}</span>
      </div>
      <div className={styles.cal} role="group" aria-label={t('plan.week.label')}>
        {days.map((d) => {
          const s = d.free ? info(EASY_RIDE_ID) : d.workoutId ? info(d.workoutId) : undefined;
          const name = d.free ? t('plan.week.freeTitle') : s?.name;
          return (
            <button
              key={d.index}
              type="button"
              data-testid={`plan-day-${d.index}`}
              data-state={d.state}
              data-today={d.isToday || undefined}
              aria-pressed={d.index === selected}
              className={[styles.day, styles[d.state], d.isToday ? styles.isToday : ''].join(' ')}
              onClick={() => onSelect(d.index)}
            >
              {/* Named by its own text, so voice control can say what it sees; the state is added. */}
              <span className={styles.dn}>{fmt.short.format(d.date)}</span>{' '}
              <span className={styles.dd}>
                {fmt.day.format(d.date)}
                {d.state === 'done' && (
                  <span className={styles.tick} aria-hidden="true">
                    {' '}
                    ✓
                  </span>
                )}
              </span>{' '}
              {name !== undefined && <span className={styles.dw}>{name}</span>}{' '}
              {s && (
                <span className={styles.ring} aria-hidden="true">
                  <EffortRing effort={s.level} size={22} />
                </span>
              )}
              {s && (
                <span className={styles.dm}>
                  {s.minutes} {t('common.min')}
                </span>
              )}
              <span className={styles.srOnly}>, {t(stateKey(d))}</span>
            </button>
          );
        })}
      </div>
      {current && (
        <DayDetail
          day={current}
          info={
            current.free
              ? info(EASY_RIDE_ID)
              : current.workoutId
                ? info(current.workoutId)
                : undefined
          }
          onOpen={onOpen}
        />
      )}
    </section>
  );
}

function DayDetail({
  day,
  info,
  onOpen,
}: {
  day: WeekDay;
  info: SessionInfo | undefined;
  onOpen: (day: WeekDay, ride: boolean) => void;
}) {
  const t = useT();
  const fmt = useDayFormats();
  const eyebrow = `${fmt.long.format(day.date)}, ${fmt.dayMonth.format(day.date)} · ${t(stateKey(day))}`;

  const today = day.state === 'today';
  const openButton = (
    <div className={styles.go}>
      {today ? (
        <RideSplit
          testId="plan-day-open"
          label={t('plan.ride')}
          {...(info ? { rideLabel: `${t('plan.ride')}: ${info.name}` } : {})}
          disabled={!info}
          onRide={() => onOpen(day, true)}
          settings={{ onClick: () => onOpen(day, false), testId: 'plan-day-settings' }}
        />
      ) : (
        <Button
          disabled={!info}
          data-testid="plan-day-open"
          aria-label={info ? `${t('plan.week.view')}: ${info.name}` : undefined}
          onClick={() => onOpen(day, false)}
        >
          {t('plan.week.view')}
        </Button>
      )}
    </div>
  );

  if (day.free) {
    return (
      <Card className={styles.detail} data-testid="plan-day-detail">
        <span className={styles.tag}>{eyebrow}</span>
        <h3 className={styles.title}>{t('plan.week.freeTitle')}</h3>
        {info && (
          <>
            <p className={styles.lead}>
              {info.minutes} {t('common.min')} · {info.name}
            </p>
            <div className={styles.chart}>
              <ProfileChart segments={info.segments} height="4rem" />
            </div>
          </>
        )}
        <p className={styles.lead}>{t('plan.week.freeBody')}</p>
        {openButton}
        <Link to="/freestyle" className={styles.link}>
          {t('plan.week.pickFree')} ›
        </Link>
      </Card>
    );
  }

  if (!day.workoutId) {
    return (
      <Card className={styles.detail} data-testid="plan-day-detail">
        <span className={styles.tag}>{eyebrow}</span>
        <p className={styles.lead}>{t('plan.week.restBody')}</p>
      </Card>
    );
  }

  return (
    <Card className={styles.detail} data-testid="plan-day-detail">
      <span className={styles.tag}>{eyebrow}</span>
      <h3 className={styles.title}>{info?.name ?? t('plan.missing')}</h3>
      {info && (
        <>
          <p className={styles.lead}>
            {info.minutes} {t('common.min')} ·{' '}
            {t(day.slot === 'progres' ? 'tag.progres' : 'tag.freestyle')}
          </p>
          <div className={styles.chart}>
            <ProfileChart segments={info.segments} height="4rem" />
          </div>
        </>
      )}
      {day.state === 'done' ? <p className={styles.lead}>{t('plan.week.doneNote')}</p> : openButton}
    </Card>
  );
}
