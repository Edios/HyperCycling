import type { CSSProperties, ReactNode } from 'react';
import { effortRow, targetWatts } from '../../../../domain/effort';
import { ergTargetWatts } from '../../../../domain/erg';
import type { Player } from '../../../../domain/player';
import { positionOf, type Segment } from '../../../../domain/segments';
import { useT } from '../../../i18n';
import { formatClock } from '../../format';
import type { TrainingView } from '../../view';
import { ErgControls, type TrainerHud } from '../ErgControls';
import { Timeline } from '../Timeline';
import { isGroupRide } from '../v3/model';
import type { HudV3Props } from '../v3/HudV3';
import { DuetTile } from './Duet';
import { Fit } from './Fit';
import {
  isBright,
  riderColumns,
  tileOpacity,
  zoneText,
  type Backdrop,
  type HudV4Layout,
} from './model';
import { DUET_HUD_OPTIONS, type DuetHudOptions } from './options';
import { PositionIcon } from './PositionIcon';
import styles from './HudV4.module.css';

export interface HudV4Props extends Omit<
  HudV3Props,
  'layout' | 'custom' | 'glass' | 'knobCommand' | 'rpmIsTarget'
> {
  layout: HudV4Layout;
  /** The scene or video behind the HUD; none on the plain background. */
  backdrop?: Backdrop;
  /** The ride stands still: the time tile says so. */
  paused?: boolean;
  /** FTP of the rider on the smart trainer, for the next block's watts. */
  riderFtp?: number;
  options?: DuetHudOptions;
}

type TileId = 'time' | 'duet' | 'group' | 'next';
const TILE_CLASS = { time: 'time', duet: 'duo', group: 'group', next: 'next' } as const;

/**
 * A tile of the HUD. The inner box is a size container: everything in it is sized from the tile
 * itself, so no text can grow out of it on any screen.
 */
function Tile({ id, testId, children }: { id: TileId; testId?: string; children: ReactNode }) {
  return (
    <div className={`${styles.tile} ${styles[TILE_CLASS[id]]}`} data-tile={id} data-testid={testId}>
      <div className={styles.in}>{children}</div>
    </div>
  );
}

/** From here the clock is in the zone's colour: the block is about to end. */
const LAST_SEC = 5;

function TimeTile({ view, paused }: { view: TrainingView; paused: boolean }) {
  const t = useT();
  const clock = formatClock(view.remainingSec);
  const share = view.durationSec > 0 ? view.remainingSec / view.durationSec : 0;
  const pct = Math.min(100, Math.max(0, share * 100));
  return (
    <Tile id="time" testId="block-timer">
      <span className={styles.label} data-warn={paused || undefined}>
        {t(paused ? 'training.paused' : 'training.duet.timeLeft')}
      </span>
      <div
        className={styles.clock}
        data-testid="block-timer-value"
        data-state={paused ? 'paused' : view.remainingSec <= LAST_SEC ? 'last' : undefined}
        style={{ '--len': clock.length } as CSSProperties}
      >
        {clock}
      </div>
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
    </Tile>
  );
}

/** What comes next: how hard, how long, how fast, and seated or standing. */
function NextTile({
  next,
  color,
  trainer,
  riderFtp,
  soloFtp,
}: {
  next: Segment | undefined;
  color: string;
  trainer: TrainerHud | undefined;
  riderFtp: number | undefined;
  soloFtp: number | undefined;
}) {
  const t = useT();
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
  const trainerW =
    trainer && riderFtp !== undefined
      ? ergTargetWatts({ ftp: riderFtp, ftpPct: next.ftpPctStart, biasPct: trainer.biasPct })
      : null;
  const w = t('training.watts');
  return (
    <Tile id="next" testId="next-block">
      {label}
      <div className={styles.nextMain} data-watts={trainerW !== null || undefined}>
        <b className={styles.nextBig} data-testid="next-main" style={{ color: zoneText(color) }}>
          {trainerW !== null ? `${trainerW} ${w}` : next.effortStart}
        </b>
        {trainerW === null && (
          <Fit
            text={t(`effort.${effortRow(next.effortStart).labelKey}`)}
            className={styles.nextName}
          />
        )}
        <PositionIcon position={position} />
      </div>
      <div className={styles.facts}>
        <span data-testid="next-duration">{formatClock(next.durationSec)}</span>
        {next.rpm !== undefined && (
          <span>
            <span data-testid="next-rpm">{next.rpm}</span> {t('training.hud.rpmUnit')}
          </span>
        )}
        {soloFtp !== undefined && (
          <span data-testid="next-watts">{`${targetWatts(soloFtp, next.ftpPctStart)} ${w}`}</span>
        )}
        <span className={styles.factPos}>
          {t(position === 'standing' ? 'training.standing' : 'training.seated')}
        </span>
      </div>
    </Tile>
  );
}

