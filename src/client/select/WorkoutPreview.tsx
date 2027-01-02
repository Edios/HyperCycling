import { resolveResistanceMode } from '../../domain/settings';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { flattenWorkout } from '../../domain/segments';
import { MIN_WIZARD_SEC } from '../../domain/soundtrack-wizard';
import { totalDurationSec, type Workout } from '../../domain/workout';
import { useSoundtrackSession } from '../soundtrack/session';
import { localizedText } from '../data/localized';
import { useSettings } from '../data/useSettings';
import { duplicateAndSave } from '../editor/duplicate';
import { useLang, useT } from '../i18n';
import { ClassCard } from '../class/ClassCard';
import { Modal } from '../ui/Modal';
import { ProfileChart } from '../ui/ProfileChart';
import { LoadText } from './LoadText';
import { difficultyOf, minutesOf, musicHintsOf, primaryTag, tagKey } from './model';
import { DifficultyTicks } from './WorkoutList';
import { clearRideNow } from '../training/ride-again';
import { useRideNow } from '../training/useRideNow';
import { useDoneToday } from './done-today';
import styles from './WorkoutPreview.module.css';
import { RideSplit } from '../ui/RideSplit';

const ICON = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

/** Puts the shown workout into this history entry, so coming back to it opens its sheet. */
function reopenHere(id: string): void {
  const [route = ''] = window.location.hash.split('?');
  window.history.replaceState(window.history.state, '', `${route}?w=${encodeURIComponent(id)}`);
}

/** Preview of the selected workout: big profile, description, music hints and the actions. */
export function WorkoutPreview({
  workout,
  onClose,
}: {
  workout: Workout;
  /** Set when shown as a bottom sheet; adds a grip and a close button. */
  onClose?: () => void;
}) {
  const t = useT();
  const [lang] = useLang();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const rideNow = useRideNow();
  const setupUrl = `/setup/${encodeURIComponent(workout.id)}`;
  const [busy, setBusy] = useState(false);
  const [card, setCard] = useState(false);
  const { name, description } = localizedText(workout, lang);
  const segments = useMemo(
    () => flattenWorkout(workout, settings.effortTable, resolveResistanceMode(settings)),
    [workout, settings],
  );
  const minutes = minutesOf(workout);
  const doneToday = useDoneToday().has(workout.id);
  const hints = musicHintsOf(workout);
  const duplicate = async (): Promise<void> => {
    setBusy(true);
    try {
      const copy = await duplicateAndSave(workout, lang, t('editor.copySuffix'));
      void navigate(`/editor/${encodeURIComponent(copy.id)}`);
    } catch (err) {
      console.warn('Duplicating failed', err);
      setBusy(false);
    }
  };
  return (
    <div className={styles.pv} data-testid="workout-preview">
      {onClose && <div className={styles.grip} aria-hidden="true" />}
      <div className={styles.titleRow}>
        <h2 className={styles.nm}>{name}</h2>
        <div className={styles.tools}>
          <button
            type="button"
            className={styles.ib}
            disabled={busy}
            aria-label={`${t('editor.duplicateAndEdit')}: ${name}`}
            title={t('editor.duplicateAndEdit')}
            onClick={() => void duplicate()}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" {...ICON}>
              <rect x="8" y="8" width="12" height="12" rx="2" />
              <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
            </svg>
          </button>
          {onClose && (
            <button
              type="button"
              className={styles.close}
              aria-label={t('free.closePreview')}
              onClick={onClose}
            >
              ×
            </button>
          )}
        </div>
      </div>
      <div className={styles.meta}>
        <span>
          {minutes} {t('common.min')}
        </span>
        <span>{t(tagKey(primaryTag(workout)))}</span>
        <DifficultyTicks value={difficultyOf(segments)} />
        <LoadText segments={segments} className={styles.load} />
        {doneToday && (
          <span className={styles.done} data-testid="done-today">
            ✓ {t('home.doneToday')}
          </span>
        )}
      </div>
      <div className={styles.big}>
        <ProfileChart segments={segments} height="100%" solid />
      </div>
      <div className={styles.axis} aria-hidden="true">
        <span>0</span>
        <span>
          {Math.round(minutes / 2)} {t('common.min')}
        </span>
        <span>{minutes}</span>
      </div>
      {description.trim() !== '' && <p className={styles.desc}>{description}</p>}
      {hints.length > 0 && (
        <p className={styles.music}>
          <span>{t('free.musicHint')}</span> {hints.join(', ')}
        </p>
      )}
      <div className={styles.extras}>
        {(workout.songs?.length ?? 0) > 0 && (
          <button
            type="button"
            className={styles.cardBtn}
            data-testid="open-class-card"
            onClick={() => setCard(true)}
          >
            {t('card.open')}
          </button>
        )}
        {totalDurationSec(workout) >= MIN_WIZARD_SEC && (
          <Link
            to={`/soundtrack/${encodeURIComponent(workout.id)}?from=select`}
            className={styles.cardBtn}
            data-testid="workout-match-music"
            onClick={() => useSoundtrackSession.getState().setWorkout(workout.id, undefined)}
          >
            {workout.musicCues.length > 0 || workout.fallbackPlaylist.length > 0
              ? t('soundtrack.entryChange')
              : t('soundtrack.entry')}
          </Link>
        )}
      </div>
      {card && (
        <Modal title={t('card.title')} onClose={() => setCard(false)}>
          <ClassCard workout={workout} lang={lang} table={settings.effortTable} name={name} />
          <button type="button" className={styles.cardBtn} onClick={() => window.print()}>
            {t('card.print')}
          </button>
        </Modal>
      )}
      <div className={styles.actions}>
        <RideSplit
          className={styles.ride}
          testId="workout-ride"
          label={t('free.ride')}
          onRide={() => {
            // In the phone's sheet: Cancel in the countdown comes back with the sheet open.
            if (onClose) reopenHere(workout.id);
            rideNow(setupUrl, workout.id);
          }}
          settings={{ to: setupUrl, onClick: clearRideNow, testId: 'workout-ride-settings' }}
        />
        {workout.source.kind === 'user' && (
          <Link
            to={`/editor/${encodeURIComponent(workout.id)}`}
            className={styles.ib}
            aria-label={`${t('editor.edit')}: ${name}`}
            title={t('editor.edit')}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" {...ICON}>
              <path d="M4 20l1-4L16 5l3 3L8 19z" />
            </svg>
          </Link>
        )}
      </div>
    </div>
  );
}
