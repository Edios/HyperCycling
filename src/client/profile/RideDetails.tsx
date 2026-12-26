import { useEffect, useState } from 'react';
import type { Player } from '../../domain/player';
import type { RideRecord } from '../../domain/ride';
import type { SessionLog } from '../../domain/session-log';
import { getRepositories } from '../data/repositories';
import { useLang, useT } from '../i18n';
import { RideCard } from '../summary/RideCard';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { coveringRide, deleteRide, planLinks } from './delete-ride';
import { formatDuration } from './model';
import styles from './ProfileScreen.module.css';

interface RideDetailsProps {
  ride: SessionLog;
  name: string;
  players: readonly Player[];
  onClose: () => void;
  onDeleted: (id: string) => void;
}

/** What is stored next to the ride: its recording (if any) and whether the plan counts it. */
interface Extra {
  record?: RideRecord | undefined;
  recordFailed: boolean;
  inPlan: boolean;
  /** Deleting it opens a plan session again: no other ride covers that session. */
  opensPlan: boolean;
}

function useExtra(ride: SessionLog): Extra | undefined {
  const [extra, setExtra] = useState<Extra | undefined>();
  useEffect(() => {
    let live = true;
    void (async () => {
      const next: Extra = { recordFailed: false, inPlan: false, opensPlan: false };
      try {
        const repos = await getRepositories();
        try {
          next.record = await repos.rides.get(ride.id);
        } catch (err) {
          console.warn('Loading the ride recording failed', err);
          next.recordFailed = true;
        }
        const [all, logs] = await Promise.all([
          repos.planProgress.list(),
          repos.sessionLogs.list(),
        ]);
        const links = planLinks(all, ride, logs);
        next.inPlan = links.length > 0;
        next.opensPlan = links.some((link) => !coveringRide(all, link, ride, logs));
      } catch (err) {
        console.warn('Loading the ride details failed', err);
      }
      if (live) setExtra(next);
    })();
    return () => {
      live = false;
    };
  }, [ride]);
  return extra;
}

/** One ride of the history: what was stored, and "Delete ride" behind a confirmation. */
export function RideDetails({ ride, name, players, onClose, onDeleted }: RideDetailsProps) {
  const t = useT();
  const [lang] = useLang();
  const extra = useExtra(ride);
  const [step, setStep] = useState<'details' | 'ask' | 'busy'>('details');
  const [failed, setFailed] = useState(false);

  const when = new Intl.DateTimeFormat(lang, { dateStyle: 'full', timeStyle: 'short' }).format(
    new Date(ride.startedAt),
  );
  const riders = ride.playerIds.flatMap((id) => players.find((p) => p.id === id)?.name ?? []);

  const remove = async (): Promise<void> => {
    setStep('busy');
    try {
      await deleteRide(await getRepositories(), ride);
      onDeleted(ride.id);
    } catch (err) {
      console.warn('Deleting the ride failed', err);
      setFailed(true);
      setStep('details');
    }
  };

  if (step !== 'details') {
    const busy = step === 'busy';
    const back = (): void => {
      if (!busy) setStep('details');
    };
    return (
      <Modal key="ask" title={t('profile.ride.askTitle')} onClose={back}>
        <p>{t('profile.ride.askBody', { name, date: when })}</p>
        {(extra?.record || extra?.recordFailed) && (
          <p>
            {t('profile.ride.askRecording')} {extra.record && t('profile.ride.askDownload')}
          </p>
        )}
        {extra?.opensPlan && <p>{t('profile.ride.askPlan')}</p>}
        <p>{t('profile.ride.askFinal')}</p>
        <div className={styles.dialogActions}>
          <Button data-autofocus disabled={busy} onClick={back}>
            {t('profile.ride.keep')}
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => void remove()}>
            {t('profile.ride.confirm')}
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal key="details" title={name} onClose={onClose}>
      <dl className={styles.facts} data-testid="ride-details">
        <dt>{t('profile.ride.when')}</dt>
        <dd>{when}</dd>
        <dt>{t('summary.ridden')}</dt>
        <dd>
          {formatDuration(ride.riddenSec)} ·{' '}
          {ride.completed ? t('summary.completed') : t('summary.ended')}
        </dd>
        {riders.length > 0 && (
          <>
            <dt>{t('profile.ride.riders')}</dt>
            <dd>{riders.join(', ')}</dd>
          </>
        )}
        {ride.feltEffort !== undefined && (
          <>
            <dt>{t('profile.ride.felt')}</dt>
            <dd>{t(`summary.felt.level${ride.feltEffort}`)}</dd>
          </>
        )}
        {extra?.inPlan && (
          <>
            <dt>{t('profile.ride.plan')}</dt>
            <dd>{t('profile.ride.inPlan')}</dd>
          </>
        )}
      </dl>
      {extra?.record && <RideCard ride={extra.record} />}
      {extra && !extra.record && (
        <p className={styles.note}>
          {t(extra.recordFailed ? 'profile.ride.recordFailed' : 'profile.ride.noRecord')}
        </p>
      )}
      {failed && (
        <p role="alert" className={styles.error}>
          {t('profile.ride.failed')}
        </p>
      )}
      <div className={styles.dialogActions}>
        {/* Waits for the details: the question says what else goes with the ride. */}
        <Button
          variant="text"
          disabled={!extra}
          onClick={() => {
            setFailed(false);
            setStep('ask');
          }}
        >
          {t('profile.ride.delete')}
        </Button>
        <Button data-autofocus onClick={onClose}>
          {t('common.close')}
        </Button>
      </div>
    </Modal>
  );
}
