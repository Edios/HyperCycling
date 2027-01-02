import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useT } from '../i18n';
import { clearRideNow } from '../training/ride-again';
import { Button } from '../ui/Button';
import styles from './RideHold.module.css';

/** A load shorter than this shows nothing but the cover: words would only flash. */
const SLOW_MS = 1000;

/**
 * What stands between "Ride" and the countdown: a plain dark cover instead of the before-ride
 * screen. With songs still loading it says so; any other wait says it is loading once it gets long.
 * Both offer the way back.
 */
export function RideHold({ waiting }: { waiting?: string | undefined }) {
  const t = useT();
  const navigate = useNavigate();
  const { state } = useLocation();
  const cancelTo = (state as { cancelTo?: string } | null)?.cancelTo;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(id);
  }, []);
  const text = waiting ?? (slow ? t('common.loading') : undefined);
  const cancel = useCallback((): void => {
    // The press is taken back: opening this setup later must not start the ride by itself.
    clearRideNow();
    void (cancelTo === undefined ? navigate(-1) : navigate(cancelTo));
  }, [navigate, cancelTo]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') cancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cancel]);
  return (
    <div className={styles.hold} data-testid="ride-hold" aria-busy="true">
      {/* Always in the page, so screen readers announce the text when it comes. */}
      <p role="status">{text}</p>
      {text && (
        <Button onClick={cancel} data-testid="ride-hold-cancel">
          {t('training.countdown.cancel')}
        </Button>
      )}
    </div>
  );
}
