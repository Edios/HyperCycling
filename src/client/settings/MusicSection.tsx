import { useSettings } from '../data/useSettings';
import { MusicSourceSelect } from '../experience/MusicSourceSelect';
import { useT } from '../i18n';
import { useMusicPlayerShown } from '../music/useMusicPlayerShown';
import { SettingRow } from '../ui/SettingRow';
import { Toggle } from '../ui/Toggle';
import { useSave } from './save';
import styles from './Settings.module.css';
import { SongLibraryCard } from './SongLibraryCard';
import { useRideDefaults } from './useRideDefaults';

/** Music in a ride: on by default or not, where it plays from, the player, the song library. */
export function MusicSection() {
  const t = useT();
  const save = useSave();
  const { settings } = useSettings();
  const { last, saveDefaults } = useRideDefaults();
  const playerShown = useMusicPlayerShown();
  return (
    <div className={styles.stack}>
      <div className={styles.field}>
        <Toggle
          label={t('settings.training.music')}
          checked={last.music}
          onChange={(music) => saveDefaults({ music })}
        />
        <span className={styles.note}>{t('settings.training.musicHint')}</span>
      </div>
      <p className={styles.lead}>{t('settings.music.intro')}</p>
      <SettingRow topic={t('experience.check.source.label')} help={t('setup.sourceHelp')}>
        <MusicSourceSelect />
      </SettingRow>
      <SettingRow
        topic={t('settings.music.player.label')}
        help={<p data-testid="music-player-hint">{t('settings.music.player.hint')}</p>}
        {...(settings.showMusicPlayer === false
          ? {
              status: (
                <span role="status" data-testid="music-player-off-note">
                  {t('settings.music.player.offNote')}
                </span>
              ),
            }
          : {})}
      >
        <Toggle
          label={t('settings.music.player.label')}
          checked={playerShown}
          onChange={(on) => void save({ showMusicPlayer: on })}
        />
      </SettingRow>

      <SongLibraryCard />
    </div>
  );
}
