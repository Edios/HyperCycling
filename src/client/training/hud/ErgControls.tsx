import type { ErgStatus } from '../../devices/erg-driver';
import { useT, type MessageKey } from '../../i18n';
import { Icon } from '../../ui/Icon';
import styles from './ErgControls.module.css';

/** What the trainer-mode HUD needs about ERG. */
export interface TrainerHud {
  /** Live 3 s power, null without a signal. */
  watts: number | null;
  /** The block's target (with the bias), null when ERG does not set one. */
  targetW: number | null;
  /** Ring levels 0..10 (owner decision D13). */
  level: number;
  targetLevel: number;
  status: ErgStatus;
  enabled: boolean;
  biasPct: number;
  /** The rider's resistance (%) in an FTP test block; null or absent in every other block. */
  freePct?: number | null;
  /** Live score of the current block (% of time on target), null without data. */
  blockScore?: number | null;
  onToggle(): void;
  onNudge(steps: number): void;
  onRetry(): void;
}

const CHIP: Record<ErgStatus, MessageKey> = {
  idle: 'training.erg.idle',
  unsupported: 'training.erg.unsupported',
  manual: 'training.erg.manual',
  starting: 'training.erg.starting',
  erg: 'training.erg.on',
  resistance: 'training.erg.resistance',
  free: 'training.erg.free',
  paused: 'training.erg.paused',
  blocked: 'training.erg.blocked',
  ftpInvalid: 'training.erg.ftpInvalid',
};

/** The power target shown between − and +: the plan is 100 %, each nudge moves it by 5. */
export function ergTargetPct(biasPct: number): number {
  return Math.round(100 + (Number.isFinite(biasPct) ? biasPct : 0));
}

/**
 * The quiet trainer-mode marker (owner decision D13, variant A): one chip that says the mode and
 * switches ERG on and off, plus ±5 %. The only coloured outline is the chip while ERG holds.
 */
export function ErgControls({ hud }: { hud: TrainerHud }) {
  const t = useT();
  const { status, enabled, biasPct } = hud;
  const freePct = hud.freePct ?? null;
  const free = freePct !== null;
  const active =
    status === 'free' || status === 'erg' || status === 'resistance' || status === 'starting';
  const controls = status !== 'unsupported' && status !== 'blocked' && status !== 'ftpInvalid';
  // In an FTP test block there is no ERG to switch: only the rider's own resistance.
  const canToggle = controls && !free;
  const showSteps = controls && (enabled || free);
  const name = t(free ? 'training.erg.resistance' : 'training.hud.ergTarget');
  const easier = t(free ? 'training.erg.freeEasier' : 'training.erg.easier');
  const harder = t(free ? 'training.erg.freeHarder' : 'training.erg.harder');
  return (
    <div className={styles.row} data-testid="erg-controls" data-status={status}>
      <button
        type="button"
        className={`${styles.chip} ${active ? styles.on : ''}`}
        aria-pressed={enabled && !free}
        disabled={!canToggle}
        title={
          free
            ? t('training.erg.freeIntro')
            : t(enabled ? 'training.erg.turnOff' : 'training.erg.turnOn')
        }
        onClick={hud.onToggle}
        data-testid="erg-toggle"
      >
        <Icon name="bolt" size="1em" />
        <span>{t(CHIP[status])}</span>
      </button>
      {status === 'blocked' && (
        <button
          type="button"
          className={styles.small}
          onClick={hud.onRetry}
          data-testid="erg-retry"
        >
          {t('training.erg.retry')}
        </button>
      )}
      {showSteps && (
        // HUD v3: one unambiguous control, "⚡ Power target 100%" between − and +; the volume is
        // a separate button with a speaker in the controls bar.
        <div className={styles.target} role="group" aria-label={name} data-testid="erg-target">
          <button
            type="button"
            className={styles.step}
            aria-label={easier}
            title={easier}
            onClick={() => hud.onNudge(-1)}
            data-testid="erg-easier"
          >
            −
          </button>
          <span className={styles.value}>
            <Icon name="bolt" size="1em" />
            <span className={styles.valueLabel}>{name}</span>
            <b data-testid="erg-bias" data-bias={biasPct}>
              {t('training.erg.bias', { pct: freePct ?? ergTargetPct(biasPct) })}
            </b>
          </span>
          <button
            type="button"
            className={styles.step}
            aria-label={harder}
            title={harder}
            onClick={() => hud.onNudge(1)}
            data-testid="erg-harder"
          >
            +
          </button>
        </div>
      )}
    </div>
  );
}
