import type { CSSProperties } from 'react';
import { useT } from '../../i18n';
import styles from './Countdown.module.css';

export interface CountdownProps {
  /** Seconds left; null when no countdown runs. */
  n: number | null;
  color: string;
  reducedMotion?: boolean;
  /** What is about to start. */
  title: string;
  detail: string;
  onNow(): void;
  onCancel(): void;
}

export function Countdown({
  n,
  color,
  reducedMotion = false,
  title,
  detail,
  onNow,
  onCancel,
}: CountdownProps) {
  const t = useT();
  if (n === null) return null;
  const style: CSSProperties & Record<'--c', string> = { '--c': color };
  return (
    <div className={styles.scrim} data-testid="countdown-card">
      <p className={styles.title}>{title}</p>
      <div
        key={n}
        data-testid="countdown"
        aria-hidden="true"
        className={`${styles.root} ${reducedMotion ? '' : styles.tick}`}
        style={style}
      >
        {n}
      </div>
      <span role="status" aria-live="polite" className={styles.srOnly}>
        {n}
      </span>
      <p className={styles.detail}>{detail}</p>
      <button type="button" className={styles.now} onClick={onNow}>
        {t('training.countdown.now')}
      </button>
      <button type="button" className={styles.cancel} onClick={onCancel}>
        {t('training.countdown.cancel')}
      </button>
    </div>
  );
}
