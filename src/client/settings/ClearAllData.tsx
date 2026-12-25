import { useState } from 'react';
import { clearAllData } from '../data/clear-all';
import { getRepositories } from '../data/repositories';
import { useT } from '../i18n';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import styles from './Settings.module.css';

interface ClearAllDataProps {
  /** The same export as the block above, offered before anything is deleted. */
  onExport: () => Promise<void>;
  exportFailed: boolean;
  /** The local server keeps its own copy of the database. */
  serverBackup: boolean;
  onCleared: () => void;
}

/** "Clear all data": what is lost and an export offer first, then a second, final confirmation. */
export function ClearAllData({
  onExport,
  exportFailed,
  serverBackup,
  onCleared,
}: ClearAllDataProps) {
  const t = useT();
  const [step, setStep] = useState<'closed' | 'lost' | 'final' | 'busy'>('closed');
  const [failed, setFailed] = useState(false);
  const close = (): void => setStep('closed');

  const wipe = async (): Promise<void> => {
    setStep('busy');
    try {
      await clearAllData(await getRepositories());
      onCleared();
    } catch (err) {
      console.warn('Clearing the data failed', err);
      setFailed(true);
      setStep('closed');
    }
  };

  return (
    <div className={styles.dataBlock}>
      <h3 className={styles.subTitle}>{t('settings.data.wipeTitle')}</h3>
      <p className={styles.note}>{t('settings.data.wipeBody')}</p>
      <div>
        <Button
          disabled={step === 'busy'}
          onClick={() => {
            setFailed(false);
            setStep('lost');
          }}
        >
          {t('settings.data.wipeButton')}
        </Button>
      </div>
      {failed && (
        <p role="alert" className={styles.error}>
          {t('settings.data.wipeFailed')}
        </p>
      )}

      {step === 'lost' && (
        <Modal title={t('settings.data.wipeAskTitle')} onClose={close}>
          <p>{t('settings.data.wipeLostLead')}</p>
          <ul>
            <li>{t('settings.data.wipeLostRides')}</li>
            <li>{t('settings.data.wipeLostPlans')}</li>
            <li>{t('settings.data.wipeLostMine')}</li>
            <li>{t('settings.data.wipeLostProfile')}</li>
          </ul>
          <p>{t('settings.data.wipeExportHint')}</p>
          {serverBackup && <p>{t('settings.data.wipeServerBackup')}</p>}
          <div>
            <Button onClick={() => void onExport()}>{t('settings.data.wipeExport')}</Button>
          </div>
          {exportFailed && (
            <p role="alert" className={styles.error}>
              {t('settings.data.exportFailed')}
            </p>
          )}
          <div className={styles.dialogActions}>
            <Button data-autofocus onClick={close}>
              {t('settings.data.cancel')}
            </Button>
            <Button onClick={() => setStep('final')}>{t('settings.data.wipeContinue')}</Button>
          </div>
        </Modal>
      )}

      {step === 'final' && (
        <Modal title={t('settings.data.wipeFinalTitle')} onClose={close}>
          <p>{t('settings.data.wipeFinalBody')}</p>
          <div className={styles.dialogActions}>
            <Button data-autofocus onClick={close}>
              {t('settings.data.cancel')}
            </Button>
            <Button variant="primary" onClick={() => void wipe()}>
              {t('settings.data.wipeYes')}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
