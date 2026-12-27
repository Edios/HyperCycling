import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DEFAULT_PLAN_SETTINGS, type PlanSettings } from '../../domain/plan';
import {
  PICK_GOALS,
  PICK_TIMES,
  pickPlan,
  type PickGoal,
  type PickTime,
} from '../../domain/plan-picker';
import { builtinPlans } from '../data/builtin';
import { localizedText } from '../data/localized';
import { getRepositories } from '../data/repositories';
import { useSettings } from '../data/useSettings';
import { useLang, useT } from '../i18n';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Segmented } from '../ui/Segmented';
import { LoadBars } from './LoadBars';
import { planLoad, rhythmKey, rideMinutes } from './model';
import { useWeeksLabel } from './useWeeksLabel';
import styles from './PlanPicker.module.css';

/** Two questions and one recommended plan. Only opens the plan; nothing is stored here. */
export function PlanPicker() {
  const t = useT();
  const [lang] = useLang();
  const navigate = useNavigate();
  const weeksLabel = useWeeksLabel();
  const { settings } = useSettings();
  const [time, setTime] = useState<PickTime>('short');
  const [goal, setGoal] = useState<PickGoal>('fitness');
  const [saved, setSaved] = useState<ReadonlyMap<string, PlanSettings>>(new Map());

  // A plan ridden before keeps the settings it was ridden with, so the card shows those.
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const repos = await getRepositories();
        const all = await Promise.all(builtinPlans.map((p) => repos.planProgress.get(p.id)));
        if (live) setSaved(new Map(all.flatMap((p) => (p ? [[p.planId, p.settings]] : []))));
      } catch (err) {
        console.warn('Loading plan progress failed', err);
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const { planId, minutes } = pickPlan(time, goal);
  const plan = builtinPlans.find((p) => p.id === planId);
  const load = useMemo(() => (plan ? planLoad(plan) : []), [plan]);
  if (!plan) return null;

  const active = plan.id === settings.activePlanId;
  const kept = saved.get(plan.id) ?? (active ? DEFAULT_PLAN_SETTINGS : undefined);
  const shown = kept ?? { ...DEFAULT_PLAN_SETTINGS, sessionMinutes: minutes };
  const range = rideMinutes(plan, shown, settings.equipment);
  const text = localizedText(plan, lang);
  const weeks = weeksLabel(plan.weeks.length);

  return (
    <div className={styles.picker}>
      <div className={styles.questions}>
        <div>
          <h2 className={styles.q}>{t('plans.picker.time')}</h2>
          <Segmented
            label={t('plans.picker.time')}
            value={time}
            options={PICK_TIMES.map((v) => ({ value: v, label: t(`plans.picker.times.${v}`) }))}
            onChange={setTime}
          />
        </div>
        <div className={styles.goals}>
          <h2 className={styles.q}>{t('plans.picker.goal')}</h2>
          <Segmented
            label={t('plans.picker.goal')}
            value={goal}
            options={PICK_GOALS.map((v) => ({ value: v, label: t(`plans.picker.goals.${v}`) }))}
            onChange={setGoal}
          />
        </div>
      </div>

      <Card hero className={styles.pick} data-testid="plan-pick" data-plan={plan.id}>
        <div className={styles.text} aria-live="polite">
          <div className={styles.kicker}>
            <span>{t('plans.picker.recommended')}</span>
            {active && <b>{t('plans.active')}</b>}
          </div>
          <h2>{text.name}</h2>
          <div className={styles.meta}>
            {t('plans.picker.meta', {
              weeks: plan.loop ? t('plans.looping', { weeks }) : weeks,
              rhythm: t(rhythmKey(shown.layout)),
              minutes: range.min === range.max ? range.min : `${range.min}–${range.max}`,
            })}
          </div>
          <p>{text.description}</p>
          {kept ? (
            <p>{t('plans.picker.kept')}</p>
          ) : (
            (time === 'long' || goal === 'longer') && <p>{t('plans.picker.longest')}</p>
          )}
        </div>
        <div className={styles.bars}>
          <LoadBars load={load} light={plan.weeks.map((w) => w.light)} height="5.5rem" />
        </div>
        <Button
          variant="primary"
          size="big"
          className={styles.btn}
          onClick={() => navigate(`/plans/${encodeURIComponent(plan.id)}`, { state: { minutes } })}
        >
          {active ? t('plans.customizeBtn') : t('plans.picker.choose')}
        </Button>
      </Card>
    </div>
  );
}
