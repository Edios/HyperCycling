import { useEffect, useId, useRef, useState } from 'react';
import { FELT_EFFORTS, type FeltEffort } from '../../domain/session-log';
import { useT } from '../i18n';
import type { LastResult } from '../training/last-result';
import { Card } from '../ui/Card';
import { loadFeltEffort, saveFeltEffort } from './persist';
import styles from './FeltEffort.module.css';

/**
 * "How hard was it?": one optional tap, stored with the ride at once. Another tap on the same
 * answer takes it back. `saveRide` is the summary's own save, which this waits for (and which a
 * tap tries again after a failure).
 */
export function FeltEffortCard({
  result,
  saveRide,
}: {
  result: LastResult;
  saveRide: () => Promise<boolean>;
}) {
  const t = useT();
  const titleId = useId();
  const [value, setValue] = useState<FeltEffort | undefined>();
  const [status, setStatus] = useState<'idle' | 'saved' | 'failed'>('idle');
  /** Counts the taps: only the last one says how its save went, and none is undone by the load. */
  const taps = useRef(0);

  // After a reload, or back on this screen: the answer given before.
  useEffect(() => {
    let live = true;
    void loadFeltEffort(result).then((stored) => {
      if (!live || taps.current > 0 || stored === undefined) return;
      setValue(stored);
      setStatus('saved');
    });
    return () => {
      live = false;
    };
  }, [result]);

  const pick = (level: FeltEffort): void => {
    // After a failure the same answer is another try, not taken back.
    const next = level === value && status !== 'failed' ? undefined : level;
    const tap = ++taps.current;
    setValue(next);
    setStatus('idle');
    void saveFeltEffort(result, next, saveRide).then((ok) => {
      if (tap !== taps.current) return;
      setStatus(!ok ? 'failed' : next === undefined ? 'idle' : 'saved');
    });
  };

  return (
    <Card className={styles.card} data-testid="summary-felt">
      <div className={styles.head}>
        <h2 id={titleId}>{t('summary.felt.title')}</h2>
        <small role="status">
          {status === 'saved'
            ? t('summary.felt.saved')
            : value === undefined && status === 'idle'
              ? t('summary.felt.optional')
              : ''}
        </small>
      </div>
      <div className={styles.row} role="group" aria-labelledby={titleId}>
        {FELT_EFFORTS.map((level) => (
          <button
            key={level}
            type="button"
            className={styles.pick}
            data-level={level}
            aria-pressed={value === level}
            onClick={() => pick(level)}
          >
            <b>{level}</b>
            {t(`summary.felt.level${level}`)}
          </button>
        ))}
      </div>
      {status === 'failed' && (
        <p role="alert" className={styles.error}>
          {t('summary.felt.failed')}
        </p>
      )}
    </Card>
  );
}
