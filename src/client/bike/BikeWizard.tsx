import { givenFtp } from '../../domain/player';
import { useState } from 'react';
import { BIKE_KINDS, bikeOf, bikePreset, bikeSettings, type BikeKind } from '../../domain/bike';
import { isValidFtp } from '../../domain/ftp-test';
import { updateSettings, useSettings } from '../data/useSettings';
import { useT, type MessageKey } from '../i18n';
import { useMePlayer } from '../settings/useMePlayer';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { Segmented } from '../ui/Segmented';
import styles from './Bike.module.css';

const KIND_KEYS: Record<BikeKind, { label: MessageKey; hint: MessageKey; ride: MessageKey }> = {
  knob: { label: 'bike.kindKnob', hint: 'bike.kindKnobHint', ride: 'bike.rideKnob' },
  knobPower: {
    label: 'bike.kindKnobPower',
    hint: 'bike.kindKnobPowerHint',
    ride: 'bike.rideKnobPower',
  },
  smart: { label: 'bike.kindSmart', hint: 'bike.kindSmartHint', ride: 'bike.rideSmart' },
};

type StepId = 'kind' | 'details';

/**
 * "Your bike": first the bike, then only what fits it. A knob bike is asked whether its display
 * shows cadence; a bike that measures power is asked for FTP; a smart trainer reports cadence
 * itself. Both screens are skippable, and saving writes the whole bike at once (bikeSettings).
 */
export function BikeWizard({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { settings } = useSettings();
  const { me, saveFtp } = useMePlayer();
  const [kind, setKind] = useState<BikeKind>(bikeOf(settings));
  const [cadence, setCadence] = useState(settings.equipment.showsCadence);
  const [ftp, setFtp] = useState<string | undefined>();
  const [step, setStep] = useState<StepId>('kind');
  const [error, setError] = useState<'ftp' | 'save' | undefined>();
  const [busy, setBusy] = useState(false);

  // A manual knob has no watts, so it is never asked for FTP (effort is a relative 1-10 scale).
  const asksFtp = bikePreset(kind).showsWatts;
  const asksCadence = kind !== 'smart';
  const ftpText = ftp ?? String(givenFtp(me) ?? '');

  const skip = (): void => {
    void updateSettings({ bikeSetupDone: true }).catch(() => undefined);
    onClose();
  };

  const finish = async (ftpValue: string | undefined): Promise<void> => {
    setBusy(true);
    try {
      await updateSettings({
        ...bikeSettings(kind, settings.equipment, cadence),
        bikeSetupDone: true,
      });
      if (asksFtp && me && ftpValue !== undefined && ftpValue.trim() !== '')
        await saveFtp(Number(ftpValue));
      onClose();
    } catch {
      setError('save');
    } finally {
      setBusy(false);
    }
  };

  const next = (): void => {
    setError(undefined);
    if (step === 'kind') {
      setStep('details');
      return;
    }
    if (asksFtp && me && ftp !== undefined && ftp.trim() !== '' && !isValidFtp(Number(ftp))) {
      setError('ftp');
      return;
    }
    void finish(asksFtp ? ftp : undefined);
  };

  return (
    <Modal title={t('bike.title')} onClose={onClose}>
      <div className={styles.body} data-testid="bike-wizard" data-kind={kind}>
        <p className={styles.progress}>
          {t('bike.stepOf', { n: step === 'kind' ? 1 : 2, total: 2 })}
        </p>

        {step === 'kind' && (
          <section className={styles.body}>
            <h3>{t('bike.kindTitle')}</h3>
            <div className={styles.kinds}>
              {BIKE_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  className={styles.kind}
                  aria-pressed={kind === k}
                  data-testid={`bike-kind-${k}`}
                  onClick={() => setKind(k)}
                >
                  <b>{t(KIND_KEYS[k].label)}</b>
                  <small>{t(KIND_KEYS[k].hint)}</small>
                </button>
              ))}
            </div>
            <p className={styles.note}>{t('bike.kindHint')}</p>
          </section>
        )}

        {step === 'details' && (
          <section className={styles.body} data-testid="bike-details">
            <h3>{t(KIND_KEYS[kind].label)}</h3>
            <p className={styles.note} data-testid="bike-ride-note">
              {t(KIND_KEYS[kind].ride)}
            </p>
            {asksCadence && (
              <div className={styles.body} data-testid="bike-cadence">
                <b>{t('bike.cadenceTitle')}</b>
                <Segmented<'yes' | 'no'>
                  label={t('bike.cadenceTitle')}
                  value={cadence ? 'yes' : 'no'}
                  options={[
                    { value: 'yes', label: t('bike.cadenceYes') },
                    { value: 'no', label: t('bike.cadenceNo') },
                  ]}
                  onChange={(v) => setCadence(v === 'yes')}
                />
              </div>
            )}
            {asksFtp && (
              <div className={styles.body}>
                <b>{t('bike.ftpTitle')}</b>
                <p className={styles.note}>{t('bike.ftpHint')}</p>
                {me ? (
                  <Field
                    label={t('settings.equipment.ftpValue')}
                    {...(error === 'ftp' ? { error: t('bike.ftpInvalid') } : {})}
                  >
                    {(id) => (
                      <input
                        id={id}
                        inputMode="numeric"
                        value={ftpText}
                        aria-invalid={error === 'ftp'}
                        data-testid="bike-ftp"
                        onChange={(e) => setFtp(e.target.value)}
                      />
                    )}
                  </Field>
                ) : (
                  <p className={styles.note}>{t('bike.ftpNoMe')}</p>
                )}
                <p className={styles.note}>{t('bike.ftpUnknownNote')}</p>
              </div>
            )}
          </section>
        )}

        {error === 'save' && (
          <p role="alert" className={styles.error}>
            {t('bike.saveFailed')}
          </p>
        )}

        <div className={styles.actions}>
          <div>
            {step === 'details' && (
              <Button data-testid="bike-back" onClick={() => setStep('kind')}>
                {t('bike.back')}
              </Button>
            )}
          </div>
          <div>
            {step === 'details' && asksFtp ? (
              <Button
                data-testid="bike-ftp-unknown"
                disabled={busy}
                onClick={() => {
                  setFtp(undefined);
                  setError(undefined);
                  void finish(undefined);
                }}
              >
                {t('bike.ftpUnknown')}
              </Button>
            ) : step === 'kind' ? (
              <Button data-testid="bike-skip" onClick={skip}>
                {t('bike.skip')}
              </Button>
            ) : null}
            <Button variant="primary" data-testid="bike-next" disabled={busy} onClick={next}>
              {step === 'kind' ? t('bike.next') : t('bike.done')}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
