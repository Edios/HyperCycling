import { useState, type CSSProperties } from 'react';
import { EffortRing } from '../../../brand';
import { useT, type MessageKey } from '../../../i18n';
import { Icon } from '../../../ui/Icon';
import { effortRow, targetWatts, type EffortLevel } from '../../../../domain/effort';
import type { ResistanceCommand } from '../../../../domain/coach';
import { targetBand } from '../../../../domain/execution';
import type { Player } from '../../../../domain/player';
import { positionOf, type Segment } from '../../../../domain/segments';
import { translateContentText } from '../../content-text';
import { formatClock } from '../../format';
import type { LiveMeasures } from '../../live-measures';
import type { TrainingView } from '../../view';
import { ErgControls, type TrainerHud } from '../ErgControls';
import { HrTarget } from '../HrTarget';
import { HandsNow } from '../HandsNow';
import { PositionBadge } from '../PositionBadge';
import { RangeBar } from '../RangeBar';
import type { SongBeat } from '../../../../domain/cadence-pulse';
import { CadenceRing } from './CadenceRing';
import { RhythmLine } from './RhythmLine';
import { hrZoneCells, litDashes, railDashes, rangeState, type HudV3Layout } from './model';
import styles from './HudV3.module.css';

const COMMAND_KEYS: Record<ResistanceCommand, MessageKey> = {
  add: 'training.resistanceAdd',
  ease: 'training.resistanceEase',
  hold: 'training.resistanceHold',
};

const dash = '—';

/** A zone's size from "Dostosuj ekran" (S 0.82, M 1, L 1.2): its own --k for type and ring. */
function kStyle(k: number): CSSProperties {
  return { '--k': k } as CSSProperties;
}

function level(effort: number): EffortLevel {
  return Math.min(10, Math.max(1, Math.round(Number.isFinite(effort) ? effort : 1))) as EffortLevel;
}

/* ------------------------------------------------------------------ 1 · training data */

export interface PowerZoneProps {
  view: TrainingView;
  trainer?: TrainerHud;
  live?: LiveMeasures;
  showsWatts: boolean;
  /** One rider on a bike with watts: their target under the name. */
  soloTargetW?: number;
  /** Knob bikes: what to do with the knob now. */
  knobCommand: boolean;
  /**
   * The HR target chip: the rider's own zone, so not on a screen the group shares (audit A6).
   * Default on.
   */
  hrTarget?: boolean;
  /** Whose HR target it is. */
  rider?: Player;
  motion: boolean;
  glass: boolean;
  /** Size scale (Dostosuj ekran / Focus). */
  k?: number;
}

/**
 * The knob command (audit A1): the thing to do with the resistance knob now, big (twice a chip),
 * flashing once when it changes - at every new step - unless motion is reduced.
 */
function KnobCommand({
  command,
  view,
  motion,
}: {
  command: ResistanceCommand;
  view: TrainingView;
  motion: boolean;
}) {
  const t = useT();
  return (
    <span
      key={`${command}-${view.index}-${view.stepIndex}`}
      className={`${styles.cmd}${motion ? ` ${styles.cmdFlash}` : ''}`}
      data-testid="resistance-command"
      data-command={command}
      role="status"
    >
      {t(COMMAND_KEYS[command])}
    </span>
  );
}

/**
 * Zone 1, the hero: the ring with the effort (1-10) or, with a smart trainer, the live power. With
 * ERG the power axis shows where the watts are against the block's target band. Under it the
 * position (it blinks before a change), the HR target and the ERG controls.
 */
