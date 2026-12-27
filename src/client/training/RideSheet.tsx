import { useEffect, useRef, type ReactNode } from 'react';
import type { EngineStatus } from '../../domain/session-engine';
import type { WorldSettingId, SessionConfig } from '../../domain/settings';
import { DevicesPanel } from '../devices/DevicesPanel';
import { useT, type MessageKey } from '../i18n';
import {
  AxisChoice,
  LayoutChoice,
  LiteChoice,
  PartTitle,
  SheetPart,
  SignalsChoice,
  WorldChoice,
} from '../setup/RideSheetParts';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Segmented } from '../ui/Segmented';
import { Toggle } from '../ui/Toggle';
import { useRestoreFocus } from '../ui/useRestoreFocus';
import { CoachVoiceSettings } from '../voice/CoachVoiceSettings';
import type { AxisMode } from './hud/axis';
import { OwnLayoutPick } from './hud/editor/OwnLayoutPick';
import type { DeviceLayouts } from './hud/v3/custom-layout';
import type { LayoutKind } from './overlay-layouts';
import styles from './RideSheet.module.css';

type Background = SessionConfig['background'];

/** The same three sheets, with the same names, as before the ride. */
export const RIDE_SHEETS = [
  { id: 'sound', icon: 'volume', labelKey: 'setup.sound' },
  { id: 'screen', icon: 'layout', labelKey: 'setup.screen' },
  { id: 'devices', icon: 'heart', labelKey: 'setup.devices' },
] as const;
export type RideSheetId = (typeof RIDE_SHEETS)[number]['id'];

const BACKGROUNDS: readonly { value: Background; labelKey: MessageKey }[] = [
  { value: 'basic', labelKey: 'setup.backgroundBasic' },
  { value: 'world', labelKey: 'setup.backgroundWorld' },
  { value: 'youtube', labelKey: 'setup.backgroundYoutube' },
];

/** Upright every sheet comes from the bottom edge, but for the bottom bar (see the styles). */
const PLACE: Record<string, 'middle' | 'left' | 'top'> = {
  cockpit: 'middle',
  focus: 'left',
  bottom: 'top',
};

export interface RideSheetProps {
  id: RideSheetId;
  onClose: () => void;
  /** The layout on screen: the sheet stands where its time and effort are not. */
  layout?: string;
  /**
   * On a phone or an upright tablet the sheet lies over the control bar: it carries Pause and Next
   * itself, so both stay one tap away.
   */
  ride?: { status: EngineStatus; onToggle: () => void; onNext: () => void } | undefined;
  children: ReactNode;
}

/** A panel at the edge of the ride, not a dialog: the ride goes on beside it. */
export function RideSheet({ id, onClose, layout = '', ride, children }: RideSheetProps) {
  const t = useT();
  useRestoreFocus();
  const body = useRef<HTMLDivElement>(null);
  // Start on the first control, not on Close: Space and arrows work at once.
  useEffect(() => {
    const first = body.current?.querySelector<HTMLElement>(
      'input[type="checkbox"]:not(:disabled), input:checked:not(:disabled), button:not(:disabled)',
    );
    first?.focus({ preventScroll: true });
  }, []);
  const title = t(RIDE_SHEETS.find((s) => s.id === id)!.labelKey);
  const running = ride?.status === 'running' || ride?.status === 'countdown';
  return (
    <section
      data-quick-settings=""
      data-place={PLACE[layout] ?? 'right'}
      className={styles.panel}
      role="region"
      aria-label={title}
      data-testid={`sheet-${id}`}
    >
      <header className={styles.head}>
        <h2>{title}</h2>
        {ride && (
          <>
            <button
              type="button"
              className={`${styles.iconButton} ${styles.main}`}
              aria-label={t(
                running
                  ? 'training.pause'
                  : ride.status === 'idle'
                    ? 'training.start'
                    : 'training.resume',
              )}
              onClick={ride.onToggle}
            >
              <Icon name={running ? 'pause' : 'play'} />
            </button>
            <button
              type="button"
              className={styles.iconButton}
              aria-label={t('training.nextBlock')}
              onClick={ride.onNext}
            >
              <Icon name="next" />
            </button>
          </>
        )}
        <button
          type="button"
          className={`${styles.iconButton} ${styles.close}`}
          aria-label={t('training.quickClose')}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </header>
      <div ref={body} className={styles.body}>
        {children}
      </div>
    </section>
  );
}

export interface SoundPartsProps {
  muted: boolean;
  onMuted: (on: boolean) => void;
  /** Only when the ride has music: the player on screen (YouTube's terms) and the next song. */
  music?: { player: boolean; onPlayer: (on: boolean) => void; onNextSong: () => void } | undefined;
  beeps: boolean;
  onBeeps: (on: boolean) => void;
  cues: boolean;
  onCues: (on: boolean) => void;
}

