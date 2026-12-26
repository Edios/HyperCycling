import { useEffect, useLayoutEffect, useRef } from 'react';
import type { WorldSettingId, SessionConfig } from '../../domain/settings';
import { DevicesPanel } from '../devices/DevicesPanel';
import { useT, type MessageKey } from '../i18n';
import { layoutLabelKey } from '../setup/model';
import type { LayoutKind } from './overlay-layouts';
import { WORLD_CHOICES } from '../world/world-options';
import { Segmented } from '../ui/Segmented';
import { Toggle } from '../ui/Toggle';
import { useRestoreFocus } from '../ui/useRestoreFocus';
import styles from './QuickSettings.module.css';
import { Icon } from '../ui/Icon';
import { OwnLayoutPick } from './hud/editor/OwnLayoutPick';
import type { DeviceLayouts } from './hud/v3/custom-layout';

type Background = SessionConfig['background'];

const BACKGROUND_KEY: Record<Background, MessageKey> = {
  basic: 'setup.backgroundBasic',
  world: 'setup.backgroundWorld',
  youtube: 'setup.backgroundYoutube',
};

export interface QuickSettingsProps {
  background: Background;
  /** False when there is no link to play (none in the session, none recent). */
  youtubeAvailable: boolean;
  /** An Experience brings its own background: only the layout and "Lite" are offered. */
  experience?: boolean;
  /** A ride on a smart trainer: connect it here, or say that this browser cannot. */
  trainer?: 'connect' | 'unsupported';
  layout: LayoutKind;
  layoutChoices: readonly LayoutKind[];
  /** The "Show riders" switch: on / off, and whether it can be used (with the reason if not). */
  riders: boolean;
  ridersHint?: MessageKey | undefined;
  world: WorldSettingId;
  sounds: boolean;
  coach: boolean;
  /** The music player on screen (YouTube's terms); only offered when the ride has music. */
  musicPlayer?: boolean;
  onMusicPlayer?: (on: boolean) => void;
  /** The 3D background failed in this ride: offered to try it again (after the notice is gone). */
  onRetryWorld?: () => void;
  onBackground(b: Background): void;
  onLayout(l: LayoutKind): void;
  onRiders(on: boolean): void;
  onWorld(w: WorldSettingId): void;
  onSounds(on: boolean): void;
  onCoach(on: boolean): void;
  /** Own layouts (R15) of this screen; offered only once one is saved. */
  ownLayouts?: DeviceLayouts;
  /** Which own layout is on screen now (null: the layout above). */
  ownActive?: number | null;
  onOwnLayout?: (index: number | null) => void;
  onClose(): void;
}

