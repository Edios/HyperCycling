import type { Experience } from '../../domain/experience';
import type { Workout } from '../../domain/workout';
import { useSettings } from '../data/useSettings';
import { useT, type MessageKey } from '../i18n';
import { translateContentText } from '../training/content-text';
import { Icon } from '../ui/Icon';
import { scenarioRows } from './model';
import styles from './ScenarioList.module.css';

/** The whole script of a ride, song by song: chapter, song, first coach cue, effort and length. */
export function ScenarioList({ e, workout }: { e: Experience; workout: Workout }) {
  const t = useT();
  const { settings } = useSettings();
  return (
    <ol className={styles.scenario} data-testid="experience-scenario">
      {scenarioRows(workout, e, settings.effortTable).map((r, i) => {
        const song = r.title ? (r.artist ? `${r.artist} – ${r.title}` : r.title) : undefined;
        const effort =
          r.minEffort === r.maxEffort ? String(r.maxEffort) : `${r.minEffort}–${r.maxEffort}`;
        return (
          <li key={r.id} className={styles.slot}>
            <span className={styles.slotNum}>{i + 1}</span>
            <span className={styles.slotMain}>
              <span className={styles.slotTitle}>
                {r.look
                  ? t(`experience.looks.${r.look}` as MessageKey)
                  : t('experience.slotUnnamed', { n: i + 1 })}
              </span>
              <span className={styles.slotSub}>
                <Icon name="music" size={13} />
                <span className={styles.slotSong} title={song}>
                  {song ?? t('experience.noSong')}
                </span>
              </span>
              {r.cue && (
                <span className={styles.slotCue} data-testid="scenario-cue">
                  {translateContentText(r.cue, 'cue')}
                </span>
              )}
            </span>
            <span className={styles.slotEffort}>{effort}/10</span>
            <span className={styles.slotTime} data-testid="scenario-time">
              {r.time}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
