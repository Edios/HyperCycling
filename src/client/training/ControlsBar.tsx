import type { EngineStatus } from '../../domain/session-engine';
import type { AxisMode } from './hud/axis';
import { useT } from '../i18n';
import styles from './ControlsBar.module.css';
import { Icon } from '../ui/Icon';

export interface ControlsBarProps {
  status: EngineStatus;
  muted: boolean;
  /** Fades the bar out (auto-hide). */
  hidden: boolean;
  hasPlayers: boolean;
  onPrev(): void;
  onToggle(): void;
  onNext(): void;
  onMute(): void;
  onFullscreen(): void;
  onPlayers(): void;
  /** Opens the exit dialog (end / leave / cancel). */
  onMenu(): void;
  quickOpen: boolean;
  onQuick(): void;
  /**
   * The block axis: the whole ride or following it (R9). A quiet icon here, hidden with the bar,
   * instead of a loud switch in the corner of the axis that the whole room saw (audit A7).
   */
  axisMode?: AxisMode;
  onAxis?(): void;
}

export function ControlsBar(p: ControlsBarProps) {
  const t = useT();
  const running = p.status === 'running' || p.status === 'countdown';
  // Buttons keep focus (dialogs give it back to them); Space is a global pause, see keyboard.ts.
  const click = (fn: () => void) => () => fn();
  const toggleLabel = running
    ? t('training.pause')
    : p.status === 'idle'
      ? t('training.start')
      : t('training.resume');
  return (
    <div
      data-testid="controls"
      data-hidden={p.hidden}
      className={`${styles.bar} ${p.hidden ? styles.hidden : ''}`}
      role="group"
      aria-label={t('training.controls')}
      inert={p.hidden}
    >
      <button
        type="button"
        className={styles.rare}
        aria-label={t('training.previous')}
        onClick={click(p.onPrev)}
      >
        <Icon name="prev" size="1em" />
      </button>
      <button
        type="button"
        aria-label={toggleLabel}
        className={styles.main}
        onClick={click(p.onToggle)}
      >
        <Icon name={running ? 'pause' : 'play'} size="1em" />
      </button>
      <button type="button" aria-label={t('training.nextBlock')} onClick={click(p.onNext)}>
        <Icon name="next" size="1em" />
      </button>
      <button
        type="button"
        aria-label={t('training.mute')}
        aria-pressed={p.muted}
        onClick={click(p.onMute)}
      >
        <Icon name={p.muted ? 'mute' : 'volume'} size="1em" />
      </button>
      {p.hasPlayers && (
        <button type="button" aria-label={t('training.players')} onClick={click(p.onPlayers)}>
          <Icon name="players" size="1em" />
        </button>
      )}
      {p.onAxis && p.axisMode && (
        <button
          type="button"
          data-testid="axis-mode"
          data-mode={p.axisMode}
          aria-label={`${t('training.axis.toggle')}: ${t(`training.axis.${p.axisMode}`)}`}
          title={t('training.axis.toggle')}
          aria-pressed={p.axisMode === 'follow'}
          // No focus on click: Space must keep pausing the ride, not press this again.
          onMouseDown={(e) => e.preventDefault()}
          onClick={click(p.onAxis)}
        >
          <Icon name={p.axisMode === 'follow' ? 'axisFollow' : 'axisFixed'} size="1em" />
        </button>
      )}
      <button
        type="button"
        className={styles.rare}
        aria-label={t('training.fullscreen')}
        onClick={click(p.onFullscreen)}
      >
        <Icon name="fullscreen" size="1em" />
      </button>
      <button
        type="button"
        aria-label={t('training.quickSettings')}
        title={t('training.quickSettings')}
        aria-pressed={p.quickOpen}
        onClick={click(p.onQuick)}
      >
        <Icon name="settings" size="1em" />
      </button>
      <button type="button" aria-label={t('training.menu')} onClick={click(p.onMenu)}>
        <Icon name="menu" size="1em" />
      </button>
    </div>
  );
}
