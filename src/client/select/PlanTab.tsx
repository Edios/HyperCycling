import { resolveResistanceMode } from '../../domain/settings';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  EASY_RIDE_ID,
  easyRideSettings,
  nextSession,
  weekStatus,
  type Plan,
  type PlanProgress,
  type PlanSlot,
} from '../../domain/plan';
import { flattenWorkout } from '../../domain/segments';
import { scaleForPlan } from '../../domain/scale';
import type { Workout } from '../../domain/workout';
import { localizedText } from '../data/localized';
import { useLibrary } from '../data/useLibrary';
import { useSettings } from '../data/useSettings';
import { useLang, useT } from '../i18n';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ProfileChart } from '../ui/ProfileChart';
import { LeavePlan } from './LeavePlan';
import { effectiveSession, swapAlternativeId } from '../plans/effective-session';
import { minutesOf } from './model';
import { SwapModal } from './SwapModal';
import { useActivePlan } from './useActivePlan';
import { buildWeek, shownWeek, weekTotals, type WeekDay } from './plan-week';
import { PlanWeek, type SessionInfo } from './PlanWeek';
import { WeekProgress } from './WeekProgress';
import { clearRideNow } from '../training/ride-again';
import { useRideNow } from '../training/useRideNow';
import { rhythmKey, rideDays, workoutPeakLevel } from '../plans/model';
import { PlanGallery } from '../plans/PlanGallery';
import styles from './PlanTab.module.css';

const SLOTS: readonly PlanSlot[] = ['progres', 'freestyle'];
const MARK = { done: '✓', skipped: '–', open: '○' } as const;

function setupUrl(
  workoutId: string,
  planId: string,
  week: number,
  slot: PlanSlot,
  cycle: number,
): string {
  const cyclePart = cycle > 1 ? `&cycle=${cycle}` : '';
  return `/setup/${encodeURIComponent(workoutId)}?plan=${encodeURIComponent(planId)}&week=${week}&slot=${slot}${cyclePart}`;
}

/** Plan tab: active plan header, next session hero card and the weeks list. */
export function PlanTab() {
  const active = useActivePlan();
  if (active.state === 'loading') return <div className={styles.page} aria-busy="true" />;
  if (active.state === 'none') return <Welcome />;
  return <ActivePlanView plan={active.plan} progress={active.progress} />;
}

/** No active plan: the plan picker itself, one step from a plan. */
function Welcome() {
  return (
    <div data-testid="plan-empty">
      <PlanGallery />
    </div>
  );
}

function EmptyState() {
  const t = useT();
  return (
    <div className={styles.empty} data-testid="plan-complete">
      <h1>{t('plan.complete')}</h1>
      <p>{t('plan.completeBody')}</p>
      <Link to="/plans" className={styles.cta}>
        {t('plan.choose')}
      </Link>
    </div>
  );
}

