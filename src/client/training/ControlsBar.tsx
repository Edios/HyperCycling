import type { EngineStatus } from '../../domain/session-engine';
import { useT } from '../i18n';
import { Icon, type IconName } from '../ui/Icon';
import styles from './ControlsBar.module.css';
import { RIDE_SHEETS, type RideSheetId } from './RideSheet';

export interface ControlsBarProps {
  status: EngineStatus;
  muted: boolean;
  /** Fades the bar out (auto-hide). */
  hidden: boolean;
  /** An open sheet lies over the bar and stands in for it: gone at once, not faded. */
  covered?: boolean;
  /** The open settings sheet, if any. */
  sheet: RideSheetId | null;
  onPrev(): void;
  onToggle(): void;
  onNext(): void;
  /** Opens a sheet, or closes it when it is the open one. */
  onSheet(id: RideSheetId): void;
  /** Opens the exit dialog (end / leave / cancel). */
  onEnd(): void;
}

/**
 * The ride itself (previous, pause, next), the three settings sheets of the setup, and the end.
 * Every button has its name under the icon; a choice lives in one sheet, never here as well.
 */
export function ControlsBar(p: ControlsBarProps) {
  const t = useT();
  const hidden = p.hidden || p.covered === true;
  const running = p.status === 'running' || p.status === 'countdown';
  // Buttons keep focus (dialogs give it back to them); Space is a global pause, see keyboard.ts.
  const inside = (icon: IconName, caption: string) => (
    <>
      <Icon name={icon} size="1em" />
      <span className={styles.caption}>{caption}</span>
    </>
  );
  const toggleLabel = running
    ? t('training.pause')
    : p.status === 'idle'
      ? t('training.start')
      : t('training.resume');
  return (
    <div
      data-testid="controls"
      data-hidden={hidden}
      className={`${styles.bar} ${hidden ? styles.hidden : ''} ${p.covered ? styles.covered : ''}`}
      role="group"
      aria-label={t('training.controls')}
      inert={hidden}
    >
      <button
        type="button"
        className={styles.rare}
        aria-label={t('training.previous')}
        onClick={() => p.onPrev()}
      >
        {inside('prev', t('training.previousShort'))}
      </button>
      <button
        type="button"
        aria-label={toggleLabel}
        className={styles.main}
        onClick={() => p.onToggle()}
      >
        {inside(running ? 'pause' : 'play', toggleLabel)}
      </button>
      <button type="button" aria-label={t('training.nextBlock')} onClick={() => p.onNext()}>
        {inside('next', t('training.nextShort'))}
      </button>
      {RIDE_SHEETS.map((s) => {
        const silent = s.id === 'sound' && p.muted;
        return (
          <button
            key={s.id}
            type="button"
            aria-label={silent ? t('training.soundMuted') : t(s.labelKey)}
            aria-expanded={p.sheet === s.id}
            onClick={() => p.onSheet(s.id)}
            data-testid={`ride-${s.id}`}
          >
            {inside(silent ? 'mute' : s.icon, t(s.labelKey))}
          </button>
        );
      })}
      <button type="button" aria-label={t('training.end')} onClick={() => p.onEnd()}>
        {inside('stop', t('training.endShort'))}
      </button>
    </div>
  );
}
