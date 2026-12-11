import { useEffect, type CSSProperties } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { rememberTab, touchLastTab } from '../home/launch';
import { useT } from '../i18n';
import { originStore, rememberOrigin } from '../training/ride-origin';
import { AppBar } from './AppBar';
import styles from './AppShell.module.css';
import { Icon } from './Icon';
import { activeTab, isFlowScreen, TABS } from './nav-tabs';

/**
 * The app frame around every screen except the ride and the wizards: the top bar, the six main
 * tabs (a bottom bar on phones, a left sidebar from 761 px) and the screen itself. A step of a
 * flow (the ride setup) has no bottom bar on a phone, only the top bar's back arrow (audit A9).
 */
export function AppShell() {
  const t = useT();
  const { pathname } = useLocation();
  const current = activeTab(pathname);
  const flow = isFlowScreen(pathname);
  useRememberTab(current);
  // The tab a ride starts from: "Done" on its summary comes back here (training/ride-origin.ts).
  useEffect(() => rememberOrigin(originStore(), pathname), [pathname]);
  return (
    <div
      className={`${styles.frame} ${flow ? styles.flow : ''}`}
      data-testid="app-frame"
      data-flow={flow || undefined}
    >
      <AppBar back={flow} />
      <nav className={styles.tabs} aria-label={t('nav.tabs')} data-testid="app-tabs">
        {TABS.map((tab) => {
          const on = tab.id === current;
          return (
            <Link
              key={tab.id}
              to={tab.to}
              className={`${styles.tab} ${on ? styles.on : ''}`}
              style={{ '--tab': tab.color } as CSSProperties}
              aria-current={on ? 'page' : undefined}
              data-testid={tab.testId}
            >
              <Icon name={tab.icon} size={24} />
              <span className={styles.label}>{t(tab.labelKey)}</span>
            </Link>
          );
        })}
      </nav>
      <div className={styles.screen}>
        <Outlet />
      </div>
    </div>
  );
}

/** Keeps the launch rule's "last tab" (see home/launch.ts) up to date. */
function useRememberTab(current: ReturnType<typeof activeTab>): void {
  const path = TABS.find((tab) => tab.id === current)?.to;
  useEffect(() => {
    if (path !== undefined) rememberTab(localStorage, path, Date.now());
  }, [path]);
  useEffect(() => {
    // Leaving the app (switching away, closing) starts the 30-minute window.
    const onLeave = (): void => touchLastTab(localStorage, Date.now());
    const onHidden = (): void => {
      if (document.visibilityState === 'hidden') onLeave();
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', onLeave);
    };
  }, []);
}
