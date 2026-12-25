import { useT } from '../i18n';
import styles from './YouTubeTerms.module.css';

export const YOUTUBE_TERMS_URL = 'https://www.youtube.com/t/terms';
export const GOOGLE_PRIVACY_URL = 'https://policies.google.com/privacy';

/**
 * What the YouTube API rules ask an app to show: that YouTube's terms and Google's privacy policy
 * apply, with links, and that playing sets Google cookies. Shown in About and where YouTube is
 * turned on.
 */
export function YouTubeTerms() {
  const t = useT();
  return (
    <p className={styles.terms} data-testid="youtube-terms">
      {t('youtubeTerms.note')}{' '}
      <a href={YOUTUBE_TERMS_URL} target="_blank" rel="noopener noreferrer">
        {t('youtubeTerms.terms')}
      </a>
      {' · '}
      <a href={GOOGLE_PRIVACY_URL} target="_blank" rel="noopener noreferrer">
        {t('youtubeTerms.privacy')}
      </a>
    </p>
  );
}
