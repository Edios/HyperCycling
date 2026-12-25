import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useT } from '../i18n';
import styles from './pwa.module.css';
import { applyUpdate, usePwaStore } from './pwa-store';

/** How long "Updated" stays after the app updated itself. */
const UPDATED_MS = 4000;

/**
 * A quiet line when a new version is ready: "Refresh" lets it take over (the page reloads), the
 * cross hides it until the next visit. Never during a ride, never a popup. After the app updated
 * itself (auto-update.ts) the same line briefly says so.
 */
export function UpdateNotice() {
  const t = useT();
  const waiting = usePwaStore((s) => s.waiting);
  const { pathname } = useLocation();
  const [dismissed, setDismissed] = useState(false);
  const updated = usePwaStore((s) => s.updated);
  useEffect(() => {
    if (!updated) return undefined;
    const timer = setTimeout(() => usePwaStore.setState({ updated: false }), UPDATED_MS);
    return () => clearTimeout(timer);
  }, [updated]);
  if (pathname === '/train') return null;
  if (updated && !waiting) {
    return (
      <div className={`${styles.update} ${styles.updated}`} role="status" data-testid="updated">
        {t('pwa.updated')}
      </div>
    );
  }
  if (!waiting || dismissed) return null;
  return (
    <div className={styles.update} role="status" data-testid="update-notice">
      <span>{t('pwa.updateReady')}</span>
      <button type="button" className={styles.updateAction} onClick={() => applyUpdate()}>
        {t('pwa.updateApply')}
      </button>
      <button
        type="button"
        className={styles.updateClose}
        aria-label={t('pwa.updateLater')}
        onClick={() => setDismissed(true)}
      >
        ×
      </button>
    </div>
  );
}
