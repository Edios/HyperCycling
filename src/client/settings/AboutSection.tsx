import { Link } from 'react-router-dom';
import { LogoMark, Wordmark } from '../brand';
import { useT } from '../i18n';
import { YouTubeTerms } from '../youtube/YouTubeTerms';
import styles from './Settings.module.css';

const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? 'dev';
// Written by the build (src/shared/third-party-notices.ts).
const NOTICES_URL = `${import.meta.env.BASE_URL}THIRD-PARTY-NOTICES.txt`;

/** Settings → About: the full mark, the name, the version and the font licence. */
export function AboutSection() {
  const t = useT();
  return (
    <div className={styles.about}>
      <LogoMark size={96} />
      <div className={styles.aboutText}>
        <Wordmark className={styles.aboutName} />
        <span className="sr-only">{t('settings.about.name')}</span>
        <p className={styles.lead}>{t('settings.about.tagline')}</p>
        <p className={styles.note} data-testid="about-version">
          {t('settings.about.version', { version: APP_VERSION })}
        </p>
        <Link to="/whats-new" data-testid="about-whats-new">
          {t('profile.rows.news.title')}
        </Link>
        <p className={styles.note}>{t('settings.about.fonts')}</p>
      </div>
      <div className={styles.aboutLegal} data-testid="about-legal">
        <h4 className={styles.aboutLegalTitle}>{t('settings.about.personalTitle')}</h4>
        <p className={styles.note}>{t('settings.about.personal')}</p>
        <h4 className={styles.aboutLegalTitle}>{t('settings.about.privacyTitle')}</h4>
        <p className={styles.note}>{t('settings.about.privacy')}</p>
        <YouTubeTerms />
        <h4 className={styles.aboutLegalTitle}>{t('settings.about.trademarkTitle')}</h4>
        <p className={styles.note}>{t('settings.about.trademark')}</p>
        <p className={styles.note}>
          <a href="https://github.com/Edios/HyperCycling" target="_blank" rel="noopener">
            {t('settings.about.sourceLink')}
          </a>
          {' · '}
          <a href={NOTICES_URL} target="_blank" rel="noopener">
            {t('settings.about.noticesLink')}
          </a>
        </p>
      </div>
    </div>
  );
}