function GroupTile({
  players,
  ftpPct,
  layout,
}: {
  players: readonly Player[];
  ftpPct: number;
  layout: HudV4Layout;
}) {
  const t = useT();
  const cols = riderColumns(players.length, layout);
  const rows = Math.ceil(players.length / cols);
  return (
    <Tile id="group" testId="players-list">
      <span className={styles.label}>{t('training.duet.groupW')}</span>
      <ul
        className={styles.riders}
        style={
          {
            '--cols': cols,
            '--rows': rows,
            '--half-rows': Math.ceil(players.length / 2),
          } as CSSProperties
        }
      >
        {players.map((p) => (
          <li key={p.id}>
            <span className={styles.rdName}>{p.name}</span>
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

const hasFtp = (p: Player | undefined): p is Player =>
  p !== undefined && Number.isFinite(p.ftp) && p.ftp > 0;

/**
 * The new ride HUD (redesign V3, round 3; flag `tabliczka`): tiles from the approved mock-up with
 * effort and cadence in one of them. It draws Klasyczny on a wide screen and on a phone either way
 * round; the other layouts still come from HUD v3. Sizes are the mock-up's pixels times `--q`,
 * which follows the HUD's own box, and are capped by the tile they are in.
 */
export function HudV4({
  layout,
  withPlayers,
  view,
  segments,
  players,
  showsWatts,
  hideRpmTile,
  reducedMotion,
  workoutName,
  controls,
  coach,
  live,
  trainer,
  chip,
  axisMode = 'fixed',
  ghost,
  cadenceSong,
  backdrop,
  paused = false,
  riderFtp,
  options = DUET_HUD_OPTIONS,
}: HudV4Props) {
  const t = useT();
  const group = isGroupRide(players, withPlayers);
  const portrait = layout === 'portrait';
  const solo = players.length === 1 ? players[0] : undefined;
  const soloFtp = showsWatts && !trainer && hasFtp(solo) ? solo.ftp : undefined;
  const total = segments.reduce((sum, s) => sum + s.durationSec, 0);
  const elapsed = Math.min(Math.max(view.elapsedSec, 0), total);
  const style = {
    '--zone-text': zoneText(view.color),
    '--tile-opacity': `${backdrop ? tileOpacity(backdrop) : 100}%`,
    '--riders': group ? players.length : 0,
    '--rider-rows': group ? Math.ceil(players.length / riderColumns(players.length, layout)) : 0,
  } as CSSProperties;
  return (
    <div
      className={styles.root}
      data-testid={portrait ? 'layout-portrait' : group ? 'layout-players' : 'layout-solo'}
      data-hud="v4"
      data-layout={layout}
      data-material={backdrop ? 'glass' : 'solid'}
      data-bright={(backdrop && isBright(backdrop)) || undefined}
      data-players={group}
      data-crowd={(group && players.length > 3) || undefined}
      data-full={(group && players.length > 10) || undefined}
      data-paused={paused || undefined}
      data-trainer={trainer ? 'true' : undefined}
      style={style}
    >
      <div className={styles.lay}>
        {portrait && chip && <div className={styles.chipRow}>{chip}</div>}
        <TimeTile view={view} paused={paused} />
        <Tile id="duet" testId="effort-group">
          <DuetTile
            view={view}
            {...(live ? { live } : {})}
            {...(trainer ? { trainer } : {})}
            {...(soloFtp !== undefined ? { soloTargetW: targetWatts(soloFtp, view.ftpPct) } : {})}
            hideCadence={hideRpmTile}
            reducedMotion={reducedMotion}
            {...(cadenceSong ? { getSong: cadenceSong } : {})}
            options={options}
          />
        </Tile>
        {group && <GroupTile players={players} ftpPct={view.ftpPct} layout={layout} />}
        <NextTile
          next={view.next}
          color={view.nextColor}
          trainer={trainer}
          riderFtp={riderFtp}
          soloFtp={soloFtp}
        />
        {/* One strip above the axis: the ride's caption, the coach's cue or the woken controls. */}
        <div className={styles.slot}>
          <div className={styles.coach} data-testid="coach-slot">
            {coach}
          </div>
          {!portrait && chip && <div className={styles.chip}>{chip}</div>}
          <div className={styles.slotMain}>
            <div className={styles.caption} data-testid="ride-caption">
              {!portrait && <b className={styles.title}>{workoutName}</b>}
              <span data-testid="block-counter">
                {t('training.blockOf', { n: view.index + 1, total: segments.length })}
              </span>
              <span className={styles.elapsed}>
                {t('training.elapsedOf', {
                  elapsed: formatClock(Math.floor(elapsed)),
                  total: formatClock(total),
                })}
              </span>
              <strong>{t('training.remaining', { time: formatClock(total - elapsed) })}</strong>
            </div>
            <div className={styles.controls}>
              {controls}
              {trainer && (
                <div className={styles.erg}>
                  <ErgControls hud={trainer} />
                </div>
              )}
            </div>
          </div>
        </div>
        <div className={styles.axis}>
          <Timeline
            segments={segments}
            elapsedSec={view.elapsedSec}
            mode={axisMode}
            caption={false}
            levels
            {...(ghost ? { ghost } : {})}
            className={styles.timeline}
          />
        </div>
      </div>
    </div>
  );
}
