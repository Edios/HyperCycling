import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DashLine } from '../brand';
import { localizedText } from '../data/localized';
import { builtinPlans } from '../data/builtin';
import { useSettings } from '../data/useSettings';
import { useLang, useT, type MessageKey } from '../i18n';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { LoadBars } from './LoadBars';
import { planGroup, planLoad, typicalMinutes, type PlanGroup } from './model';
import { PlanPicker } from './PlanPicker';
import { useWeeksLabel } from './useWeeksLabel';
import styles from './PlanGallery.module.css';

const LEVEL_ORDER = ['beginner', 'intermediate', 'short', 'any'] as const;
const GROUPS: readonly PlanGroup[] = ['short', 'longer'];

/** Plans screen: the picker, then every plan (short, longer) as a card with its weekly load. */
export function PlanGallery() {
  const t = useT();
  const [lang] = useLang();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const weeksLabel = useWeeksLabel();

  const loads = useMemo(() => new Map(builtinPlans.map((p) => [p.id, planLoad(p)])), []);
  const sorted = [...builtinPlans].sort(
    (a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level),
  );

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <h1>{t('plans.title')}</h1>
        <Link to="/plans/wizard" className={styles.wizardLink}>
          {t('plans.wizardBtn')}
        </Link>
      </div>
      <DashLine className={styles.dash} />
      <PlanPicker />

      <h2 className={styles.all}>{t('plans.all')}</h2>
      <p className={styles.intro}>{t('plans.intro')}</p>
      <div className={styles.groups}>
        {GROUPS.map((group) => (
          <section key={group} aria-label={t(`plans.groups.${group}`)}>
            <h3 className={styles.group}>{t(`plans.groups.${group}`)}</h3>
            <div className={styles.grid}>
              {sorted
                .filter((p) => planGroup(p) === group)
                .map((plan) => {
                  const text = localizedText(plan, lang);
                  const active = plan.id === settings.activePlanId;
                  const weeks = weeksLabel(plan.weeks.length);
                  return (
                    <Card
                      key={plan.id}
                      data-testid="plan-card"
                      data-plan={plan.id}
                      data-active={active}
                      className={`${styles.card} ${active ? styles.active : ''}`}
                    >
                      <div className={styles.level}>
                        <span>{t(`plans.level.${plan.level}` as MessageKey)}</span>
                        {active && <b>{t('plans.active')}</b>}
                      </div>
                      <h4>{text.name}</h4>
                      <div className={styles.meta}>
                        {t('plans.cardMeta', {
                          weeks: plan.loop ? t('plans.looping', { weeks }) : weeks,
                          minutes: typicalMinutes(plan),
                        })}
                      </div>
                      <p className={styles.desc}>{text.description}</p>
                      <div className={styles.bars}>
                        <LoadBars
                          load={loads.get(plan.id) ?? []}
                          light={plan.weeks.map((w) => w.light)}
                          height="5.5rem"
                        />
                      </div>
                      <Button
                        size="big"
                        className={styles.btn}
                        onClick={() => navigate(`/plans/${encodeURIComponent(plan.id)}`)}
                      >
                        {active ? t('plans.customizeBtn') : t('plans.chooseBtn')}
                        <span className={styles.sr}> {text.name}</span>
                      </Button>
                    </Card>
                  );
                })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
