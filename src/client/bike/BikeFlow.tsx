import { givenFtp } from '../../domain/player';
import { useState } from 'react';
import { BIKE_KINDS, bikeOf, type BikeKind } from '../../domain/bike';
import { isValidFtp } from '../../domain/ftp-test';
import { updateSettings, useSettings } from '../data/useSettings';
import { DevicesPanel } from '../devices/DevicesPanel';
import { useDeviceStore, useDevicesState } from '../devices/useDevices';
import { useT, type MessageKey } from '../i18n';
import { saveMe } from '../plans/activate-plan';
import { useMePlayer } from '../settings/useMePlayer';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Icon, type IconName } from '../ui/Icon';
import motion from '../ui/icon-motion.module.css';
import { switchBike } from './switch-bike';
import styles from './BikeFlow.module.css';

export const BIKE_CHOICES: Record<BikeKind, { icon: IconName; name: MessageKey }> = {
  knob: { icon: 'bike', name: 'bike.kindKnob' },
  knobPower: { icon: 'bikePower', name: 'bike.kindKnobPower' },
  smart: { icon: 'trainer', name: 'bike.kindSmart' },
};

/** What a rider who does not know their FTP starts with. */
const LEVELS = [
  { id: 'new', ftp: 100 },
  { id: 'some', ftp: 150 },
  { id: 'regular', ftp: 200 },
] as const;

export type BikeStep = 'bike' | 'connect' | 'ftp';

export const STEP_TITLES: Record<BikeStep, MessageKey> = {
  bike: 'start.bikeQuestion',
  connect: 'start.connectTitle',
  ftp: 'start.ftpTitle',
};

/**
 * Picks the bike and then only what it needs: a trainer to connect, and an FTP for a bike that
 * measures power when nobody is marked as "me" yet. On the first visit everything is stored at
 * the end (leaving half way asks again); a change later stores the bike at once.
 */
export function BikeFlow({
  step,
  onStep,
  first = false,
  onDone,
}: {
  step: BikeStep;
  onStep: (step: BikeStep) => void;
  first?: boolean;
  onDone: () => void;
}) {
  const t = useT();
  const { settings } = useSettings();
  const { me, loaded } = useMePlayer();
  const devices = useDevicesState(useDeviceStore());
  const [picked, setPicked] = useState<BikeKind>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const storeBike = async (kind: BikeKind): Promise<void> => {
    await switchBike(settings, kind);
    await updateSettings({ bikeSetupDone: true });
  };

  const run = async (job: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setFailed(false);
    try {
      await job();
    } catch (err) {
      console.warn('Saving the bike failed', err);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const finish = (kind: BikeKind, ftp?: number): Promise<void> =>
    run(async () => {
      if (ftp !== undefined) await saveMe({ ftp }, t('plans.me'));
      if (first) await storeBike(kind);
      onDone();
    });

  const pick = (kind: BikeKind): void => {
    setPicked(kind);
    void run(async () => {
      if (!first) await storeBike(kind);
      if (kind === 'smart') onStep('connect');
      else if (kind === 'knobPower' && givenFtp(me) === undefined) onStep('ftp');
      else {
        if (first) await storeBike(kind);
        onDone();
      }
    });
  };

  return (
    <div className={styles.flow}>
      {step === 'bike' && (
        <>
          <div className={styles.bikes}>
            {BIKE_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                className={`${styles.bike} ${motion.host}`}
                data-testid={`first-bike-${kind}`}
                {...(first ? {} : { 'aria-pressed': bikeOf(settings) === kind })}
                disabled={busy || !loaded}
                onClick={() => pick(kind)}
              >
                <Icon name={BIKE_CHOICES[kind].icon} size="2.75rem" motion />
                <b>{t(BIKE_CHOICES[kind].name)}</b>
                <small>{t(`start.desc.${kind}`)}</small>
              </button>
            ))}
          </div>
          <p className={styles.note}>{t('start.bikeLater')}</p>
        </>
      )}
      {step === 'connect' && (
        <>
          <p className={styles.note}>{t('start.connectLead')}</p>
          <DevicesPanel variant="compact" showTrainer showWatts />
          {!devices.supported && devices.unsupportedReason !== 'ios' && (
            <p className={styles.note}>{t('start.noBluetooth')}</p>
          )}
          <Button
            variant="primary"
            data-testid="first-connect-next"
            disabled={busy || !loaded}
            onClick={() => (me ? void finish(picked ?? 'smart') : onStep('ftp'))}
          >
            {t(devices.trainer.status === 'connected' ? 'start.connectNext' : 'start.connectLater')}
          </Button>
        </>
      )}
      {step === 'ftp' && (
        <FtpStep busy={busy} onFtp={(ftp) => void finish(picked ?? 'knobPower', ftp)} />
      )}
      {failed && (
        <p role="alert" className={styles.error}>
          {t('bike.saveFailed')}
        </p>
      )}
    </div>
  );
}

function FtpStep({ busy, onFtp }: { busy: boolean; onFtp: (ftp: number) => void }) {
  const t = useT();
  const [text, setText] = useState('');
  const [unknown, setUnknown] = useState(false);
  const [invalid, setInvalid] = useState(false);

  if (unknown) {
    return (
      <>
        <h3 className={styles.sub}>{t('start.levelTitle')}</h3>
        <div className={styles.levels}>
          {LEVELS.map((l) => (
            <button
              key={l.id}
              type="button"
              className={styles.level}
              data-testid={`first-ftp-${l.ftp}`}
              disabled={busy}
              onClick={() => onFtp(l.ftp)}
            >
              <b>{t(`start.level.${l.id}`)}</b>
              <small>{t('start.levelWatts', { w: l.ftp })}</small>
            </button>
          ))}
        </div>
        <p className={styles.note}>{t('start.levelLater')}</p>
        <Button variant="text" onClick={() => setUnknown(false)}>
          {t('start.ftpType')}
        </Button>
      </>
    );
  }

  const submit = (): void => {
    if (text.trim() === '') setUnknown(true);
    else if (isValidFtp(Number(text))) onFtp(Number(text));
    else setInvalid(true);
  };
  return (
    <form
      className={styles.flow}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <p className={styles.note}>{t('start.ftpLead')}</p>
      <Field label={t('start.ftpField')} {...(invalid ? { error: t('bike.ftpInvalid') } : {})}>
        {(id) => (
          <input
            id={id}
            inputMode="numeric"
            maxLength={3}
            value={text}
            aria-invalid={invalid}
            data-testid="first-ftp"
            onChange={(e) => {
              setText(e.target.value);
              setInvalid(false);
            }}
          />
        )}
      </Field>
      <Button variant="primary" type="submit" data-testid="first-ftp-next" disabled={busy}>
        {t('start.ftpNext')}
      </Button>
      <Button data-testid="first-ftp-unknown" onClick={() => setUnknown(true)}>
        {t('start.ftpUnknown')}
      </Button>
    </form>
  );
}
