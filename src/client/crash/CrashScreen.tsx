import { useEffect, useState } from 'react';
import { useRouteError } from 'react-router-dom';
import { useT } from '../i18n';
import { saveSessionLog } from '../summary/persist';
import { useLastResult } from '../training/last-result';
import { keepActiveSession, useSessionStore } from '../training/session-store';
import { Button } from '../ui/Button';
import styles from './CrashScreen.module.css';

/** Storage that hangs must not keep the rider on this screen. */
const KEEP_WAIT_MS = 2000;

const browserPage = {
  reload: () => window.location.reload(),
  toStart: () => window.location.replace('#/'),
};

function describe(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return typeof error === 'string' ? error : 'Unknown error';
}

/**
 * Shown instead of the router's developer page when a screen throws or its code does not load. The
 * ride in progress is paused and stored first, so after the reload ResumePrompt offers it again;
 * a finished ride the summary did not get to save is saved here.
 */
export function CrashScreen({ page = browserPage }: { page?: typeof browserPage }) {
  const t = useT();
  const error = useRouteError();
  const [ride] = useState(() => {
    const { runtime, state } = useSessionStore.getState();
    return runtime !== undefined && (state.status === 'running' || state.status === 'paused');
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // The brand intro lies over the page and may have lost the component that removes it.
    document.getElementById('boot-intro')?.remove();
    document.documentElement.removeAttribute('data-intro');
    void keepActiveSession();
    const { result } = useLastResult.getState();
    if (result && !result.restored) void saveSessionLog(result);
  }, []);

  const reload = async (toStart: boolean): Promise<void> => {
    setBusy(true);
    await Promise.race([
      keepActiveSession(),
      new Promise<void>((resolve) => setTimeout(resolve, KEEP_WAIT_MS)),
    ]);
    if (toStart) page.toStart();
    page.reload();
  };

  return (
    <main className={styles.page} data-testid="crash-screen">
      <div className={styles.panel} role="alert">
        <h1>{t('crash.title')}</h1>
        <p>{t(ride ? 'crash.bodyRide' : 'crash.body')}</p>
      </div>
      <div className={styles.actions}>
        <Button variant="primary" size="big" disabled={busy} onClick={() => void reload(false)}>
          {t(ride ? 'crash.reloadRide' : 'crash.reload')}
        </Button>
        {!ride && (
          <Button size="big" disabled={busy} onClick={() => void reload(true)}>
            {t('crash.start')}
          </Button>
        )}
      </div>
      <details className={styles.details}>
        <summary>{t('crash.details')}</summary>
        <pre>{describe(error)}</pre>
      </details>
    </main>
  );
}