export function PowerZone({
  view,
  trainer,
  live,
  showsWatts,
  soloTargetW,
  knobCommand,
  hrTarget = true,
  rider,
  motion,
  glass,
  k = 1,
}: PowerZoneProps) {
  const t = useT();
  const [showPct, setShowPct] = useState(false);
  const label = t(`effort.${view.labelKey}`);
  const pct = t('training.ftpApprox', { pct: Math.round(view.ftpPct) });
  const pctOnTap = showsWatts && !trainer;
  const name = trainer
    ? [label, trainer.targetW !== null ? t('training.erg.target', { watts: trainer.targetW }) : '']
        .filter(Boolean)
        .join(' · ')
    : [
        label,
        showsWatts && soloTargetW !== undefined
          ? t('training.erg.target', { watts: soloTargetW })
          : t('training.hud.effortOf', { effort: Math.round(view.effort) }),
        pctOnTap && showPct ? pct : '',
      ]
        .filter(Boolean)
        .join(' · ');
  const outline = glass ? '#8a93a3' : '#4a556b';
  const band = trainer && trainer.targetW !== null ? targetBand(trainer.targetW) : undefined;
  const meterPower = live?.power;
  const resistanceCommand = knobCommand ? view.resistanceCommand : null;
  return (
    <div
      className={`${styles.pn} ${styles.zoned} ${styles.zPower}`}
      data-zone="power"
      style={kStyle(k)}
      data-g="W"
      data-testid="effort-group"
      data-trainer={trainer ? 'true' : undefined}
    >
      <div className={styles.rgbox} data-testid="effort-value" data-variant="v3">
        <div className={styles.rg} data-testid="effort-ring-box">
          <EffortRing
            effort={trainer ? trainer.level : view.effort}
            size="100%"
            outline={outline}
            numColor="var(--zt)"
            numberTestId={trainer ? 'trainer-power' : 'effort-value-number'}
            motion={motion}
            {...(trainer
              ? {
                  text: trainer.watts === null ? dash : String(trainer.watts),
                  ...(trainer.targetLevel > 0 ? { marker: trainer.targetLevel } : {}),
                }
              : {})}
          />
          <span className={styles.rw} data-testid="effort-ring-word">
            {trainer ? (
              <>
                <Icon name="bolt" size="1.1em" /> {t('training.watts')}
              </>
            ) : (
              t('training.effort')
            )}
          </span>
        </div>
      </div>
      {/* Not a focusable button: during a ride Space starts and pauses, it must not land here. */}
      <div
        data-testid="effort-name"
        data-pct={pctOnTap ? (showPct ? 'shown' : 'hidden') : undefined}
        title={
          trainer
            ? t('training.erg.effortShort', { label, effort: Math.round(view.effort) })
            : pctOnTap
              ? `${pct}. ${t('training.ftpHint')}`
              : undefined
        }
        onClick={pctOnTap ? () => setShowPct((v) => !v) : undefined}
        className={`${styles.ename}${pctOnTap ? ` ${styles.tap}` : ''}`}
      >
        {name}
        {pctOnTap && !showPct && <span className="sr-only"> · {pct}</span>}
      </div>
      {band && trainer && trainer.watts !== null && (
        <div className={styles.pwr} data-testid="power-axis">
          <RangeBar
            value={trainer.watts}
            low={band.low}
            high={band.high}
            testId="power-bar"
            className={styles.bar}
          />
          <div className={styles.rbl}>
            <span>
              {t('training.hud.targetRange', {
                low: Math.round(band.low),
                high: Math.round(band.high),
              })}{' '}
              {t('training.watts')}
            </span>
            {trainer.blockScore != null && (
              <span data-testid="block-score">
                {t('training.exec.live', { score: trainer.blockScore })}
              </span>
            )}
          </div>
        </div>
      )}
      {meterPower && (
        <div className={styles.meter}>
          <Icon name="bolt" size="1.1em" />
          <b data-testid="live-power">
            {meterPower.watts === null ? dash : String(meterPower.watts)}
          </b>
          <small>{t('training.watts')}</small>
          {meterPower.target !== null && (
            <small>
              {t('training.live.target', { value: `${meterPower.target} ${t('training.watts')}` })}
            </small>
          )}
        </div>
      )}
      <div className={styles.chips}>
        {/*
         * Knob bikes: the command is the thing to do now, so it is big (twice a chip) and flashes
         * once when it changes, at every new step (audit A1). Not with a smart trainer (no knob).
         */}
        {resistanceCommand && (
          <KnobCommand command={resistanceCommand} view={view} motion={motion} />
        )}
        <PositionBadge
          position={view.position}
          upcoming={view.upcomingPosition}
          inSec={view.upcomingInSec}
          reducedMotion={!motion}
        />
        {view.hands && <HandsNow hands={view.hands} reducedMotion={!motion} />}
        {hrTarget && (
          <HrTarget
            segment={view.segment}
            elapsedInSegSec={view.durationSec - view.remainingSec}
            {...(rider ? { rider } : {})}
          />
        )}
        {/* ERG rides a stepped ramp smoothly: no step line in trainer mode. */}
        {!trainer && view.stepCount > 1 && (
          <span className={styles.chip} data-testid="step-line">
            {t('training.step', { n: view.stepIndex + 1, total: view.stepCount })}
          </span>
        )}
        {live && live.signal !== 'live' && (
          <span className={`${styles.chip} ${styles.warn}`} data-testid="live-signal" role="status">
            <Icon name="bluetooth" size="1.1em" />
            {t(`training.live.${live.signal}`)}
          </span>
        )}
        {/* One wrapping row with the chips: on a short screen they share the line. */}
        {trainer && (
          <div className={styles.erg}>
            <ErgControls hud={trainer} />
          </div>
        )}
      </div>
    </div>
  );
}