function ActivePlanView({ plan, progress }: { plan: Plan; progress: PlanProgress }) {
  const t = useT();
  const [lang] = useLang();
  const navigate = useNavigate();
  const rideNow = useRideNow();
  const { settings } = useSettings();
  const { workouts, loaded: libraryLoaded } = useLibrary();
  const [swapping, setSwapping] = useState(false);
  const [now] = useState(() => new Date());

  const byId = useMemo(() => new Map(workouts.map((w) => [w.id, w])), [workouts]);
  const equipment = settings.equipment;
  const next = useMemo(() => {
    const n = nextSession(plan, progress);
    if (!n) return n;
    const workoutId = effectiveSession(
      plan,
      n.week,
      n.slot,
      equipment,
      progress.settings.layout,
      progress.settings.skipFirstTest,
      n.cycle,
    );
    return { ...n, workoutId: workoutId ?? n.workoutId };
  }, [plan, progress, equipment]);
  const planText = localizedText(plan, lang);

  const counts = useMemo(() => {
    let done = 0;
    let total = 0;
    for (let week = 1; week <= plan.weeks.length; week++) {
      const st = weekStatus(plan, progress, week);
      for (const slot of SLOTS) {
        // Weeks without a session in this slot (or layout) are not sessions at all.
        const id = effectiveSession(
          plan,
          week,
          slot,
          equipment,
          progress.settings.layout,
          progress.settings.skipFirstTest,
          next?.cycle,
        );
        if (id === undefined) continue;
        total++;
        if (st[slot] !== 'open') done++;
      }
    }
    return { done, total };
  }, [plan, progress, equipment, next]);

  const minutes = progress.settings.sessionMinutes;
  const currentWeek = next?.week;

  const nextWorkout = next ? byId.get(next.workoutId) : undefined;
  const scaled = useMemo<Workout | undefined>(() => {
    if (!nextWorkout) return undefined;
    try {
      return scaleForPlan(nextWorkout, progress.settings);
    } catch (err) {
      console.warn('Scaling the next session failed, showing it unscaled', err);
      return nextWorkout;
    }
  }, [nextWorkout, progress.settings]);
  const segments = useMemo(
    () =>
      scaled ? flattenWorkout(scaled, settings.effortTable, resolveResistanceMode(settings)) : [],
    [scaled, settings],
  );

  // A done session shows the workout really ridden (a swap, or an older version of the plan).
  const cycle = next?.cycle ?? 1;
  const riddenId = useMemo(() => {
    const ids = new Map<string, string>();
    for (const e of progress.entries) {
      if (e.status === 'done' && (e.cycle ?? 1) === cycle && byId.has(e.workoutId))
        ids.set(`${e.week}-${e.slot}`, e.workoutId);
    }
    return (week: number, slot: PlanSlot) => ids.get(`${week}-${slot}`);
  }, [progress.entries, cycle, byId]);

  // The plan week on this calendar week (a week closed earlier this week stays on screen).
  const shownWeekNo = useMemo(
    () => (next ? shownWeek(progress, next.cycle, next.week, now) : undefined),
    [next, progress, now],
  );
  const days = useMemo<WeekDay[] | undefined>(() => {
    if (!next || shownWeekNo === undefined) return undefined;
    const week = shownWeekNo;
    const st = weekStatus(plan, progress, week);
    const serve = (slot: PlanSlot) =>
      riddenId(week, slot) ??
      effectiveSession(
        plan,
        week,
        slot,
        equipment,
        progress.settings.layout,
        progress.settings.skipFirstTest,
        next.cycle,
      );
    return buildWeek({
      rideDays: rideDays(progress.settings.layout, progress.settings.trainingDays),
      week,
      status: (slot) => st[slot],
      serve,
      ridden: (slot) =>
        progress.entries.find(
          (e) => (e.cycle ?? 1) === next.cycle && e.week === week && e.slot === slot,
        )?.riddenSec,
      now,
      startedAt: new Date(progress.startedAt),
    });
  }, [next, shownWeekNo, plan, progress, equipment, now, riddenId]);
  // The next plan week's sessions (for the week details).
  const nextWeekIds = useMemo<string[]>(() => {
    if (shownWeekNo === undefined || shownWeekNo >= plan.weeks.length) return [];
    return SLOTS.flatMap((slot) => {
      const id = effectiveSession(
        plan,
        shownWeekNo + 1,
        slot,
        equipment,
        progress.settings.layout,
        progress.settings.skipFirstTest,
        next?.cycle,
      );
      return id === undefined ? [] : [id];
    });
  }, [shownWeekNo, plan, equipment, progress.settings, next]);

  // Name, scaled minutes, peak effort and profile of each workout the calendar shows.
  const planSettings = progress.settings;
  const infoById = useMemo(() => {
    const ids = new Set<string>(nextWeekIds);
    for (const d of days ?? []) if (d.workoutId !== undefined) ids.add(d.workoutId);
    const easy = days?.some((d) => d.free) === true;
    if (easy) ids.add(EASY_RIDE_ID);
    const out = new Map<string, SessionInfo>();
    for (const id of ids) {
      const w = byId.get(id);
      if (!w) continue;
      let shown = w;
      try {
        // The optional ride is easy at any difficulty.
        shown = scaleForPlan(
          w,
          easy && id === EASY_RIDE_ID ? easyRideSettings(planSettings) : planSettings,
        );
      } catch (err) {
        console.warn('Scaling a calendar session failed, showing it unscaled', err);
      }
      out.set(id, {
        name: localizedText(w, lang).name,
        minutes: minutesOf(shown),
        level: workoutPeakLevel(shown),
        segments: flattenWorkout(shown, settings.effortTable, resolveResistanceMode(settings)),
      });
    }
    return out;
  }, [days, nextWeekIds, byId, planSettings, settings, lang]);
  const info = (id: string): SessionInfo | undefined => infoById.get(id);

  const [picked, setPicked] = useState<number | undefined>();
  const selectedDay = picked ?? days?.find((d) => d.isToday)?.index ?? 0;

  const swapOptions = useMemo<Workout[]>(() => {
    if (!next) return [];
    if (next.slot === 'freestyle') {
      return workouts.filter((w) => w.category === 'freestyle' && w.id !== next.workoutId);
    }
    const alt = swapAlternativeId(plan, next.week, next.workoutId, equipment);
    const altWorkout = alt !== undefined ? byId.get(alt) : undefined;
    return altWorkout ? [altWorkout] : [];
  }, [next, plan, workouts, byId, equipment]);

  if (!libraryLoaded) return <div className={styles.page} aria-busy="true" />;

  const totals = days ? weekTotals(days, (id) => info(id)?.minutes ?? 0) : undefined;
  let hardest: { date: Date; name: string; level: number } | undefined;
  for (const d of days ?? []) {
    const s = d.workoutId ? info(d.workoutId) : undefined;
    if (s && (!hardest || s.level > hardest.level)) {
      hardest = { date: d.date, name: s.name, level: s.level };
    }
  }
  const nextWeekTotals =
    nextWeekIds.length > 0
      ? {
          rides: nextWeekIds.length,
          minutes: nextWeekIds.reduce((m, id) => m + (info(id)?.minutes ?? 0), 0),
        }
      : undefined;

  return (
    <div className={styles.page}>
      <div className={styles.main}>
        <div className={styles.head}>
          <div>
            <h1>{planText.name}</h1>
            <div className={styles.mut}>
              {t('plan.summary', {
                weeks: plan.weeks.length,
                rhythm: t(rhythmKey(progress.settings.layout)),
                minutes,
              })}
            </div>
          </div>
        </div>

        {next === null ? (
          <EmptyState />
        ) : (
          <Card hero className={styles.next} data-testid="next-session">
            <div className={styles.mut}>{t('plan.next', { week: next.week })}</div>
            {nextWorkout && scaled ? (
              <>
                <div className={styles.titleRow}>
                  <div>
                    <span
                      className={`${styles.badge} ${next.slot === 'progres' ? styles.progres : styles.freestyle}`}
                    >
                      {t(next.slot === 'progres' ? 'tag.progres' : 'tag.freestyle')}
                    </span>
                    <h2>{localizedText(nextWorkout, lang).name}</h2>
                    <p className={styles.mut}>{localizedText(nextWorkout, lang).description}</p>
                  </div>
                  <div className={styles.big}>
                    {minutesOf(scaled)}
                    <small> {t('common.min')}</small>
                  </div>
                </div>
                <div className={styles.chart}>
                  <ProfileChart segments={segments} height="7.5rem" thick />
                </div>
              </>
            ) : (
              <p className={styles.mut}>{t('plan.missing')}</p>
            )}
            <div className={styles.foot}>
              <div className={styles.buttons}>
                {swapOptions.length === 0 && (
                  <span className={styles.mut} data-testid="swap-hint">
                    {t('plan.swapNone')}
                  </span>
                )}
                <Button disabled={swapOptions.length === 0} onClick={() => setSwapping(true)}>
                  {t('plan.swap')}
                </Button>
                <Button
                  variant="primary"
                  size="big"
                  disabled={!nextWorkout}
                  onClick={() =>
                    rideNow(
                      setupUrl(next.workoutId, plan.id, next.week, next.slot, next.cycle),
                      next.workoutId,
                    )
                  }
                >
                  {t('plan.ride')}
                </Button>
              </div>
              {nextWorkout && (
                <Link
                  to={setupUrl(next.workoutId, plan.id, next.week, next.slot, next.cycle)}
                  className={styles.settingsLink}
                  data-testid="plan-ride-settings"
                  onClick={clearRideNow}
                >
                  {t('home.rideSettings')} ›
                </Link>
              )}
            </div>
          </Card>
        )}

        {days && (
          <PlanWeek
            days={days}
            selected={selectedDay}
            onSelect={setPicked}
            info={info}
            onOpen={(d, ride) => {
              const id = d.free ? EASY_RIDE_ID : d.workoutId;
              if (id === undefined) return;
              let url = `/setup/${EASY_RIDE_ID}?extra=${encodeURIComponent(plan.id)}`;
              if (!d.free) {
                if (d.slot === undefined || shownWeekNo === undefined) return;
                url = setupUrl(id, plan.id, shownWeekNo, d.slot, next?.cycle ?? 1);
              }
              if (ride) {
                rideNow(url, id);
                return;
              }
              clearRideNow();
              navigate(url);
            }}
          />
        )}
      </div>

      <div className={styles.aside}>
        {totals && shownWeekNo !== undefined ? (
          <WeekProgress
            week={shownWeekNo}
            weeks={plan.weeks.length}
            totals={totals}
            planDone={counts.done}
            planTotal={counts.total}
            light={plan.weeks[shownWeekNo - 1]?.light ?? false}
            hardest={hardest}
            nextWeek={nextWeekTotals}
          />
        ) : (
          <Card className={styles.planCount}>
            <div data-testid="plan-done" className={styles.count}>
              <b>{counts.done}</b> <span>{t('plan.doneOf', { total: counts.total })}</span>
            </div>
          </Card>
        )}
        <Card className={styles.weeks}>
          <div className={styles.weeksHead}>
            <h3>{t('plan.weeksTitle')}</h3>
            <Link to="/plans" className={styles.mutLink}>
              {t('plan.changePlan')}
            </Link>
          </div>
          <ol data-testid="weeks-list" className={styles.weekList}>
            {plan.weeks.map((_, i) => {
              const week = i + 1;
              const st = weekStatus(plan, progress, week);
              return (
                <li
                  key={week}
                  data-testid={`week-${week}`}
                  aria-current={week === currentWeek ? 'step' : undefined}
                  className={`${styles.week} ${week === currentWeek ? styles.current : ''}`}
                >
                  <span className={styles.weekNo}>{t('plan.weekShort', { n: week })}</span>
                  {SLOTS.map((slot) => {
                    const id =
                      riddenId(week, slot) ??
                      effectiveSession(
                        plan,
                        week,
                        slot,
                        equipment,
                        progress.settings.layout,
                        progress.settings.skipFirstTest,
                        next?.cycle,
                      );
                    const w = id === undefined ? undefined : byId.get(id);
                    return (
                      <span
                        key={slot}
                        data-testid={`week-${week}-${slot}`}
                        data-status={st[slot]}
                        title={w ? localizedText(w, lang).name : undefined}
                        className={`${styles.slot} ${styles[st[slot]] ?? ''}`}
                      >
                        <span aria-hidden="true" className={styles.mark}>
                          {MARK[st[slot]]}
                        </span>
                        {w ? localizedText(w, lang).name : ''}
                        <span className={styles.sr}>
                          {' '}
                          (
                          {t(
                            st[slot] === 'done'
                              ? 'plan.statusDone'
                              : st[slot] === 'skipped'
                                ? 'plan.statusSkipped'
                                : 'plan.statusOpen',
                          )}
                          )
                        </span>
                      </span>
                    );
                  })}
                </li>
              );
            })}
          </ol>
          <LeavePlan name={planText.name} />
        </Card>
      </div>

      {swapping && next && (
        <SwapModal
          title={next.slot === 'freestyle' ? t('plan.swapTitle') : t('plan.swapProgres')}
          options={swapOptions}
          onClose={() => setSwapping(false)}
          onPick={(w) => rideNow(setupUrl(w.id, plan.id, next.week, next.slot, next.cycle), w.id)}
        />
      )}
    </div>
  );
}
