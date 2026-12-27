import { useSettings } from '../data/useSettings';
import { useT } from '../i18n';
import { editMemories } from '../setup/ride-memory';
import { Toggle } from '../ui/Toggle';
import { CoachVoiceSettings } from '../voice/CoachVoiceSettings';
import { useSave } from './save';
import styles from './Settings.module.css';

/** Beeps before a block change and the coach's calls on screen. */
export function SoundSection() {
  const t = useT();
  const save = useSave();
  const { settings } = useSettings();
  return (
    <div className={styles.toggles}>
      <Toggle
        label={t('settings.training.sounds')}
        checked={settings.sounds}
        onChange={(sounds) =>
          void save({
            sounds,
            rideMemory: editMemories(settings.rideMemory, (r) => delete r.sounds),
          })
        }
      />
      <Toggle
        label={t('settings.training.coach')}
        checked={settings.coach}
        onChange={(coach) =>
          void save({
            coach,
            rideMemory: editMemories(settings.rideMemory, (r) => delete r.coach),
          })
        }
      />
      <CoachVoiceSettings />
    </div>
  );
}
