import type { CSSProperties, ReactNode } from 'react';
import { effortRow, targetWatts } from '../../../../domain/effort';
import { ergTargetWatts } from '../../../../domain/erg';
import type { Player } from '../../../../domain/player';
import { positionOf, type Segment } from '../../../../domain/segments';
import { useT } from '../../../i18n';
import { translateContentText } from '../../content-text';
import { formatClock } from '../../format';
import type { TrainingView } from '../../view';
import type { TrainerHud } from '../ErgControls';
import { Fit } from './Fit';
import { riderColumns, riderLabels, zoneText, type HudV4Layout } from './model';
import { PositionIcon } from './PositionIcon';
import type { Charge } from './sprint';
import styles from './HudV4.module.css';

type TileId = 'time' | 'duet' | 'group' | 'next' | 'hold';
const TILE_CLASS = {
  time: 'time',
  duet: 'duo',
  group: 'group',
  next: 'next',
  hold: 'hold',
} as const;

/**
 * A tile of the HUD. The inner box is a size container: everything in it is sized from the tile
 * itself, so no text can grow out of it on any screen.
 */
export function Tile({
  id,
  testId,
  style,
  light,
  children,
}: {
  id: TileId;
  testId?: string;
  style?: CSSProperties;
  /** What shines behind the content (the sprint). */
  light?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={`${styles.tile} ${styles[TILE_CLASS[id]]}`}
      data-tile={id}
      data-testid={testId}
      style={style}
    >
      {light}
      <div className={styles.in}>{children}</div>
    </div>
  );
}

/**
 * The sprint (owner, H11): the Duet tile fills with the colour of the sprint like an armed power-up
 * and empties while it lasts. It never blinks; with reduced motion the light stands still.
 */
export function SprintLight({
  charge,
  reducedMotion,
}: {
  charge: Charge | null;
  reducedMotion: boolean;
}) {
  if (!charge) return null;
  const fill = !reducedMotion ? charge.fill : charge.state === 'on' ? 1 : 0;
  return (
    <span
      className={styles.charge}
      data-testid="sprint-light"
      data-state={charge.state}
      aria-hidden="true"
      style={{ '--arm': charge.color } as CSSProperties}
    >
      <i style={{ transform: `scaleY(${Math.round(fill * 1000) / 1000})` }} />
    </span>
  );
}

/** From here the clock is in the zone's colour: the block is about to end. */
export const LAST_SEC = 5;

/** The block's time left, as text. `short`: "Time left" where the tile has no room for more. */
export function Clock({
  view,
  paused,
  short = false,
}: {
  view: TrainingView;
  paused: boolean;
  short?: boolean;
}) {
  const t = useT();
  const clock = formatClock(view.remainingSec);
  const label = short ? 'training.duet.toEnd' : 'training.duet.timeLeft';
  return (
    <>
      <span className={styles.label} data-warn={paused || undefined}>
        {t(paused ? 'training.paused' : label)}
      </span>
      <div
        className={styles.clock}
        data-testid="block-timer-value"
        data-state={paused ? 'paused' : view.remainingSec <= LAST_SEC ? 'last' : undefined}
        style={{ '--len': clock.length } as CSSProperties}
      >
        {clock}
      </div>
    </>
  );
}

