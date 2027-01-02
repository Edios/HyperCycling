import { useEffect, type CSSProperties } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { NewDot } from '../guide/NewDot';
import { rememberTab, touchLastTab } from '../home/launch';
import { useT } from '../i18n';
import { originStore, rememberOrigin } from '../training/ride-origin';
import { useMediaQuery } from '../training/useMediaQuery';
import { AppBar } from './AppBar';
import styles from './AppShell.module.css';
import { Icon } from './Icon';
import {
  activeTab,
  EXTRA_TABS,
  EXTRAS_QUERY,
  isFlowScreen,
  TABS,
  type SectionId,
  type Tab,
} from './nav-tabs';

/**
 * The app frame around every screen except the ride and the wizards: the top bar, the five main
 * tabs (a bottom bar on phones, a left sidebar from 761 px, with Music and Editor under them on a
 * PC or tablet) and the screen itself. On a phone a step of a flow (the ride setup) also gets a
 * back arrow in the top bar.
 */
export function AppShell() {
  const t = useT();
  const { pathname, search } = useLocation();
  const extras = useMediaQuery(EXTRAS_QUERY);
  const current = activeTab(pathname, extras, search);
  // A phone gives the workout editor the whole screen; its own back button leads out.
  const fullPhone = pathname.startsWith('/editor/');
  // The setup is a step of a flow, not a place the app opens on again.
  useRememberTab(isFlowScreen(pathname) ? undefined : current);
  // The tab a ride starts from: "Done" on its summary comes back here (training/ride-origin.ts).
  useEffect(() => rememberOrigin(originStore(), pathname), [pathname]);
  const entry = (tab: Tab<SectionId>, className = '') => {
    const on = tab.id === current;
    return (
      <Link
        key={tab.id}
        to={tab.to}
        className={`${styles.tab} ${className} ${on ? styles.on : ''}`}
        style={{ '--tab': tab.color } as CSSProperties}
        aria-current={on ? 'page' : undefined}
        data-testid={tab.testId}
      >
        <Icon name={tab.icon} size={24} />
        <span className={styles.label}>{t(tab.labelKey)}</span>
        {/* Help and "What's new" live under Me. */}
        {tab.id === 'me' && <NewDot />}
      </Link>
    );
  };
  return (
    <div className={`${styles.frame} ${fullPhone ? styles.fullPhone : ''}`} data-testid="app-frame">
      <AppBar back={isFlowScreen(pathname)} />
      <nav className={styles.tabs} aria-label={t('nav.tabs')} data-testid="app-tabs">
        {TABS.map((tab) => entry(tab))}
        {extras && (
          <>
            <hr className={styles.divider} />
            {EXTRA_TABS.map((tab) => entry(tab, styles.extra))}
          </>
        )}
      </nav>
      <div className={styles.screen}>
        <Outlet />
      </div>
    </div>
  );
}

/** Keeps the launch rule's "last tab" (see home/launch.ts) up to date. */
function useRememberTab(current: ReturnType<typeof activeTab>): void {
  const path = [...TABS, ...EXTRA_TABS].find((tab) => tab.id === current)?.to;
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