/** Live settings during a ride. Nothing here touches the engine: time and state carry on. */
export function QuickSettings(p: QuickSettingsProps) {
  const t = useT();
  useRestoreFocus();
  // A body attribute (not body:has()) dims the HUD: no document-wide selector invalidation.
  useLayoutEffect(() => {
    document.body.dataset.quickOpen = '';
    return () => {
      delete document.body.dataset.quickOpen;
    };
  }, []);
  const panelRef = useRef<HTMLElement>(null);
  // Start on the first control (the background choice), not on Close: Space and arrows work at once.
  useEffect(() => {
    const first =
      panelRef.current?.querySelector<HTMLElement>('input:checked:not(:disabled)') ??
      panelRef.current?.querySelector<HTMLElement>('input:not(:disabled)');
    first?.focus();
  }, []);
  const backgrounds: Background[] = ['basic', 'world', 'youtube'];
  // The own layouts (R15), in both menus.
  const own =
    p.ownLayouts && p.onOwnLayout && p.ownLayouts.slots.some((x) => x !== null) ? (
      <div data-testid="quick-own-layout" style={{ display: 'contents' }}>
        <span className={styles.label} aria-hidden="true">
          {t('hudEditor.use')}
        </span>
        <OwnLayoutPick
          layouts={{ ...p.ownLayouts, active: p.ownActive ?? null }}
          onChange={p.onOwnLayout}
        />
      </div>
    ) : null;
  const devices =
    p.trainer === 'connect' ? (
      <DevicesPanel variant="compact" showTrainer showWatts canDisconnect={false} />
    ) : p.trainer === 'unsupported' ? (
      <p className={styles.hint} data-testid="quick-no-bluetooth">
        {t('setup.stopBrowser')}
      </p>
    ) : null;
  const screen = <>{own}</>;
  const player = p.onMusicPlayer ? (
    <>
      <Toggle
        label={t('music.player.toggle')}
        checked={p.musicPlayer ?? true}
        onChange={p.onMusicPlayer}
      />
      <p className={styles.hint} data-testid="quick-player-hint">
        {t('music.player.quickHint')}
      </p>
    </>
  ) : null;
  if (p.experience) {
    return (
      <section
        ref={panelRef}
        data-quick-settings=""
        className={styles.panel}
        role="region"
        aria-label={t('training.quickSettings')}
        data-testid="quick-settings"
      >
        <header className={styles.head}>
          <h2>{t('training.quickSettings')}</h2>
          <button
            type="button"
            className={styles.close}
            aria-label={t('training.quickClose')}
            onClick={p.onClose}
          >
            <Icon name="close" />
          </button>
        </header>
        {devices}
        <span className={styles.label} aria-hidden="true">
          {t('training.quickLayout')}
        </span>
        <div className={styles.layouts}>
          <Segmented
            label={t('training.quickLayout')}
            value={p.layout}
            options={p.layoutChoices.map((l) => ({ value: l, label: t(layoutLabelKey(l)) }))}
            onChange={p.onLayout}
          />
        </div>
        {screen}
        <Toggle
          label={t('experience.lite')}
          checked={p.background === 'basic'}
          onChange={(on) => p.onBackground(on ? 'basic' : 'world')}
        />
        <p className={styles.hint}>{t('experience.liteHint')}</p>
        {player}
        <p className={styles.hint}>{t('training.shortcutHint')}</p>
      </section>
    );
  }
  return (
    <section
      ref={panelRef}
      data-quick-settings=""
      className={styles.panel}
      role="region"
      aria-label={t('training.quickSettings')}
      data-testid="quick-settings"
    >
      <header className={styles.head}>
        <h2>{t('training.quickSettings')}</h2>
        <button
          type="button"
          className={styles.close}
          aria-label={t('training.quickClose')}
          onClick={p.onClose}
        >
          <Icon name="close" />
        </button>
      </header>
      {devices}
      <span className={styles.label} aria-hidden="true">
        {t('training.quickBackground')}
      </span>
      <Segmented
        label={t('training.quickBackground')}
        value={p.background}
        options={backgrounds.map((b) => ({
          value: b,
          label: t(BACKGROUND_KEY[b]),
          disabled: b === 'youtube' && !p.youtubeAvailable && p.background !== 'youtube',
          ...(b === 'youtube' && !p.youtubeAvailable
            ? { title: t('training.quickYoutubeNone') }
            : {}),
        }))}
        onChange={p.onBackground}
      />
      {p.onRetryWorld && (
        <p className={styles.hint} data-testid="quick-world-failed">
          {t('world.failedHint')}{' '}
          <button type="button" className={styles.retry} onClick={p.onRetryWorld}>
            {t('world.retryWorld')}
          </button>
        </p>
      )}
      {!p.youtubeAvailable && p.background !== 'youtube' && (
        <p className={styles.hint} data-testid="quick-youtube-hint">
          {t('training.quickYoutubeNone')}
        </p>
      )}
      <span className={styles.label} aria-hidden="true">
        {t('training.quickLayout')}
      </span>
      <div className={styles.layouts}>
        <Segmented
          label={t('training.quickLayout')}
          value={p.layout}
          options={p.layoutChoices.map((l) => ({ value: l, label: t(layoutLabelKey(l)) }))}
          onChange={p.onLayout}
        />
      </div>
      {screen}
      <Toggle
        label={t('setup.riders')}
        checked={p.riders}
        onChange={p.onRiders}
        disabled={p.ridersHint !== undefined}
      />
      {p.ridersHint && (
        <p className={styles.hint} data-testid="quick-riders-hint">
          {t(p.ridersHint)}
        </p>
      )}
      {p.background === 'world' && (
        <>
          <span className={styles.label} aria-hidden="true">
            {t('training.quickWorld')}
          </span>
          <Segmented
            label={t('training.quickWorld')}
            value={p.world}
            options={WORLD_CHOICES.map((w) => ({ value: w.value, label: t(w.labelKey) }))}
            onChange={p.onWorld}
          />
        </>
      )}
      <Toggle label={t('training.quickSounds')} checked={p.sounds} onChange={p.onSounds} />
      <Toggle label={t('training.quickCoach')} checked={p.coach} onChange={p.onCoach} />
      {player}
      <p className={styles.hint}>{t('training.quickRideOnly')}</p>
      <p className={styles.hint}>{t('training.shortcutHint')}</p>
    </section>
  );
}
