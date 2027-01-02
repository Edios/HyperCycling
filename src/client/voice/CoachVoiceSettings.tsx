import { useEffect, useRef, useState } from 'react';
import { resolveCoachVoice, type CoachVoiceSettings as Voice } from '../../domain/settings';
import { useSettings } from '../data/useSettings';
import { useLang, useT } from '../i18n';
import { useSave } from '../settings/save';
import settingsStyles from '../settings/Settings.module.css';
import { Button } from '../ui/Button';
import { Segmented } from '../ui/Segmented';
import { Toggle } from '../ui/Toggle';
import { dropOldVoiceCaches, loadLine, loadPack, packFor } from './files';
import { decodeVoice, playVoice, primeVoice, stopVoice, voiceReady } from './player';
import styles from './CoachVoiceSettings.module.css';

/** "Coach voice": on by default; its choices show while it is on. */
export function CoachVoiceSettings() {
  const t = useT();
  const [lang] = useLang();
  const save = useSave();
  const { settings } = useSettings();
  const voice = resolveCoachVoice(settings);
  const pack = packFor(lang, voice.voice);
  const [failed, setFailed] = useState(false);
  const wanted = useRef(0);
  /** The sample is heard now: in a ride the same player also says the coach's own lines. */
  const sampling = useRef(false);
  const set = (patch: Partial<Voice>): void => void save({ coachVoice: { ...voice, ...patch } });

  // Downloaded once the rider has set the voice on (and again for another voice or language), kept
  // for offline. By default it is on, but then nothing is downloaded before a ride starts.
  const chosen = settings.coachVoice?.on === true;
  useEffect(() => {
    if (!chosen) return undefined;
    let closed = false;
    void dropOldVoiceCaches();
    void loadPack(pack, undefined, () => closed);
    return () => {
      closed = true;
    };
  }, [chosen, pack]);
  // Another voice, off, or another screen: the sample ends.
  useEffect(
    () => () => {
      wanted.current++;
      if (sampling.current) stopVoice();
    },
    [voice.on, pack],
  );

  const listen = async (): Promise<void> => {
    const mine = ++wanted.current;
    setFailed(false);
    const ready = voiceReady(); // inside the press, before anything is awaited
    try {
      const buffer = await decodeVoice(await loadLine(pack, 'pre-attack-1'));
      const running = await ready;
      if (mine !== wanted.current) return;
      const over = (): void => {
        sampling.current = false;
      };
      sampling.current = running && playVoice(buffer, voice.volume, over);
      if (!sampling.current) setFailed(true);
    } catch {
      if (mine === wanted.current) setFailed(true);
    }
  };

  const pct = Math.round(voice.volume * 100);
  return (
    <div data-testid="coach-voice" className={styles.voice}>
      <Toggle
        label={t('settings.training.voice.title')}
        checked={voice.on}
        onChange={(on) => {
          set({ on });
          // Inside the press: in a ride an iPhone would otherwise keep the coach silent.
          if (on) primeVoice();
        }}
      />
      <p className={settingsStyles.note}>{t('settings.training.voice.hint')}</p>
      {voice.on && (
        <div className={settingsStyles.stack}>
          <div className={settingsStyles.field}>
            <span className={settingsStyles.fieldLabel}>{t('settings.training.voice.who')}</span>
            <Segmented
              label={t('settings.training.voice.who')}
              value={voice.voice}
              options={[
                { value: 'female', label: t('settings.training.voice.female') },
                { value: 'male', label: t('settings.training.voice.male') },
              ]}
              onChange={(v) => set({ voice: v })}
            />
          </div>
          <div className={settingsStyles.field}>
            <span className={settingsStyles.fieldLabel}>{t('settings.training.voice.level')}</span>
            <Segmented
              label={t('settings.training.voice.level')}
              value={voice.level}
              options={[
                { value: 'commands', label: t('settings.training.voice.commands') },
                { value: 'tips', label: t('settings.training.voice.tips') },
              ]}
              onChange={(level) => set({ level })}
            />
          </div>
          <div className={settingsStyles.field}>
            <label htmlFor="coach-voice-volume" className={settingsStyles.fieldLabel}>
              {t('settings.training.voice.volume')}
            </label>
            <div className={settingsStyles.sliderRow}>
              <input
                id="coach-voice-volume"
                type="range"
                min={10}
                max={100}
                step={10}
                value={pct}
                aria-valuetext={t('settings.training.effectsValue', { pct })}
                onChange={(e) => set({ volume: Number(e.target.value) / 100 })}
                className={settingsStyles.slider}
                style={{ '--fill': `${pct}%` } as React.CSSProperties}
              />
              <output htmlFor="coach-voice-volume" className={settingsStyles.sliderValue}>
                {t('settings.training.effectsValue', { pct })}
              </output>
            </div>
          </div>
          <Button className={styles.listen} onClick={() => void listen()}>
            {t('settings.training.voice.listen')}
          </Button>
          {failed && (
            <p role="alert" className={settingsStyles.note}>
              {t('settings.training.voice.failed')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