/** Ten dashes, as in a game; what is lit is what is left of the block. */
export function Rail({ view }: { view: TrainingView }) {
  const t = useT();
  const share = view.durationSec > 0 ? view.remainingSec / view.durationSec : 0;
  const pct = Math.min(100, Math.max(0, share * 100));
  return (
    <div
      className={styles.rail}
      role="progressbar"
      aria-label={t('training.timeLeft')}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
    >
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

export function TimeTile({ view, paused }: { view: TrainingView; paused: boolean }) {
  return (
    <Tile id="time" testId="block-timer">
      <Clock view={view} paused={paused} />
      <Rail view={view} />
    </Tile>
  );
}

export interface NextProps {
  next: Segment | undefined;
  color: string;
  trainer: TrainerHud | undefined;
  riderFtp: number | undefined;
  soloFtp: number | undefined;
}

/** The next block's watts: the trainer's target, else a rider alone's; null = none to show. */
function nextWatts({ next, trainer, riderFtp, soloFtp }: NextProps): {
  trainer: number | null;
  solo: number | null;
} {
  return {
    trainer:
      // The next FTP test block has no target: the trainer rides it on free resistance.
      next && trainer && riderFtp !== undefined && !next.freeTest
        ? ergTargetWatts({ ftp: riderFtp, ftpPct: next.ftpPctStart, biasPct: trainer.biasPct })
        : null,
    solo: next && soloFtp !== undefined ? targetWatts(soloFtp, next.ftpPctStart) : null,
  };
}

/** What comes next: how hard, how long, how fast, and seated or standing. */
export function NextTile(props: NextProps) {
  const t = useT();
  const { next, color } = props;
  const label = <span className={styles.label}>{t('training.hud.nextSection')}</span>;
  if (!next) {
    return (
      <Tile id="next" testId="next-block">
        {label}
        <div className={styles.nextMain}>
          <Fit text={t('training.finish')} className={styles.nextName} />
        </div>
      </Tile>
    );
  }
  const position = positionOf(next);
  const { trainer: trainerW, solo: soloW } = nextWatts(props);
  const w = t('training.watts');
  const effort = t(`effort.${effortRow(next.effortStart).labelKey}`);
  // The block's own name in the heading, unless the effort under it already says the same.
  const name = next.label ? translateContentText(next.label, 'label') : '';
  const named = name !== '' && (trainerW !== null || name !== effort);
  return (
    <Tile id="next" testId="next-block">
      {named ? (
        <span className={styles.label}>
          <span className={styles.nextSection} data-testid="next-section">
            {`${t('training.duet.next')} · ${name}`}
          </span>
        </span>
      ) : (
        label
      )}
      <div className={styles.nextMain} data-watts={trainerW !== null || undefined}>
        <b className={styles.nextBig} data-testid="next-main" style={{ color: zoneText(color) }}>
          {trainerW !== null ? `${trainerW} ${w}` : next.effortStart}
        </b>
        {trainerW === null && <Fit text={effort} className={styles.nextName} />}
        <PositionIcon position={position} />
      </div>
      <div className={styles.facts}>
        <span data-testid="next-duration">{formatClock(next.durationSec)}</span>
        {next.rpm !== undefined && (
          <span>
            <span data-testid="next-rpm">{next.rpm}</span> {t('training.hud.rpmUnit')}
          </span>
        )}
        {soloW !== null && <span data-testid="next-watts">{`${soloW} ${w}`}</span>}
        <span className={styles.factPos}>
          {t(position === 'standing' ? 'training.standing' : 'training.seated')}
        </span>
      </div>
    </Tile>
  );
}

/** The next block in one line (Focus, Pasek). `tight`: only what a narrow line has room for. */
export function NextLine({ tight = false, ...props }: NextProps & { tight?: boolean }) {
  const t = useT();
  const { next, color } = props;
  const label = <span className={styles.label}>{t('training.duet.next')}</span>;
  if (!next) {
    return (
      <div className={styles.nextLine} data-testid="next-block">
        {label}
        <span className={styles.lineText}>{t('training.finish')}</span>
      </div>
    );
  }
  const position = positionOf(next);
  const { trainer: trainerW, solo: soloW } = nextWatts(props);
  const w = t('training.watts');
  return (
    <div className={styles.nextLine} data-testid="next-block">
      {label}
      <b className={styles.lineBig} data-testid="next-main" style={{ color: zoneText(color) }}>
        {trainerW !== null ? `${trainerW} ${w}` : next.effortStart}
      </b>
      {!tight && (
        <span className={styles.lineName}>
          {t(`effort.${effortRow(next.effortStart).labelKey}`)}
        </span>
      )}
      {!tight && soloW !== null && (
        <span className={styles.lineText} data-testid="next-watts">{`${soloW} ${w}`}</span>
      )}
      {next.rpm !== undefined && !(tight && trainerW !== null) && (
        <span className={`${styles.lineText} ${styles.lineRpm}`}>
          <span data-testid="next-rpm">{next.rpm}</span> {t('training.hud.rpmUnit')}
        </span>
      )}
      <span className={styles.lineText} data-testid="next-duration">
        {formatClock(next.durationSec)}
      </span>
      <PositionIcon position={position} />
      <span className="sr-only">
        {t(position === 'standing' ? 'training.standing' : 'training.seated')}
      </span>
    </div>
  );
}

export function GroupTile({
  players,
  ftpPct,
  coming = false,
  layout,
  upright,
}: {
  players: readonly Player[];
  ftpPct: number;
  /** These are the watts of the next block: it starts in a moment. */
  coming?: boolean;
  layout: HudV4Layout;
  upright: boolean;
}) {
  const t = useT();
  const cols = riderColumns(players.length, layout, upright);
  const rows = Math.ceil(players.length / cols);
  const labels = riderLabels(players.map((p) => p.name));
  return (
    <Tile
      id="group"
      testId="players-list"
      style={
        {
          '--cols': cols,
          '--rows': rows,
          '--half-rows': Math.ceil(players.length / 2),
          '--count': players.length,
        } as CSSProperties
      }
    >
      <span className={styles.label}>
        {t(coming ? 'training.duet.groupNextW' : 'training.duet.groupW')}
      </span>
      <ul className={styles.riders}>
        {players.map((p, i) => (
          <li key={p.id}>
            <span className={styles.rdName}>{labels[i]}</span>
            {coming && (
              <i className={styles.rdNext} aria-hidden="true">
                ›
              </i>
            )}
            <b>
              {Number.isFinite(p.ftp) && p.ftp > 0 && Number.isFinite(ftpPct)
                ? targetWatts(p.ftp, ftpPct)
                : '—'}
            </b>
          </li>
        ))}
      </ul>
    </Tile>
  );
}
