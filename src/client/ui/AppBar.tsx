import { useRef } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { LogoMark, Wordmark } from '../brand';
import { toggleDiagnostics } from '../diagnostics/GlobalDiagnostics';
import { createTapCounter } from '../diagnostics/toggle';
import { GuideIcon } from '../guide/GuideIcons';
import { NewDot } from '../guide/NewDot';
import { useT } from '../i18n';
import { backTarget, originStore, readOrigin } from '../training/ride-origin';
import styles from './AppBar.module.css';
import { Icon } from './Icon';

interface AppBarProps {
  /** A back arrow before the logo (a step of a flow on a phone, audit A9). */
  back?: boolean;
}

/**
 * Top bar of the app shell: the logo (back to Start), then help, the profile avatar and the
 * settings cog. The six main tabs live in the shell's tab bar (see AppShell).
 */
export function AppBar({ back = false }: AppBarProps) {
  const t = useT();
  // Five quick taps on the logo switch diagnostics mode (the phone way to reach it anywhere).
  const tap = useRef(createTapCounter());
  const ico = ({ isActive }: { isActive: boolean }): string =>
    `${styles.ico} ${isActive ? styles.on : ''}`;
  return (
    <header className={styles.bar} data-testid="app-bar">
      {back && <BackButton />}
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
      <NavLink
        to="/profile"
        className={({ isActive }) => `${styles.avatar} ${isActive ? styles.on : ''}`}
        data-testid="nav-profile"
        aria-label={t('nav.profile')}
        title={t('nav.profile')}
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

/**
 * Back from a step of a flow: the previous screen of the app, or (opened from a link, nothing to
 * go back to) the tab the ride belongs to. Phones only; a PC keeps its tab sidebar.
 */
function BackButton() {
  const t = useT();
  const navigate = useNavigate();
  const location = useLocation();
  const goBack = (): void => {
    // 'default' is the key of the first entry: the app was opened right here.
    if (location.key !== 'default') {
      navigate(-1);
      return;
    }
    const params = new URLSearchParams(location.search);
    const target = backTarget(readOrigin(originStore()), {
      experience: params.has('exp'),
      plan: params.has('plan'),
    });
    navigate(target.to, { replace: true });
  };
  return (
    <button
      type="button"
      className={styles.back}
      onClick={goBack}
      aria-label={t('nav.back')}
      title={t('nav.back')}
      data-testid="app-back"
    >
      <Icon name="back" size={26} />
    </button>
  );
}
