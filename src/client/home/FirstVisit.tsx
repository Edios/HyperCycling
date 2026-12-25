import { useState } from 'react';
import { BikeFlow, STEP_TITLES, type BikeStep } from '../bike/BikeFlow';
import { useT } from '../i18n';
import styles from './Home.module.css';

/** Start on the very first visit: only the bike, then a trainer to connect or an FTP. */
export function FirstVisit({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [step, setStep] = useState<BikeStep>('bike');
  return (
    <div className={styles.first} data-testid="first-visit" data-step={step}>
      <h1>{t(STEP_TITLES[step])}</h1>
      <BikeFlow step={step} onStep={setStep} first onDone={onDone} />
    </div>
  );
}
