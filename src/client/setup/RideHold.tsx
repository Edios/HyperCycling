import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useT } from '../i18n';
import { Button } from '../ui/Button';
import styles from './RideHold.module.css';

/**
 * What stands between "Ride" and the countdown: a plain dark cover instead of the before-ride
 * screen. With songs still loading it says so and offers the way back.
 */
export function RideHold({ waiting }: { waiting?: string | undefined }) {
  const t = useT();
  const navigate = useNavigate();
  const { state } = useLocation();
  const cancelTo = (state as { cancelTo?: string } | null)?.cancelTo;
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      void (cancelTo === undefined ? navigate(-1) : navigate(cancelTo));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, cancelTo]);
  return (
    <div className={styles.hold} data-testid="ride-hold" aria-busy="true">
      {/* Always in the page, so screen readers announce the text when it comes. */}
      <p role="status">{waiting}</p>
      {waiting && (
        <Button
          onClick={() => void (cancelTo === undefined ? navigate(-1) : navigate(cancelTo))}
          data-testid="ride-hold-cancel"
        >
          {t('training.countdown.cancel')}
        </Button>
      )}
    </div>
  );
}
