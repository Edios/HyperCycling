import type { TrackRef } from '../../domain/workout';
import { useT } from '../i18n';
import hud from './hud/hud.module.css';
import styles from './NowPlaying.module.css';
import { Icon } from '../ui/Icon';
import { RateButtons, type RateTap } from './RateButtons';

export interface NowPlayingProps {
  track: TrackRef;
  muted: boolean;
  /** The owner's thumbs for this song (spec §9 J); the buttons show only with `onRate`. */
  feedback?: { rating?: 'up' | 'down'; love?: true } | undefined;
  onRate?: ((tap: RateTap) => void) | undefined;
}

/** The track on YouTube: its video, or a search for a track that plays from Spotify. */
export function youtubeLink(track: TrackRef): string | undefined {
  if (track.provider === 'youtube') {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(track.id)}`;
  }
  const query = [track.artist, track.title].filter(Boolean).join(' ');
  return query
    ? `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`
    : undefined;
}

export function NowPlaying({ track, muted, feedback, onRate }: NowPlayingProps) {
  const t = useT();
  const provider = track.provider === 'spotify' ? 'Spotify' : 'YouTube';
  const title = track.title || t('music.unknownTrack');
  const href = youtubeLink(track);
  return (
    <div
      className={`${hud.panel} ${styles.root}${onRate ? ` ${styles.rated}` : ''}`}
      data-g="S"
      data-testid="now-playing"
      data-provider={track.provider}
      data-muted={muted}
      role="status"
      aria-label={t('music.nowPlaying')}
    >
      {muted ? (
        <svg className={styles.mute} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 9v6h4l5 4V5L7 9H3z" fill="currentColor" />
          <path
            d="M16 9l5 6M21 9l-5 6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      ) : (
        <span className={styles.icon} aria-hidden="true">
          <Icon name={track.provider === 'spotify' ? 'music' : 'play'} size={18} />
        </span>
      )}
      <span className={styles.text}>
        {href ? (
          // A new tab, so the ride and its player stay as they are.
          <a
            className={`${styles.title} ${styles.link}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            title={t('music.openOnYouTube')}
          >
            {title}
          </a>
        ) : (
          <span className={styles.title}>{title}</span>
        )}
        <span className={styles.meta}>
          {track.artist ? `${track.artist} · ` : ''}
          {provider}
          {muted ? ` · ${t('music.nowPlayingMuted')}` : ''}
        </span>
      </span>
      {onRate && <RateButtons className={styles.rate} feedback={feedback} onRate={onRate} />}
    </div>
  );
}
