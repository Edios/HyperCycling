import { useState } from 'react';
import { bikeOf } from '../../domain/bike';
import { BIKE_CHOICES, BikeFlow, STEP_TITLES, type BikeStep } from '../bike/BikeFlow';
import { useSettings } from '../data/useSettings';
import { useT } from '../i18n';
import { Icon } from '../ui/Icon';
import motion from '../ui/icon-motion.module.css';
import { Modal } from '../ui/Modal';
import styles from './Home.module.css';

/** The bike on top of Start: what is ridden now, and a tap to change it. */
export function BikeSwitch() {
  const t = useT();
  const { settings, loaded } = useSettings();
  const [step, setStep] = useState<BikeStep>();
  if (!loaded) return null;
  const kind = bikeOf(settings);
  return (
    <>
      <button
        type="button"
        className={`${styles.bikeSwitch} ${motion.host}`}
        data-testid="start-bike"
        data-kind={kind}
        aria-label={t('start.bikeSwitch', { bike: t(BIKE_CHOICES[kind].name) })}
        onClick={() => setStep('bike')}
      >
        <Icon name={BIKE_CHOICES[kind].icon} size="1.5rem" motion />
        {t(`start.short.${kind}`)}
        <Icon name="chevron" size="1.125rem" />
      </button>
      {step && (
        <Modal title={t(STEP_TITLES[step])} onClose={() => setStep(undefined)}>
          <BikeFlow step={step} onStep={setStep} onDone={() => setStep(undefined)} />
        </Modal>
      )}
    </>
  );
}
