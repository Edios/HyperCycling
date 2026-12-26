import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { experienceText } from '../../domain/experience';
import type { Plan, PlanProgress } from '../../domain/plan';
import { flattenWorkout } from '../../domain/segments';
import type { SessionLog } from '../../domain/session-log';
import { scaleForPlan } from '../../domain/scale';
import { resolveResistanceMode } from '../../domain/settings';
import type { Workout } from '../../domain/workout';
import { visibleExperiences } from '../experience/visible';
import { localizedText } from '../data/localized';
import { getRepositories } from '../data/repositories';
import { useLibrary } from '../data/useLibrary';
import { useSettings } from '../data/useSettings';
import { completedIds, featuredExperience } from '../experience/featured';
import { NewDot } from '../guide/NewDot';
import { useLang, useT } from '../i18n';
import { difficultyOf, minutesOf } from '../select/model';
import { clearRideNow, requestRideNow } from '../training/ride-again';
import { primeSound } from '../training/sound';
import { useActivePlan } from '../select/useActivePlan';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EffortRing } from '../brand/EffortRing';
import { BikeSwitch } from './BikeSwitch';
import { FirstVisit } from './FirstVisit';
import { useNewRider } from './new-rider';
import { Icon } from '../ui/Icon';
import motion from '../ui/icon-motion.module.css';
import { ProfileChart } from '../ui/ProfileChart';
import { CoachMarks } from '../tour/CoachMarks';
import { useTour } from '../tour/useTour';
import { APP_TOUR_KEY, APP_TOUR_PARAM, APP_TOUR_STEPS, APP_TOUR_VALUE } from './app-tour';
import {
  dayPart,
  formatRidden,
  monthSummary,
  planSetupUrl,
  todayState,
  weekCounts,
  type TodayState,
} from './today';
import buttonStyles from '../ui/Button.module.css';
import styles from './Home.module.css';

const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? 'dev';

const MODES = [
  {
    id: 'plan',
    to: '/plan',
    icon: 'plan',
    color: 'var(--plan)',
    label: 'nav.plan',
    body: 'home.modePlan',
  },
  {
    id: 'free',
    to: '/freestyle',
    icon: 'freestyle',
    color: 'var(--free)',
    label: 'nav.trainings',
    body: 'home.modeFree',
  },
  {
    id: 'experience',
    to: '/experiences',
    icon: 'experience',
    color: 'var(--exp)',
    label: 'nav.experience',
    body: 'experience.tagline',
  },
] as const;

function useSessionLogs(): SessionLog[] {
  const [logs, setLogs] = useState<SessionLog[]>([]);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const repos = await getRepositories();
        const list = await repos.sessionLogs.list();
        if (live) setLogs(list);
      } catch (err) {
        console.warn('Loading session logs failed', err);
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  return logs;
}

/**
 * The short tour of Start and the app frame (R14). It never opens by itself: the "Show me around"
 * button of How it works opens Start with `?tour=app`, which starts it once the screen has settled.
 */
function useAppTour() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const tour = useTour(APP_TOUR_KEY, APP_TOUR_STEPS.length);
  const startTour = tour.start;
  const steps = useMemo(
    () =>
      APP_TOUR_STEPS.map((step) => ({
        id: step.id,
        targets: step.targets,
        title: t(step.title),
        body: t(step.body),
      })),
    [t],
  );
  const asked = params.get(APP_TOUR_PARAM) === APP_TOUR_VALUE;
  useEffect(() => {
    if (!asked) return;
    // The parameter is used once: Back or a reload does not start the tour again. Removing it
    // re-runs this effect, so the timer is not cleared on that run (a late start is harmless).
    const next = new URLSearchParams(params);
    next.delete(APP_TOUR_PARAM);
    setParams(next, { replace: true });
    window.setTimeout(startTour, 400);
  }, [asked, params, setParams, startTour]);
  return { tour, steps };
}

function capitalize(s: string): string {
  return s.charAt(0).toLocaleUpperCase() + s.slice(1);
}

/**
 * Start tab: a greeting with the date and the week's progress, today's plan ride, shortcuts to
 * the three ways to ride, what is new in Experience and the month so far.
 */
export function Home() {
  const newRider = useNewRider();
  const [welcomed, setWelcomed] = useState(false);
  // "Show me around" asked for the tour of Start: show Start, not the question.
  const [params] = useSearchParams();
  const [touring] = useState(() => params.get(APP_TOUR_PARAM) === APP_TOUR_VALUE);
  if (!touring && newRider === undefined) return <div className={styles.home} aria-busy="true" />;
  if (!touring && newRider && !welcomed) return <FirstVisit onDone={() => setWelcomed(true)} />;
  return <Start />;
}

