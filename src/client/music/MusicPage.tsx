import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MUSIC_CATEGORIES } from '../../domain/soundtrack';
import type { SoundtrackPrefs } from '../../domain/soundtrack-plan';
import { toggleCategory } from '../../domain/soundtrack-wizard';
import { EffortRing } from '../brand/EffortRing';
import { useT } from '../i18n';
import { OwnTrackForm } from '../soundtrack/OwnTracksPanel';
import { loadOwnTracks, removeOwnTrack, useOwnTracks } from '../soundtrack/own-tracks';
import {
  loadMusicMode,
  loadSoundtrackPrefs,
  saveMusicMode,
  saveSoundtrackPrefs,
} from '../soundtrack/prefs';
import { useSoundtrackCatalog } from '../soundtrack/useCatalog';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { Toggle } from '../ui/Toggle';
import { MOCK_SEARCH_RESULTS, musicTabPrefs, ownTrackRing, type MusicTabPatch } from './music-tab';
import styles from './MusicPage.module.css';

type Service = 'youtube' | 'spotify';

const SEARCH_ICON = (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
    <circle cx="11" cy="11" r="6" fill="none" stroke="currentColor" strokeWidth="1.9" />
    <path d="M20 20l-4-4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
  </svg>
);

/**
 * "Search YouTube / Spotify" (redesign v3): a visible mock-up marked "Coming later". Static rows,
 * no network calls; its Add buttons are off. Adding a song works today by pasting its link.
 */
function SearchMock() {
  const t = useT();
  const [service, setService] = useState<Service>('youtube');
  return (
    <section className={styles.card} aria-labelledby="music-search" data-testid="music-search-mock">
      <div className={styles.cardHead}>
        <h2 id="music-search" className={styles.eyebrow}>
          {t('musicTab.searchTitle')}
        </h2>
        <span className={styles.future} data-testid="music-future">
          {t('musicTab.future')}
        </span>
      </div>
      <div className={styles.seg} role="group" aria-label={t('musicTab.service')}>
        {(['youtube', 'spotify'] as const).map((s) => (
          <button key={s} type="button" aria-pressed={service === s} onClick={() => setService(s)}>
            {s === 'youtube' ? 'YouTube' : 'Spotify'}
          </button>
        ))}
      </div>
      <label className={styles.search}>
        {SEARCH_ICON}
        <input
          readOnly
          aria-label={t('musicTab.searchLabel')}
          placeholder={t('musicTab.searchPlaceholder')}
          value={t('musicTab.searchSample')}
        />
      </label>
      <ul className={styles.list}>
        {MOCK_SEARCH_RESULTS.map((r) => (
          <li key={r.name} className={styles.row}>
            <span className={styles.main}>
              <span className={styles.t}>{r.name}</span>
              <span className={styles.m}>
                {t('musicTab.resultMeta', { len: r.len, bpm: r.bpm })}
              </span>
            </span>
            <button
              type="button"
              className={styles.ghost}
              disabled
              title={t('musicTab.resultAddTitle')}
            >
              <Icon name="plus" size={18} /> {t('musicTab.resultAdd')}
            </button>
          </li>
        ))}
      </ul>
      <p className={styles.note}>{t('musicTab.mockNote')}</p>
    </section>
  );
}

