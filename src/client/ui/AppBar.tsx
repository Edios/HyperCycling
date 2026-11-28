import { useRef } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { LogoMark, Wordmark } from '../brand';
import { toggleDiagnostics } from '../diagnostics/GlobalDiagnostics';
import { createTapCounter } from '../diagnostics/toggle';
import { GuideIcon } from '../guide/GuideIcons';
import { NewDot } from '../guide/NewDot';
import { useT } from '../i18n';
import styles from './AppBar.module.css';
import { Icon } from './Icon';

/**
 * Top bar of the app shell: the logo (back to Start), then help, the profile avatar and the
 * settings cog. The six main tabs live in the shell's tab bar (see AppShell).
 */
export function AppBar() {
  const t = useT();
  // Five quick taps on the logo switch diagnostics mode (the phone way to reach it anywhere).
  const tap = useRef(createTapCounter());
  const ico = ({ isActive }: { isActive: boolean }): string =>
    `${styles.ico} ${isActive ? styles.on : ''}`;
  return (
    <header className={styles.bar} data-testid="app-bar">
      <Link
        to="/"
        className={styles.logo}
        title={t('nav.mainMenu')}
        data-testid="app-logo"
        onClick={() => {
          if (tap.current(performance.now())) toggleDiagnostics();
        }}
      >
        <LogoMark size={30} />
        <Wordmark />
      </Link>
      <div className={styles.sp} />
      <NavLink
        to="/how-it-works"
        className={ico}
        data-testid="nav-how-it-works"
        aria-label={t('guide.menu')}
        title={t('guide.menu')}
      >
        <GuideIcon name="help" />
        <NewDot />
      </NavLink>
      {/* The profile screen arrives with the Profile / Settings split; until then the avatar opens the riders. */}
      <NavLink
        to="/players"
        className={({ isActive }) => `${styles.avatar} ${isActive ? styles.on : ''}`}
        data-testid="nav-profile"
        aria-label={t('nav.players')}
        title={t('nav.players')}
      >
        <Icon name="profile" size={20} />
      </NavLink>
      <NavLink
        to="/settings"
        className={ico}
        data-testid="nav-settings"
        aria-label={t('nav.settings')}
        title={t('nav.settings')}
      >
        <Icon name="settings" size={28} />
      </NavLink>
    </header>
  );
}