function Start() {
  const t = useT();
  const [lang] = useLang();
  const active = useActivePlan();
  const { settings } = useSettings();
  const logs = useSessionLogs();
  // Fixed for the life of the screen, so the card does not change under the rider at midnight.
  const [now] = useState(() => new Date());

  const today = useMemo<TodayState | undefined>(
    () =>
      active.state === 'ready'
        ? todayState(active.plan, active.progress, settings.equipment, now)
        : undefined,
    [active, settings.equipment, now],
  );
  const month = useMemo(() => monthSummary(logs, now), [logs, now]);
  // The newest Experience not completed yet.
  const featured = useMemo(
    () => featuredExperience(visibleExperiences(), completedIds(logs)),
    [logs],
  );
  const tour = useAppTour();

  const dateLine = new Intl.DateTimeFormat(lang, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(now);
  const monthName = new Intl.DateTimeFormat(lang, { month: 'long' }).format(now);

  return (
    <div className={styles.home} data-testid="home">
      <section className={styles.hello} data-testid="home-hello">
        <div className={styles.helloTop}>
          <p className={styles.eyebrow}>{capitalize(dateLine)}</p>
          <BikeSwitch />
        </div>
        <h1>{t(`home.greet.${dayPart(now)}`)}</h1>
        {active.state === 'ready' && today && (
          <WeekLine plan={active.plan} progress={active.progress} today={today} />
        )}
      </section>

      <div className={styles.split}>
        <div className={styles.mainCol}>
          {active.state === 'ready' && today ? (
            <TodayCard plan={active.plan} progress={active.progress} today={today} />
          ) : active.state === 'none' ? (
            <NoPlanCard />
          ) : (
            <Card hero className={styles.today} aria-busy="true" />
          )}

          <section className={styles.modesBlock} data-tour="modes">
            <p className={styles.eyebrow}>{t('home.orPick')}</p>
            <div className={styles.modes} role="group" aria-label={t('home.modesLabel')}>
              {MODES.map((m) => (
                <Link
                  key={m.id}
                  to={m.to}
                  className={`${styles.mode} ${motion.host}`}
                  style={{ '--mc': m.color } as CSSProperties}
                  data-tile={m.id}
                >
                  <Icon name={m.icon} size="1.75rem" motion />
                  <b>{t(m.label)}</b>
                  <span>{t(m.body)}</span>
                </Link>
              ))}
            </div>
          </section>
        </div>

        <aside className={styles.aside}>
          {featured && (
            <Card className={styles.newExp} data-testid="home-new-experience">
              <span className={styles.tag}>{t('home.newInExperience')}</span>
              <h2>{experienceText(featured, lang).title}</h2>
              <p className={styles.lead}>{experienceText(featured, lang).description}</p>
              <Link to="/experiences" className={styles.more}>
                {t('home.see')} ›
              </Link>
            </Card>
          )}
          <Card className={styles.month} data-testid="home-month">
            <span className={styles.eyebrow}>{capitalize(monthName)}</span>
            <div className={styles.num}>
              {month.rides > 0
                ? t('home.monthRides', {
                    count: month.rides,
                    time: formatRidden(month.riddenSec, t('common.min')),
                  })
                : t('home.monthNone')}
            </div>
            {/* The ride history lives in the Profile. */}
            <Link to="/profile" className={styles.more}>
              {t('home.history')} ›
            </Link>
          </Card>
        </aside>
      </div>

      <CoachMarks steps={tour.steps} tour={tour.tour} />
      <footer className={styles.footer} data-testid="home-footer">
        <p className={styles.footerInfo}>{t('home.footerInfo')}</p>
        <nav className={styles.footerLinks} aria-label={t('home.footerInfo')}>
          <a href="https://github.com/Edios/HyperCycling" target="_blank" rel="noopener">
            {t('home.footerGithub')}
          </a>
          <Link to="/settings?section=about">{t('home.footerPrivacy')}</Link>
          <Link to="/settings?section=about">{t('home.footerAbout')}</Link>
          <span>
            <Link to="/whats-new" data-testid="footer-whats-new">
              {t('whatsNew.footer', { version: APP_VERSION })}
            </Link>
            <NewDot />
          </span>
        </nav>
        <p className={styles.footerCredit}>
          {t('home.bpmCredit')}{' '}
          <a href="https://getsongbpm.com" target="_blank" rel="noopener">
            {t('home.bpmSource')}
          </a>
          {' · '}
          <a href="https://www.deezer.com" target="_blank" rel="noopener">
            {t('home.bpmSourceDeezer')}
          </a>
        </p>
      </footer>
    </div>
  );
}

function WeekLine({
  plan,
  progress,
  today,
}: {
  plan: Plan;
  progress: PlanProgress;
  today: TodayState;
}) {
  const t = useT();
  const { settings } = useSettings();
  if (today.kind === 'complete') return <p className={styles.lead}>{t('plan.complete')}</p>;
  const c = weekCounts(plan, progress, settings.equipment, today.week);
  const pct = c.total > 0 ? Math.round((c.done / c.total) * 100) : 0;
  return (
    <div className={styles.week} data-testid="home-week">
      <p className={styles.lead}>
        {t('home.weekLine', {
          week: today.week,
          weeks: plan.weeks.length,
          done: c.done,
          total: c.total,
        })}
      </p>
      <div className={styles.bar} role="presentation">
        <div style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function TodayCard({
  plan,
  progress,
  today,
}: {
  plan: Plan;
  progress: PlanProgress;
  today: TodayState;
}) {
  const t = useT();
  const [lang] = useLang();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const { workouts } = useLibrary();
  const base =
    today.kind === 'complete' ? undefined : workouts.find((w) => w.id === today.workoutId);
  // Scaled to the plan's length and difficulty, as the Plan tab and the ride show it.
  const workout = useMemo<Workout | undefined>(() => {
    if (!base) return undefined;
    try {
      return scaleForPlan(base, progress.settings);
    } catch (err) {
      console.warn('Scaling the session for today failed, showing it unscaled', err);
      return base;
    }
  }, [base, progress.settings]);
  const segments = useMemo(
    () =>
      workout ? flattenWorkout(workout, settings.effortTable, resolveResistanceMode(settings)) : [],
    [workout, settings],
  );

  if (today.kind === 'complete') {
    return (
      <Card hero className={styles.today} data-testid="home-today" data-state="complete">
        <span className={styles.tag}>{t('home.todayTag')}</span>
        <h2>{t('plan.complete')}</h2>
        <p className={styles.lead}>{t('plan.completeBody')}</p>
        <Link to="/plans" className={styles.more}>
          {t('plan.choose')} ›
        </Link>
      </Card>
    );
  }

  return (
    <Card hero className={styles.today} data-testid="home-today" data-state={today.kind}>
      <div className={styles.cardHead}>
        <div>
          <span className={styles.tag}>
            {t('home.todayPlan', { week: today.week, weeks: plan.weeks.length })}
          </span>
          <h2>{workout ? localizedText(workout, lang).name : '…'}</h2>
        </div>
        {workout && (
          <EffortRing
            effort={difficultyOf(segments)}
            size={60}
            label={t('free.difficulty', { n: difficultyOf(segments) })}
          />
        )}
      </div>
      {workout && (
        <>
          <p className={styles.lead}>
            {minutesOf(workout)} {t('common.min')} · {localizedText(workout, lang).description}
          </p>
          <div className={styles.chart}>
            <ProfileChart segments={segments} height="4rem" solid />
          </div>
        </>
      )}
      {today.kind === 'done' ? (
        <p className={styles.doneLine} data-testid="home-done-today">
          ✓ {t('home.doneToday')}
        </p>
      ) : (
        <>
          <Button
            variant="primary"
            size="big"
            className={styles.ride}
            data-testid="home-ride"
            disabled={!workout}
            onClick={() => {
              primeSound();
              requestRideNow(today.workoutId);
              navigate(planSetupUrl(today.workoutId, plan.id, today.week, today.slot, today.cycle));
            }}
          >
            <Icon name="play" size={24} /> {t('home.ride')}
          </Button>
          <Link
            to={planSetupUrl(today.workoutId, plan.id, today.week, today.slot, today.cycle)}
            className={styles.more}
            data-testid="home-ride-settings"
            onClick={clearRideNow}
          >
            {t('home.rideSettings')} ›
          </Link>
        </>
      )}
    </Card>
  );
}

function NoPlanCard() {
  const t = useT();
  return (
    <Card hero className={styles.today} data-testid="home-today" data-state="none">
      <span className={styles.tag}>{t('home.todayTag')}</span>
      <h2>{t('home.noPlanTitle')}</h2>
      <p className={styles.lead}>{t('home.noPlanBody')}</p>
      <div className={styles.paths}>
        {/* Links styled as the v3 slanted buttons, like Ride (owner, 29.11: one button style). */}
        <Link to="/plans/wizard" className={`${buttonStyles.btn} ${buttonStyles.pri}`}>
          {t('plan.build')}
        </Link>
        <Link to="/plans" className={buttonStyles.btn}>
          {t('welcome.browse')}
        </Link>
      </div>
    </Card>
  );
}