export function SoundParts(p: SoundPartsProps) {
  const t = useT();
  return (
    <>
      <SheetPart testId="part-mute">
        <Toggle label={t('training.muteAll')} checked={p.muted} onChange={p.onMuted} />
      </SheetPart>
      {p.music && (
        <SheetPart testId="part-music">
          <PartTitle>{t('musicSheet.title')}</PartTitle>
          <Button onClick={p.music.onNextSong}>{t('shortcuts.nextSong')}</Button>
          <Toggle
            label={t('music.player.toggle')}
            checked={p.music.player}
            onChange={p.music.onPlayer}
          />
          <p className={styles.hint} data-testid="ride-player-hint">
            {t('music.player.quickHint')}
          </p>
        </SheetPart>
      )}
      <SheetPart testId="part-voice">
        <CoachVoiceSettings />
      </SheetPart>
      <SheetPart testId="part-signals">
        <SignalsChoice beeps={p.beeps} onBeeps={p.onBeeps} cues={p.cues} onCues={p.onCues} />
      </SheetPart>
    </>
  );
}

export interface ScreenPartsProps {
  /** An Experience brings its own background: "Lite" stands in for the background and the world. */
  experience: boolean;
  layout: LayoutKind;
  layoutChoices: readonly LayoutKind[];
  onLayout: (l: LayoutKind) => void;
  /** Own layouts (R15) of this screen, and which one is on now (null: the layout above). */
  own?:
    | { layouts: DeviceLayouts; active: number | null; onPick: (index: number | null) => void }
    | undefined;
  /** Left out where a ride is always for one rider; a hint says why the switch is off. */
  riders?:
    { on: boolean; hint?: MessageKey | undefined; onChange: (on: boolean) => void } | undefined;
  axis: AxisMode;
  onAxis: (next: AxisMode) => void;
  background: Background;
  onBackground: (b: Background) => void;
  /** False when there is no link to play (none in the session, none recent). */
  youtubeAvailable: boolean;
  /** The 3D background failed in this ride: offered to try it again (after the notice is gone). */
  onRetryWorld?: (() => void) | undefined;
  world: WorldSettingId;
  onWorld: (w: WorldSettingId) => void;
  /** Left out where the browser has no full screen (an iPhone). */
  onFullscreen?: (() => void) | undefined;
}

export function ScreenParts(p: ScreenPartsProps) {
  const t = useT();
  return (
    <>
      <div>
        <LayoutChoice value={p.layout} layouts={p.layoutChoices} onChange={p.onLayout} />
        {p.own && p.own.layouts.slots.some((x) => x !== null) && (
          <div data-testid="quick-own-layout">
            <PartTitle>{t('hudEditor.use')}</PartTitle>
            <OwnLayoutPick
              layouts={{ ...p.own.layouts, active: p.own.active }}
              onChange={p.own.onPick}
            />
          </div>
        )}
      </div>
      {p.riders && (
        <div>
          <Toggle
            label={t('setup.riders')}
            checked={p.riders.on}
            onChange={p.riders.onChange}
            disabled={p.riders.hint !== undefined}
          />
          {p.riders.hint && (
            <p className={styles.hint} data-testid="layout-hint">
              {t(p.riders.hint)}
            </p>
          )}
        </div>
      )}
      <AxisChoice value={p.axis} onChange={p.onAxis} />
      {p.experience ? (
        <LiteChoice
          on={p.background === 'basic'}
          onChange={(on) => p.onBackground(on ? 'basic' : 'world')}
        />
      ) : (
        <div>
          <PartTitle>{t('setup.background')}</PartTitle>
          <Segmented
            label={t('setup.background')}
            value={p.background}
            options={BACKGROUNDS.map((b) => ({
              value: b.value,
              label: t(b.labelKey),
              disabled: b.value === 'youtube' && !p.youtubeAvailable && p.background !== 'youtube',
            }))}
            onChange={p.onBackground}
          />
          {!p.youtubeAvailable && p.background !== 'youtube' && (
            <p className={styles.hint} data-testid="ride-youtube-hint">
              {t('training.quickYoutubeNone')}
            </p>
          )}
        </div>
      )}
      {p.onRetryWorld && (
        <div data-testid="ride-world-failed">
          <p className={styles.hint}>{t('world.failedHint')}</p>
          <Button onClick={p.onRetryWorld}>{t('world.retryWorld')}</Button>
        </div>
      )}
      {!p.experience && p.background === 'world' && (
        <WorldChoice value={p.world} onChange={p.onWorld} />
      )}
      {p.onFullscreen && (
        <Button onClick={p.onFullscreen}>
          <Icon name="fullscreen" size={18} /> {t('training.fullscreen')}
        </Button>
      )}
    </>
  );
}

/** Connect a strap (any bike) or the trainer; nothing is disconnected in the middle of a ride. */
export function DeviceParts({
  trainerBike,
  showWatts,
  supported,
  ios,
}: {
  trainerBike: boolean;
  showWatts: boolean;
  supported: boolean;
  /** An iPhone or iPad: the panel itself says what to use there. */
  ios: boolean;
}) {
  const t = useT();
  return (
    <SheetPart testId="part-bike">
      <DevicesPanel
        variant="compact"
        showTrainer={trainerBike}
        showWatts={showWatts}
        canDisconnect={false}
      />
      {!supported && (trainerBike || !ios) && (
        <p className={styles.hint} data-testid="ride-no-bluetooth">
          {t(trainerBike ? 'setup.stopBrowser' : 'setup.noBluetooth')}
        </p>
      )}
    </SheetPart>
  );
}
