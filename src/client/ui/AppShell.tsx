import type { CSSProperties } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useT } from '../i18n';
import { AppBar } from './AppBar';
import styles from './AppShell.module.css';
import { Icon } from './Icon';
import { activeTab, TABS } from './nav-tabs';

/**
 * The app frame around every screen except the ride and the wizards: the top bar, the six main
 * tabs (a bottom bar on phones, a left sidebar from 761 px) and the screen itself.
 */
export function AppShell() {
  const t = useT();
  const { pathname } = useLocation();
  const current = activeTab(pathname);
  return (
    <div className={styles.frame} data-testid="app-frame">
      <AppBar />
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
