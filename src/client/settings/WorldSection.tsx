import { useRef, useState } from 'react';
import { useSettings } from '../data/useSettings';
import { useT } from '../i18n';
import { editMemories } from '../setup/ride-memory';
import { Segmented } from '../ui/Segmented';
import { flagEnabled } from '../world/flags';
import { WORLD_CHOICES } from '../world/world-options';
import { useSave } from './save';
import styles from './Settings.module.css';

/** The 3D world behind the ride: which one, how sharp and how lively. */
export function WorldSection() {
  const t = useT();
  const save = useSave();
  const { settings } = useSettings();
  const [newHud] = useState(() => flagEnabled('tabliczka'));

  // The slider moves smoothly on a local value; writes are queued so the last one always wins.
  const [draft, setDraft] = useState<number | undefined>();
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pct = Math.round((draft ?? settings.effectsIntensity) * 100);
  const setEffects = (value: number): void => {
    setDraft(value);
    queue.current = queue.current
      .then(() => save({ effectsIntensity: value / 100 }))
      .then(() => setDraft((d) => (d === value ? undefined : d)));
  };

  return (
    <div className={styles.stack}>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t('settings.training.worldScene')}</span>
        <Segmented
          label={t('settings.training.worldScene')}
          value={settings.worldScene}
          options={WORLD_CHOICES.map((w) => ({ value: w.value, label: t(w.labelKey) }))}
          onChange={(worldScene) =>
            void save({
              worldScene,
              rideMemory: editMemories(settings.rideMemory, (r) => delete r.world),
            })
          }
        />
      </div>

      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t('settings.training.quality')}</span>
        <Segmented
          label={t('settings.training.quality')}
          value={settings.worldQuality}
          options={[
            { value: 'high', label: t('settings.training.qualityHigh') },
            { value: 'low', label: t('settings.training.qualityLow') },
            { value: 'auto', label: t('settings.training.qualityAuto') },
          ]}
          onChange={(worldQuality) => void save({ worldQuality, worldQualityPicked: true })}
        />
        <span className={styles.note}>{t('settings.training.qualityHint')}</span>
      </div>

      <div className={styles.field}>
        <label htmlFor="effects-intensity" className={styles.fieldLabel}>
          {t('settings.training.effects')}
        </label>
        <div className={styles.sliderRow}>
          <input
            id="effects-intensity"
            type="range"
            min={0}
            max={100}
            step={5}
            value={pct}
            aria-valuetext={t('settings.training.effectsValue', { pct })}
            onChange={(e) => setEffects(Number(e.target.value))}
            className={styles.slider}
            style={{ '--fill': `${pct}%` } as React.CSSProperties}
          />
          <output htmlFor="effects-intensity" className={styles.sliderValue}>
            {t('settings.training.effectsValue', { pct })}
          </output>
        </div>
      </div>

      {/* The new ride screen is always dark: the theme is for the old one's plain tiles. */}
      {!newHud && (
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{t('settings.general.theme')}</span>
          <Segmented
            label={t('settings.general.theme')}
            value={settings.basicTheme}
            options={[
              { value: 'dark', label: t('settings.general.dark') },
              { value: 'light', label: t('settings.general.light') },
            ]}
            onChange={(basicTheme) => void save({ basicTheme })}
          />
          <span className={styles.note}>{t('settings.general.themeHint')}</span>
        </div>
      )}
    </div>
  );
}