/** "My music": the rider's own songs (energy ring, title, tempo) and the paste-a-link form. */
function MyMusic({ onFirstSong }: { onFirstSong: () => void }) {
  const t = useT();
  const tracks = useOwnTracks((s) => s.tracks);
  const [adding, setAdding] = useState(false);
  // The catalog, as the wizard gives it: a video already in it is not added again. Loaded only
  // once the form is open (its own chunk).
  const { catalog } = useSoundtrackCatalog(adding);
  const [removeError, setRemoveError] = useState(false);
  useEffect(() => {
    void loadOwnTracks();
  }, []);
  const remove = async (id: string): Promise<void> => {
    setRemoveError(false);
    if (!(await removeOwnTrack(id))) setRemoveError(true);
  };
  return (
    <section className={styles.card} aria-labelledby="music-mine" data-testid="music-mine">
      <div className={styles.cardHead}>
        <h2 id="music-mine" className={styles.eyebrow}>
          {t('musicTab.mine', { n: tracks.length })}
        </h2>
        <button
          type="button"
          className={`${styles.ghost} ${styles.push}`}
          aria-expanded={adding}
          data-testid="music-add-toggle"
          onClick={() => setAdding((a) => !a)}
        >
          {adding ? (
            t('musicTab.addHide')
          ) : (
            <>
              <Icon name="plus" size={18} /> {t('musicTab.add')}
            </>
          )}
        </button>
      </div>
      {tracks.length === 0 ? (
        <p className={styles.note}>{t('soundtrack.own.empty')}</p>
      ) : (
        <ul className={styles.list} aria-label={t('soundtrack.own.list')}>
          {tracks.map((tr) => {
            const ring = ownTrackRing(tr.energy);
            return (
              <li key={tr.id} className={styles.row} data-testid="music-own-song">
                <span className={styles.ring}>
                  <EffortRing
                    effort={ring}
                    size={36}
                    label={t('musicTab.energy', { n: ring / 2 })}
                  />
                </span>
                <span className={styles.main}>
                  <span className={styles.t}>{tr.title}</span>
                  {tr.artist && <span className={styles.m}>{tr.artist}</span>}
                </span>
                <span className={styles.bpm}>
                  {tr.bpm}
                  <small> {t('musicTab.bpmUnit')}</small>
                </span>
                <button
                  type="button"
                  className={styles.remove}
                  aria-label={t('soundtrack.own.removeLabel', { title: tr.title })}
                  onClick={() => void remove(tr.id)}
                >
                  <Icon name="close" size={18} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {removeError && (
        <p className={styles.error} role="alert">
          {t('soundtrack.own.errRemove')}
        </p>
      )}
      {adding && (
        <div className={styles.form}>
          <OwnTrackForm
            catalog={catalog}
            onAdded={(first) => {
              if (first) onFirstSong();
            }}
          />
        </div>
      )}
    </section>
  );
}

/** Route /music (redesign v3): one music library for every ride, the taste, and where to connect. */
export function MusicPage() {
  const t = useT();
  const [prefs, setPrefs] = useState<SoundtrackPrefs>(() => loadSoundtrackPrefs());
  const change = (patch: MusicTabPatch): void => {
    const next = musicTabPrefs(prefs, patch);
    // Picking kinds of music here means they are used; the other switches leave the mode as it was.
    saveMusicMode(patch.categories || patch.polish !== undefined ? 'genres' : loadMusicMode());
    setPrefs(next);
    saveSoundtrackPrefs(next);
  };
  return (
    <main className={styles.page} data-testid="music-page">
      <h1 className={styles.title}>{t('nav.music')}</h1>
      <p className={styles.lead}>{t('musicTab.lead')}</p>
      <div className={styles.split}>
        <div className={styles.col}>
          <SearchMock />
          <MyMusic onFirstSong={() => change({ firstOwnSong: true })} />
        </div>
        <div className={styles.aside} data-testid="music-side">
          <section className={styles.card} aria-labelledby="music-taste" data-testid="music-taste">
            <h2 id="music-taste" className={styles.eyebrow}>
              {t('musicTab.taste')}
            </h2>
            <div className={styles.chips} role="group" aria-label={t('soundtrack.categoriesLabel')}>
              {MUSIC_CATEGORIES.map((c) => (
                <Chip
                  key={c}
                  on={prefs.categories.includes(c)}
                  data-testid={`music-taste-${c}`}
                  onClick={() => change({ categories: toggleCategory(prefs.categories, c) })}
                >
                  {t(`soundtrack.category.${c}`)}
                </Chip>
              ))}
              <Chip
                on={prefs.polish === true}
                data-testid="music-taste-polish"
                title={t('soundtrack.polishHint')}
                onClick={() => change({ polish: prefs.polish !== true })}
              >
                {t('soundtrack.polish')}
              </Chip>
            </div>
            <p className={styles.note}>{t('musicTab.tasteHint')}</p>
            <div className={styles.toggle}>
              <Toggle
                label={t('musicTab.seamless')}
                checked={prefs.continuity === 'seamless'}
                onChange={(on) => change({ continuity: on ? 'seamless' : 'gapsOk' })}
              />
            </div>
            <Link
              to="/settings?section=music"
              className={styles.linkRow}
              data-testid="music-sources-link"
            >
              <span className={styles.main}>
                <span className={styles.t}>{t('musicTab.sources')}</span>
                <span className={styles.m}>{t('musicTab.sourcesSub')}</span>
              </span>
              <span aria-hidden="true">›</span>
            </Link>
          </section>
        </div>
      </div>
    </main>
  );
}
