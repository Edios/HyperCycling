import { Link, useLocation } from 'react-router-dom';
import { useT } from '../i18n';
import styles from './TestMode.module.css';
import { isTestMode } from './test-mode';
import { setTestSpeed, useTestSpeed } from './time-scale';

/**
 * Always on screen in test mode (the ride included): a small mark that this is the demo profile,
 * a link to the scenarios and the ride time switch (×10 / ×1), which also works mid-ride.
 */
export function TestModeBadge() {
  const on = isTestMode();
  return on ? <Badge /> : null;
}

function Badge() {
  const t = useT();
  const speed = useTestSpeed((s) => s.speed);
  const { pathname } = useLocation();
  return (
    <div className={styles.badge} data-testid="test-mode-badge">
      {pathname === '/test' ? (
        <span className={styles.badgeLabel}>{t('testMode.badge')}</span>
      ) : (
        <Link to="/test" className={styles.badgeLabel} aria-label={t('testMode.badgeLabel')}>
          {t('testMode.badge')}
        </Link>
      )}
      <button
        type="button"
        className={styles.badgeSpeed}
        data-testid="test-mode-speed"
        aria-label={t('testMode.speedButton', { speed })}
        onClick={() => setTestSpeed(speed === 10 ? 1 : 10)}
      >
        ×{speed}
      </button>
    </div>
  );
}
