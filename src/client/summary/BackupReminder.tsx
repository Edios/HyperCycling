import { useEffect, useState } from 'react';
import { exportNow, restartReminder, ridesToBackUp } from '../data/keep-data';
import type { DownloadFn } from '../data/import-export';
import { useT } from '../i18n';
import { isIos, isStandalone } from '../pwa/pwa-store';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import styles from './SummaryScreen.module.css';

interface BackupReminderProps {
  /** Settles once this ride is in the history, so it is counted. */
  saved: () => Promise<unknown>;
  /** Test seam. */
  download?: DownloadFn;
}

/**
 * Every few rides, on the browser build: the data is only in this browser, so offer a copy. It sits
 * under the buttons of the summary: it appears a moment later and must not move them.
 */
export function BackupReminder({ saved, download }: BackupReminderProps) {
  const t = useT();
  const [rides, setRides] = useState<number | undefined>();
  const [status, setStatus] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle');

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        await saved();
        const n = await ridesToBackUp();
        if (live) setRides(n);
      } catch (err) {
        console.warn('Checking for a backup failed', err);
      }
    })();
    return () => {
      live = false;
    };
  }, [saved]);

  if (rides === undefined) return null;

  const save = async (): Promise<void> => {
    setStatus('busy');
    try {
      await exportNow(download);
      setStatus('done');
    } catch (err) {
      console.warn('Export failed', err);
      setStatus('failed');
    }
  };

  return (
    <Card className={styles.backup} data-testid="backup-reminder">
      {status === 'done' ? (
        <p className={styles.detail} role="status">
          {t('summary.backup.done')}
        </p>
      ) : (
        <>
          <p className={styles.backupTitle}>{t('summary.backup.title')}</p>
          <p className={styles.detail}>{t('summary.backup.body', { n: rides })}</p>
          {isIos() && !isStandalone() && (
            <p className={styles.detail} data-testid="backup-ios">
              {t('summary.backup.ios')} {t('pwa.installIos')}
            </p>
          )}
          <div className={styles.backupActions}>
            <Button onClick={() => void save()} disabled={status === 'busy'}>
              {t('summary.backup.save')}
            </Button>
            <Button
              variant="text"
              onClick={() => {
                restartReminder();
                setRides(undefined);
              }}
            >
              {t('summary.backup.later')}
            </Button>
          </div>
          {status === 'failed' && (
            <p role="alert" className={styles.error}>
              {t('settings.data.exportFailed')}
            </p>
          )}
        </>
      )}
    </Card>
  );
}