export interface CadenceZoneProps {
  /** The block's cadence from the plan. */
  rpm?: number;
  /** The bike does not measure cadence: the number is the plan's target. */
  isTarget: boolean;
  live?: LiveMeasures;
  k?: number;
  /**
   * No cadence reading in the app (no sensor, no smart trainer): the target in the pulsing ring
   * (review v3) instead of a number and a bar.
   */
  ring?: boolean;
  reducedMotion?: boolean;
  getSong?: () => SongBeat | null;
}

/** Whether the cadence zone has anything to show. */
export function hasCadence(rpm: number | undefined, shown: boolean, live?: LiveMeasures): boolean {
  return shown && (rpm !== undefined || live?.cadence !== undefined);
}

/**
 * Zone 1, cadence: the green chainring icon, the live rpm and the same range bar as the power
 * (where the legs are against the target). Without a sensor: the plan's target.
 */
export function CadenceZone({
  rpm,
  isTarget,
  live,
  k = 1,
  ring = false,
  reducedMotion = false,
  getSong,
}: CadenceZoneProps) {
  const t = useT();
  const c = live?.cadence;
  if (ring && !c && rpm !== undefined) {
    return (
      <div
        className={`${styles.pn} ${styles.zMetric} ${styles.zRing}`}
        data-zone="cadence"
        style={kStyle(k)}
        data-g="M"
        data-testid="rpm-value"
        data-mode="ring"
      >
        <div className={styles.lb}>
          <span className={styles.ico} data-testid="cadence-icon">
            <Icon name="cadence" size="100%" />
          </span>
          <span className={styles.lbText}>{t('training.cadence')}</span>
        </div>
        <div className={styles.ringBox}>
          <CadenceRing rpm={rpm} reducedMotion={reducedMotion} {...(getSong ? { getSong } : {})} />
        </div>
      </div>
    );
  }
  const value = c ? c.rpm : rpm === undefined ? null : Math.round(rpm);
  const state = c ? rangeState(c.rpm, c.band) : null;
  const hint =
    c?.judgement === 'low'
      ? t('training.live.faster')
      : c?.judgement === 'high'
        ? t('training.live.slower')
        : null;
  const note = c
    ? [c.band ? t('training.hud.targetRange', { low: c.band.low, high: c.band.high }) : null, hint]
        .filter(Boolean)
        .join(' · ')
    : isTarget && rpm !== undefined
      ? t('training.targetFromPlan')
      : '';
  return (
    <div
      className={`${styles.pn} ${styles.zMetric}`}
      data-zone="cadence"
      style={kStyle(k)}
      data-g="M"
      data-testid="rpm-value"
      data-state={state ?? undefined}
      data-signal={live?.signal}
    >
      <div className={styles.vrow}>
        <span className={styles.lb}>
          <span className={styles.ico} data-testid="cadence-icon" data-state={state ?? undefined}>
            <Icon name="cadence" size="100%" />
          </span>
          <span className={styles.lbText}>{t('training.cadence')}</span>
        </span>
        <span className={`${styles.vv}${value === null ? ` ${styles.missing}` : ''}`}>
          <span data-testid="rpm-value-number">{value === null ? dash : String(value)}</span>
          <small>{t('training.hud.rpmUnit')}</small>
        </span>
      </div>
      {c?.band && (
        <RangeBar
          value={c.rpm}
          low={c.band.low}
          high={c.band.high}
          testId="cadence-bar"
          className={styles.bar}
        />
      )}
      {note && <div className={styles.rbl}>{note}</div>}
      {c?.rhythm && <RhythmLine rhythm={c.rhythm} />}
    </div>
  );
}

