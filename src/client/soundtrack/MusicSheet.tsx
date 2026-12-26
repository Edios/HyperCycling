import { MUSIC_CATEGORIES, type MusicCategoryId } from '../../domain/soundtrack';
import { useT } from '../i18n';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { Segmented } from '../ui/Segmented';
import type { MusicMode } from './prefs';
import styles from './MusicSheet.module.css';

export type MusicChoice = MusicMode | 'off';

export interface MusicSheetProps {
  choice: MusicChoice;
  onChoice(choice: MusicChoice): void;
  categories: readonly MusicCategoryId[];
  onCategory(category: MusicCategoryId): void;
  polish: boolean;
  onPolish(on: boolean): void;
  /** The ride plays the songs it came with (Automatic keeps them). */
  ownSongs: boolean;
  /** Songs can be matched to this ride (it is long enough): kinds of music and the song list. */
  canMatch: boolean;
  matching: boolean;
  failed: boolean;
  /** The rider picked songs by hand: they stay until this is pressed. */
  ask?: { text: string; onNew(): void };
  onSongs(): void;
  onClose(): void;
}

/** "Music" before the ride: automatic, kinds of music or off, and the way to the songs. */
export function MusicSheet({
  choice,
  onChoice,
  categories,
  onCategory,
  polish,
  onPolish,
  ownSongs,
  canMatch,
  matching,
  failed,
  ask,
  onSongs,
  onClose,
}: MusicSheetProps) {
  const t = useT();
  const help =
    choice === 'off'
      ? t('musicSheet.offHelp')
      : choice === 'genres'
        ? t('musicSheet.genresHelp')
        : t(ownSongs ? 'musicSheet.ownHelp' : 'musicSheet.autoHelp');
  return (
    <Modal title={t('musicSheet.title')} onClose={onClose}>
      <div className={styles.sheet} data-testid="music-sheet">
        <Segmented
          label={t('musicSheet.title')}
          value={choice}
          options={[
            { value: 'auto', label: t('musicSheet.auto') },
            { value: 'genres', label: t('musicSheet.genres'), disabled: !canMatch },
            { value: 'off', label: t('musicSheet.off') },
          ]}
          onChange={onChoice}
        />
        <p className={styles.help}>{help}</p>
        {choice === 'genres' && (
          <div role="group" aria-label={t('soundtrack.categoriesLabel')} className={styles.chips}>
            {MUSIC_CATEGORIES.map((c) => (
              <Chip
                key={c}
                on={categories.includes(c)}
                data-testid={`music-sheet-${c}`}
                onClick={() => onCategory(c)}
              >
                {t(`soundtrack.category.${c}`)}
              </Chip>
            ))}
            <Chip
              on={polish}
              title={t('soundtrack.polishHint')}
              data-testid="music-sheet-polish"
              onClick={() => onPolish(!polish)}
            >
              {t('soundtrack.polish')}
            </Chip>
          </div>
        )}
        {(matching || failed) && (
          <p className={styles.help} role="status">
            {t(matching ? 'soundtrack.setup.matching' : 'soundtrack.setup.matchFailed')}
          </p>
        )}
        {ask && (
          <div className={styles.ask} data-testid="music-sheet-ask">
            <p className={styles.help} role="status">
              {ask.text}
            </p>
            <Button onClick={ask.onNew}>{t('musicSheet.matchNew')}</Button>
          </div>
        )}
        {choice !== 'off' && canMatch && (
          <button
            type="button"
            className={styles.row}
            data-testid="music-sheet-songs"
            disabled={matching}
            onClick={onSongs}
          >
            <span>{t('musicSheet.songs')}</span>
            <span className={styles.chevron}>
              <Icon name="chevron" size={18} />
            </span>
          </button>
        )}
        <Button variant="primary" onClick={onClose} data-testid="music-sheet-done">
          {t('soundtrack.done')}
        </Button>
      </div>
    </Modal>
  );
}
