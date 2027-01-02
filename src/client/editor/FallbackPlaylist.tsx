import { useEffect, useId, useRef, useState, type Dispatch } from 'react';
import type { TrackRef, Workout } from '../../domain/workout';
import { useT } from '../i18n';
import { parseTrackUrl } from '../music/parse-track-url';
import { lookupSpotifyTrack } from '../music/spotify/track-info';
import { applyYoutubeCheck, checkYoutubeEmbeddable } from '../music/youtube-check';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import type { EditorAction } from './editor-state';
import styles from './Inspector.module.css';

/** Backup tracks of the workout: they play when a block has no track of its own. */
export function FallbackPlaylist({
  workout,
  dispatch,
  readOnly,
}: {
  workout: Workout;
  dispatch: Dispatch<EditorAction>;
  readOnly: boolean;
}) {
  const t = useT();
  const urlId = useId();
  const [url, setUrl] = useState('');
  const [touched, setTouched] = useState(false);
  const list = workout.fallbackPlaylist;
  const listRef = useRef(list);
  useEffect(() => {
    listRef.current = list;
  });
  const parsed = parseTrackUrl(url);
  const set = (fallbackPlaylist: Workout['fallbackPlaylist']): void =>
    dispatch({ type: 'updateMeta', patch: { fallbackPlaylist } });
  const add = (): void => {
    setTouched(true);
    if (!parsed) return;
    const added: TrackRef = {
      provider: parsed.provider,
      id: parsed.id,
      title: '',
      startAtSec: parsed.startAtSec ?? 0,
    };
    set([...list, added]);
    setUrl('');
    setTouched(false);
    if (parsed.provider === 'spotify') {
      void lookupSpotifyTrack(parsed.id).then((info) => {
        if (!info) return;
        // The list may have changed meanwhile: patch the first matching entry that is still bare.
        const latest = listRef.current;
        const at = latest.findIndex(
          (x) => x.provider === 'spotify' && x.id === added.id && !x.title,
        );
        const found = latest[at];
        if (!found) return;
        const named: TrackRef = {
          ...found,
          title: info.title,
          ...(info.artist ? { artist: info.artist } : {}),
          ...(info.durationSec !== undefined ? { durationSec: info.durationSec } : {}),
        };
        set(latest.map((x, i) => (i === at ? named : x)));
      });
      return;
    }
    if (parsed.provider !== 'youtube') return;
    void checkYoutubeEmbeddable(parsed.id).then((check) => {
      // The list may have changed meanwhile: patch the first matching entry that is still bare.
      const latest = listRef.current;
      const at = latest.findIndex((x) => x.provider === 'youtube' && x.id === added.id && !x.title);
      const found = latest[at];
      if (!found) return;
      const checked = applyYoutubeCheck(found, check);
      if (checked !== found) set(latest.map((x, i) => (i === at ? checked : x)));
    });
  };
  const move = (i: number, to: number): void => {
    const next = [...list];
    const [item] = next.splice(i, 1);
    if (!item) return;
    next.splice(to, 0, item);
    set(next);
  };
  return (
    <section className={styles.playlist} data-testid="fallback-playlist">
      <fieldset disabled={readOnly} className={styles.set}>
        <h3 className={styles.subtitle}>{t('editor.fallback.title')}</h3>
        <small className={styles.caption}>{t('editor.fallback.hint')}</small>
        {list.length === 0 ? (
          <small className={styles.caption}>{t('editor.fallback.empty')}</small>
        ) : (
          <ol className={styles.tracks}>
            {list.map((tr, i) => (
              <li key={`${tr.provider}:${tr.id}:${i}`} data-testid="fallback-track">
                <span className={styles.trackName}>
                  {tr.title || `${tr.provider === 'spotify' ? 'Spotify' : 'YouTube'} · ${tr.id}`}
                  {tr.notEmbeddable && (
                    <em className={styles.badge}>
                      {' '}
                      <Icon name="warning" size={14} /> {t('music.notEmbeddableBadge')}
                    </em>
                  )}
                </span>
                <button
                  type="button"
                  aria-label={`${t('editor.fallback.up')} ${i + 1}`}
                  disabled={i === 0}
                  onClick={() => move(i, i - 1)}
                >
                  <Icon name="up" size={16} />
                </button>
                <button
                  type="button"
                  aria-label={`${t('editor.fallback.down')} ${i + 1}`}
                  disabled={i === list.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  <Icon name="down" size={16} />
                </button>
                <button
                  type="button"
                  aria-label={`${t('editor.fallback.remove')} ${i + 1}`}
                  onClick={() => set(list.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </li>
            ))}
          </ol>
        )}
        <label className={styles.groupLabel} htmlFor={urlId}>
          {t('editor.fallback.track')}
        </label>
        <input
          id={urlId}
          data-testid="fallback-url"
          className={styles.wide}
          placeholder={t('editor.fallback.url')}
          value={url}
          aria-invalid={touched && !parsed ? true : undefined}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') add();
          }}
        />
        {touched && !parsed && (
          <small role="alert" className={styles.error}>
            {t('editor.fallback.error')}
          </small>
        )}
        <div className={styles.row}>
          <Button onClick={add}>{t('editor.fallback.add')}</Button>
        </div>
      </fieldset>
    </section>
  );
}
