import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSettings } from '../data/useSettings';
import { useT, type MessageKey } from '../i18n';
import { Segmented } from '../ui/Segmented';
import { effectiveHud, layoutOptions, type Background } from '../setup/model';
import { defaultLayout, pickedLayout } from '../training/overlay-layouts';
import { usePhoneShape } from '../training/usePhoneShape';
import { AXIS_PHONE_QUERY, defaultAxisMode } from '../training/hud/axis';
import { useRideDefaults } from './useRideDefaults';
import { useSave } from './save';
import { Button } from '../ui/Button';
import { useMediaQuery } from '../training/useMediaQuery';
import { OwnLayoutPick } from '../training/hud/editor/OwnLayoutPick';
import { HUD_LAYOUT_EDITOR } from '../training/hud/editor/flag';
import {
  deviceClassOf,
  loadHudLayouts,
  saveHudLayouts,
  setActive,
} from '../training/hud/v3/custom-layout';
import styles from './Settings.module.css';

const BACKGROUNDS: readonly { value: Background; labelKey: MessageKey }[] = [
  { value: 'basic', labelKey: 'setup.backgroundBasic' },
  { value: 'world', labelKey: 'setup.backgroundWorld' },
  { value: 'youtube', labelKey: 'setup.backgroundYoutube' },
];

/** What a ride opens with: the layout, the block axis and the background. */
export function TrainingSection() {
  const t = useT();
  const save = useSave();
  const { settings } = useSettings();
  // Own HUD layouts (R15) live on the device, per screen kind, not in the synced settings.
  const navigate = useNavigate();
  const portraitPhone = useMediaQuery('(max-width: 760px) and (orientation: portrait)');
  const phoneScreen = useMediaQuery('(max-width: 760px), (max-height: 500px)');
  const hudDevice = deviceClassOf(portraitPhone, phoneScreen);
  const [hudLayouts, setHudLayouts] = useState(loadHudLayouts);
  const pickOwn = (index: number | null): void => {
    if (!hudDevice) return;
    const next = setActive(hudLayouts, hudDevice, index);
    saveHudLayouts(next);
    setHudLayouts(next);
  };
  const { last, newHud, saveDefaults } = useRideDefaults();
  const hasPlayers = last.playerIds.length > 0;
  // The new HUD opens a group in Kokpit on Basic too (H28).
  const group = newHud && last.playerIds.length > 1;
  // A saved Solo means "riders panel off"; any other saved layout shows riders when there are any.
  const ridersWanted = last.showRiders ?? last.hud !== 'solo';

  const phoneShape = usePhoneShape();
  const setBackground = (background: Background): void => {
    const picked = pickedLayout(last.hud, background, false, group);
    const hud = effectiveHud(background, picked, hasPlayers, ridersWanted, group);
    saveDefaults({ background, hud });
  };

  const layout =
    pickedLayout(last.hud, last.background, false, group) ??
    defaultLayout(last.background, false, group, phoneShape);
  // The same setting as before the ride and on the ride's control bar.
  const axisPhone = useMediaQuery(AXIS_PHONE_QUERY);
  const axisMode =
    settings.axisMode ?? (newHud && layout === 'bottom' ? 'follow' : defaultAxisMode(axisPhone));

  return (
    <div className={styles.stack}>
      <p className={styles.note}>{t('settings.training.defaultsHint')}</p>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t('settings.training.hud')}</span>
        <Segmented
          label={t('settings.training.hud')}
          value={layout}
          options={layoutOptions(last.background).map((o) => ({
            value: o.value,
            label: t(o.labelKey),
          }))}
          onChange={(kind) => {
            const hud = effectiveHud(last.background, kind, hasPlayers, ridersWanted, group);
            saveDefaults({ hud });
          }}
        />
      </div>
      {HUD_LAYOUT_EDITOR && (
        <div className={styles.field} data-testid="settings-hud-own">
          <span className={styles.fieldLabel}>{t('hudEditor.use')}</span>
          {hudDevice ? (
            <>
              {hudLayouts[hudDevice].slots.some((x) => x !== null) && (
                <OwnLayoutPick layouts={hudLayouts[hudDevice]} onChange={pickOwn} />
              )}
              <span className={styles.note}>{t('hudEditor.openHint')}</span>
              <div>
                <Button onClick={() => void navigate('/hud-editor')} data-testid="hud-editor-open">
                  {t('hudEditor.open')}
                </Button>
              </div>
            </>
          ) : (
            <span className={styles.note}>{t('hudEditor.openPortrait')}</span>
          )}
        </div>
      )}
      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t('setup.axis')}</span>
        <Segmented
          label={t('setup.axis')}
          value={axisMode}
          options={[
            { value: 'follow', label: t('setup.axisFollow') },
            { value: 'fixed', label: t('setup.axisWhole') },
          ]}
          onChange={(next) => void save({ axisMode: next })}
        />
      </div>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t('settings.training.background')}</span>
        <Segmented
          label={t('settings.training.background')}
          value={last.background}
          options={BACKGROUNDS.map((b) => ({ value: b.value, label: t(b.labelKey) }))}
          onChange={setBackground}
        />
      </div>
    </div>
  );
}
