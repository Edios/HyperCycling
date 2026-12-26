import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { SessionConfig } from '../../domain/settings';
import { bikeOf } from '../../domain/bike';
import { useSettings } from '../data/useSettings';
import { useDeviceStore, useDevicesState } from '../devices/useDevices';
import { asSessionConfig, editMemories, rememberedRide } from '../setup/ride-memory';
import { useT, type MessageKey } from '../i18n';
import { flagEnabled } from '../world/flags';
import { WORLD_CHOICES } from '../world/world-options';
import { Segmented } from '../ui/Segmented';
import { readIntroPref, writeIntroPref, type IntroPref } from '../brand/intro-policy';
import { Toggle } from '../ui/Toggle';
import { effectiveHud, layoutOptions, type Background } from '../setup/model';
import { defaultLayout, pickedLayout, pickMark } from '../training/overlay-layouts';
import { usePhoneShape } from '../training/usePhoneShape';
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

const FALLBACK_SESSION: SessionConfig = {
  background: 'basic',
  hud: 'solo',
  playerIds: [],
  music: true,
};

const BACKGROUNDS: readonly { value: Background; labelKey: MessageKey }[] = [
  { value: 'basic', labelKey: 'setup.backgroundBasic' },
  { value: 'world', labelKey: 'setup.backgroundWorld' },
  { value: 'youtube', labelKey: 'setup.backgroundYoutube' },
];

export function TrainingSection() {
  const t = useT();
  const save = useSave();
  const { settings } = useSettings();
  // The intro choice is read before the first paint, so it lives in localStorage, not Settings.
  const [introPref, setIntroPref] = useState<IntroPref>(readIntroPref);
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
  // The defaults shown are what the current bike opens with; a connected trainer is the bike, as on
  // the setup screen.
  const devices = useDevicesState(useDeviceStore());
  const bike = devices.trainer.status === 'connected' ? 'smart' : bikeOf(settings);
  const last = asSessionConfig(rememberedRide(settings, bike) ?? FALLBACK_SESSION);
  /** A default changed here is the newest choice: every bike's remembered ride takes it. */
  const saveDefaults = (patch: Partial<SessionConfig>): void => {
    const memories = editMemories(settings.rideMemory, (ride) => Object.assign(ride, patch));
    void save({
      lastSession: { ...last, ...patch },
      ...(memories ? { rideMemory: memories } : {}),
    });
  };
  const hasPlayers = last.playerIds.length > 0;
  // The new HUD opens a group in Kokpit on Basic too (H28).
  const [newHud] = useState(() => flagEnabled('tabliczka'));
  const group = newHud && last.playerIds.length > 1;
  // A saved Solo means "riders panel off"; any other saved layout shows riders when there are any.
  const ridersWanted = last.showRiders ?? last.hud !== 'solo';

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

  const phoneShape = usePhoneShape();
  const setBackground = (background: Background): void => {
    const picked = pickedLayout(last, background, false, group);
    const hud = effectiveHud(background, picked, hasPlayers, ridersWanted, group);
    saveDefaults({ background, hud, ...pickMark(picked === undefined ? 'solo' : hud) });
  };

  return (
    <div className={styles.stack}>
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

      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t('settings.training.introPref')}</span>
        <Segmented
          label={t('settings.training.introPref')}
          value={introPref}
          options={[
            { value: 'always', label: t('settings.training.introAlways') },
            { value: 'rare', label: t('settings.training.introRare') },
            { value: 'never', label: t('settings.training.introNever') },
          ]}
          onChange={(pref: IntroPref) => {
            writeIntroPref(pref);
            setIntroPref(pref);
          }}
        />
        <span className={styles.note}>{t('settings.training.introHint')}</span>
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
          onChange={(worldQuality) => void save({ worldQuality })}
        />
        <span className={styles.note}>{t('settings.training.qualityHint')}</span>
      </div>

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

      <div className={styles.defaults}>
        <h3 className={styles.subTitle}>{t('settings.training.defaultsTitle')}</h3>
        <p className={styles.note}>{t('settings.training.defaultsHint')}</p>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{t('settings.training.background')}</span>
          <Segmented
            label={t('settings.training.background')}
            value={last.background}
            options={BACKGROUNDS.map((b) => ({ value: b.value, label: t(b.labelKey) }))}
            onChange={setBackground}
          />
        </div>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{t('settings.training.hud')}</span>
          <Segmented
            label={t('settings.training.hud')}
            value={
              pickedLayout(last, last.background, false, group) ??
              defaultLayout(last.background, false, group, phoneShape)
            }
            options={layoutOptions(last.background).map((o) => ({
              value: o.value,
              label: t(o.labelKey),
            }))}
            onChange={(kind) => {
              const hud = effectiveHud(last.background, kind, hasPlayers, ridersWanted, group);
              saveDefaults({ hud, ...pickMark(hud) });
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
                  <Button
                    onClick={() => void navigate('/hud-editor')}
                    data-testid="hud-editor-open"
                  >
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
          <Toggle
            label={t('settings.training.music')}
            checked={last.music}
            onChange={(music) => saveDefaults({ music })}
          />
          <span className={styles.note}>{t('settings.training.musicHint')}</span>
        </div>
      </div>
    </div>
  );
}