/** HR zone colours, the same as the HR target chip. */
const HR_COLORS: Record<number, string> = {
  1: '#9aa5b8',
  2: '#5b8cff',
  3: '#35d07f',
  4: '#ffd23f',
  5: '#ff4d4d',
};

/** Zone 1, heart rate (with a strap only): the red heart and the five zones, the current one lit. */
export function HeartZone({ hr, k = 1 }: { hr: NonNullable<LiveMeasures['hr']>; k?: number }) {
  const t = useT();
  const { bpm, zone, noContact } = hr;
  const style = { '--hz': zone ? HR_COLORS[zone] : '#8a95aa', '--k': k } as CSSProperties;
  return (
    <div
      className={`${styles.pn} ${styles.zMetric}`}
      data-zone="hr"
      data-testid="hr-zone-panel"
      style={style}
    >
      <div className={styles.vrow}>
        <span className={styles.lb}>
          <span className={`${styles.ico} ${styles.heart}`}>
            <Icon name="heart" size="100%" />
          </span>
          <span className={styles.lbText}>{t('training.live.heartRate')}</span>
        </span>
        <span className={`${styles.vv}${bpm === null ? ` ${styles.missing}` : ''}`}>
          <span data-testid="live-hr">{bpm === null ? dash : String(bpm)}</span>
          <small>{t('training.live.bpm')}</small>
        </span>
      </div>
      <div className={styles.hrz} aria-hidden="true" data-testid="hr-bar">
        {hrZoneCells(zone).map((c) => (
          // Only the current zone carries a colour; the others are plain track (owner, review v3).
          <i
            key={c.zone}
            data-lit={c.lit || undefined}
            style={c.lit ? { background: HR_COLORS[c.zone], color: HR_COLORS[c.zone] } : undefined}
          />
        ))}
      </div>
      <div className={styles.rbl}>
        {zone !== null ? (
          <span data-testid="live-hr-zone" data-zone={zone}>
            {t('training.hud.zoneOf', { zone })}
          </span>
        ) : (
          <span />
        )}
        {noContact && <span>{t('training.live.noContact')}</span>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 2 · next block */

/**
 * Zone 2, "Następna sekcja": what comes next - effort, rpm, length and position. No "in 1:21":
 * the block's time left is the big clock already (owner, review v3); the room goes to the text.
 */
export function NextZone({ next, k = 1 }: { next?: Segment; k?: number }) {
  const t = useT();
  const nl = next ? level(next.effortStart) : undefined;
  const row = nl ? effortRow(nl) : undefined;
  return (
    <div
      className={`${styles.pn} ${styles.zNext}`}
      data-zone="next"
      style={kStyle(k)}
      data-testid="next-block"
      data-effort={next?.effortStart}
      data-finish={next ? undefined : true}
    >
      <div className={styles.lb}>
        <span className={styles.lbText}>{t('training.hud.nextSection')}</span>
      </div>
      {next && row && nl ? (
        <div className={styles.nx}>
          <span className={styles.nr}>
            <EffortRing effort={nl} size="100%" quiet outline="#3a4456" />
            <b style={{ color: row.color }}>{nl}</b>
          </span>
          <span className={styles.nd}>
            <span className={styles.nName}>{t(`effort.${row.labelKey}`)}</span>
            <span className={styles.nLine}>
              {/* Two groups that never split: a narrow cell moves the length to a line of its own. */}
              {next.rpm !== undefined && (
                <span className={styles.nPart}>
                  <Icon name="cadence" size="1em" />
                  <span data-testid="next-rpm">{next.rpm}</span>
                  <small className={styles.nUnit}>{t('training.hud.rpmUnit')}</small>
                </span>
              )}
              <span className={styles.nPart}>
                <Icon name="clock" size="1em" />
                <span data-testid="next-duration">{formatClock(next.durationSec)}</span>
              </span>
            </span>
            <span className={styles.nPos}>
              {t(positionOf(next) === 'standing' ? 'training.standing' : 'training.seated')}
              {next.label && (
                <span className={styles.nLabel}>
                  {` · ${translateContentText(next.label, 'label')}`}
                </span>
              )}
            </span>
          </span>
        </div>
      ) : (
        <div className={styles.nx}>
          <span className={styles.nd}>
            <span className={styles.nName}>{t('training.finish')}</span>
            <span className={styles.nPos}>{t('training.hud.lastBlock')}</span>
          </span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ 3 · block time */

/** Zone 3: block time left, big, pulsing in the last seconds, over the dashed rail. */
export function TimeZone({
  view,
  layout,
  reducedMotion,
  k = 1,
}: {
  view: TrainingView;
  layout: HudV3Layout;
  reducedMotion: boolean;
  k?: number;
}) {
  const t = useT();
  const pulsing = view.pulse && !reducedMotion;
  const count = railDashes(layout);
  const lit = litDashes(view.remainingSec, view.durationSec, count);
  const pct =
    view.durationSec > 0
      ? Math.min(100, Math.max(0, (view.remainingSec / view.durationSec) * 100))
      : 0;
  const blockName = view.segment.label ? translateContentText(view.segment.label, 'label') : '';
  const clock = formatClock(view.remainingSec);
  return (
    <div
      className={`${styles.pn} ${styles.zTime}`}
      data-zone="time"
      style={kStyle(k)}
      data-g="C"
      data-testid="block-timer"
      data-pulse={pulsing}
    >
      <div className={styles.lb}>
        <Icon name="clock" size="1.2em" />
        <span className={styles.lbText}>
          {t('training.timeLeft')}
          {blockName ? ` · ${blockName}` : ''}
        </span>
      </div>
      <div
        data-testid="block-timer-value"
        className={`${styles.clock}${pulsing ? ` ${styles.pulse}` : ''}`}
        // "1:59" and "1:00:00" both fit the panel's width: the font follows the length.
        style={{ '--len': clock.length } as CSSProperties}
      >
        {clock}
      </div>
      <div
        className={styles.dash}
        role="progressbar"
        aria-label={t('training.timeLeft')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        data-lit={lit}
      >
        {Array.from({ length: count }, (_, i) => (
          <i key={i} data-on={i < lit || undefined} />
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Focus */

/**
 * Focus (owner review v3): ONE big tile for a group riding to a big screen (laptop, TV). The
 * three things the room needs: the effort with standing or seated, the time to the end of the
 * section, and the tempo, the target cadence in the pulsing cadence ring.
 */
export function FocusZone({
  view,
  reducedMotion,
  getSong,
  knobCommand = false,
}: {
  view: TrainingView;
  reducedMotion: boolean;
  getSong?: () => SongBeat | null;
  /** A bike with a resistance knob: the command ("Turn up") under the effort (F-knob). */
  knobCommand?: boolean;
}) {
  const t = useT();
  const pulsing = view.pulse && !reducedMotion;
  const blockName = view.segment.label ? translateContentText(view.segment.label, 'label') : '';
  const clock = formatClock(view.remainingSec);
  const rpm = view.segment.rpm;
  return (
    <div
      className={`${styles.pn} ${styles.zoned} ${styles.zFocus}`}
      data-zone="focus"
      data-testid="focus-tile"
    >
      <div className={styles.fCell} data-testid="focus-effort">
        <div className={styles.lb}>
          <span className={styles.lbText}>{t('training.effort')}</span>
        </div>
        <div className={styles.fRing}>
          <EffortRing
            effort={view.effort}
            size="100%"
            outline="#4a556b"
            numColor="var(--zt)"
            numberTestId="effort-value-number"
            motion={!reducedMotion}
          />
        </div>
        <div className={styles.fName}>{t(`effort.${view.labelKey}`)}</div>
        {knobCommand && view.resistanceCommand && (
          <KnobCommand command={view.resistanceCommand} view={view} motion={!reducedMotion} />
        )}
        <PositionBadge
          position={view.position}
          upcoming={view.upcomingPosition}
          inSec={view.upcomingInSec}
          reducedMotion={reducedMotion}
        />
        {view.hands && <HandsNow hands={view.hands} reducedMotion={reducedMotion} />}
      </div>
      <div className={styles.fCell} data-testid="focus-time">
        <div className={styles.lb}>
          <Icon name="clock" size="1.2em" />
          <span className={styles.lbText}>
            {t('training.hud.toSectionEnd')}
            {blockName ? ` · ${blockName}` : ''}
          </span>
        </div>
        <div
          data-testid="block-timer-value"
          className={`${styles.fClock}${pulsing ? ` ${styles.pulse}` : ''}`}
          style={{ '--len': clock.length } as CSSProperties}
        >
          {clock}
        </div>
      </div>
      <div className={styles.fCell} data-testid="focus-tempo">
        <div className={styles.lb}>
          <span className={styles.ico}>
            <Icon name="cadence" size="100%" />
          </span>
          <span className={styles.lbText}>{t('training.hud.tempo')}</span>
        </div>
        {rpm !== undefined ? (
          <div className={styles.fTempo}>
            <CadenceRing
              rpm={rpm}
              reducedMotion={reducedMotion}
              {...(getSong ? { getSong } : {})}
            />
          </div>
        ) : (
          <div className={styles.fFree}>{t('training.hud.tempoFree')}</div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 4 · riders */

function wattsOf(p: Player, ftpPct: number): string {
  if (!Number.isFinite(p.ftp) || p.ftp <= 0 || !Number.isFinite(ftpPct)) return dash;
  return String(targetWatts(p.ftp, ftpPct));
}

/** Zone 4 (group rides only): who rides and how many watts each one holds in this block. */
/** From the next rider on, the rows give way (and may take two columns), so nobody is cut. */
const ROOMY_RIDERS = 5;

export function RidersZone({
  players,
  ftpPct,
  effort,
  showsWatts,
  row = false,
  dim = false,
  k = 1,
}: {
  players: readonly Player[];
  ftpPct: number;
  effort: number;
  showsWatts: boolean;
  /** One line (phone portrait, Focus) instead of a list. */
  row?: boolean;
  /** Focus: in the background, smaller and dimmed, still readable. */
  dim?: boolean;
  k?: number;
}) {
  const t = useT();
  return (
    <div
      className={`${styles.pn} ${styles.zRiders}${row ? ` ${styles.ridersRow}` : ''}${dim ? ` ${styles.ridersDim}` : ''}`}
      data-zone="riders"
      data-dim={dim || undefined}
      data-many={(!row && players.length > ROOMY_RIDERS) || undefined}
      style={
        {
          ...kStyle(k),
          '--count': players.length,
          '--half': Math.ceil(players.length / 2),
        } as CSSProperties
      }
      data-g="R"
      data-testid="players-list"
    >
      <div className={styles.lb}>
        <Icon name="players" size="1.2em" />
        {!row && (
          <span className={styles.lbText}>
            {showsWatts
              ? t('training.hud.group')
              : t('training.playersTargetEffort', { effort: Math.round(effort) })}
          </span>
        )}
      </div>
      <ul className={styles.rdList}>
        {players.map((p) => (
          <li key={p.id} className={styles.rd} data-me={p.isMe || undefined}>
            <span className={styles.rdName}>{p.name}</span>
            {showsWatts && (
              <b>
                {wattsOf(p, ftpPct)} <small>{t('training.watts')}</small>
              </b>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
