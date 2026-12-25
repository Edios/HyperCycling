import { useState } from 'react';
import { updateSettings } from '../data/useSettings';
import { useT } from '../i18n';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import styles from './PlanTab.module.css';

/**
 * Leaves the active plan after a confirmation. Only the choice of the plan is forgotten: the ride
 * history and the plan's progress stay, so it can be picked up again.
 */
export function LeavePlan({ name }: { name: string }) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);

  const leave = async (): Promise<void> => {
    setAsking(false);
    setFailed(false);
    try {
      await updateSettings({ activePlanId: undefined });
    } catch (err) {
      console.warn('Leaving the plan failed', err);
      setFailed(true);
    }
  };

  return (
    <div className={styles.leave}>
      <Button variant="text" onClick={() => setAsking(true)}>
        {t('plan.leave')}
      </Button>
      {failed && <p role="alert">{t('plan.leaveFailed')}</p>}
      {asking && (
        <Modal title={t('plan.leaveTitle')} onClose={() => setAsking(false)}>
          <p>{t('plan.leaveBody', { name })}</p>
          <div className={styles.dialogActions}>
            <Button data-autofocus onClick={() => setAsking(false)}>
              {t('plan.leaveNo')}
            </Button>
            <Button variant="primary" onClick={() => void leave()}>
              {t('plan.leaveYes')}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
