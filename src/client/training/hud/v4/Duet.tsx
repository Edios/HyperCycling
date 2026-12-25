import type { CSSProperties, ReactNode } from 'react';
import { barLayout, targetBand } from '../../../../domain/execution';
import type { SongBeat } from '../../../../domain/cadence-pulse';
import { ringSegments } from '../../../brand/geometry';
import { useT, type MessageKey } from '../../../i18n';
import { Icon } from '../../../ui/Icon';
import type { LiveMeasures } from '../../live-measures';
import type { TrainingView } from '../../view';
import type { TrainerHud } from '../ErgControls';
import { useCadenceTurn } from '../v3/useCadenceTurn';
import { Fit } from './Fit';
import { dialAngle, dialPoint, offTarget, type OffTarget } from './model';
import type { DuetHudOptions } from './options';
import { PositionIcon } from './PositionIcon';
import styles from './HudV4.module.css';

const dash = '—';

/** ERG states in which the trainer does not hold the target: the rider has to know. */
const ERG_ALERT: Partial<Record<TrainerHud['status'], MessageKey>> = {
  manual: 'training.erg.manual',
  unsupported: 'training.erg.unsupported',
  blocked: 'training.erg.blocked',
  ftpInvalid: 'training.erg.ftpInvalid',
};

export interface DuetProps {
  view: TrainingView;
  /** The bike does not measure cadence, or it does (`live.cadence`). */
  live?: LiveMeasures;
  trainer?: TrainerHud;
  /** One rider on a bike with watts and no trainer: their target. */
  soloTargetW?: number;
  /** The rider hid the cadence in the settings: the effort stays alone in the tile. */
  hideCadence: boolean;
  reducedMotion: boolean;
  getSong?: () => SongBeat | null;
  options: DuetHudOptions;
}

/** A number inside a dial: up to two digits big, three smaller, so it never reaches the ring. */
function DialNumber({ value, testId, off }: { value: string; testId: string; off?: OffTarget }) {
  return (
    <b
      className={styles.num}
      data-long={value.length > 2 || undefined}
      data-off={off ?? undefined}
      data-testid={testId}
    >
      {value}
    </b>
  );
}

/** One dial with its name above it (or inside, P1) and what is under it. */
function Dial({
  id,
  name,
  inside,
  warn = false,
  ring,
  children,
}: {
  id: 'effort' | 'cadence';
  name: ReactNode;
  inside: boolean;
  warn?: boolean;
  ring: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div
      className={styles.dial}
      data-duet={id}
      data-testid={id === 'cadence' ? 'rpm-value' : undefined}
    >
      {!inside && (
        <span className={styles.label} data-warn={warn || undefined}>
          {name}
        </span>
      )}
      <div className={styles.ring}>
        {ring}
        {inside && (
          <span className={styles.inside} data-warn={warn || undefined}>
            {name}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

/** The live value against its target band: the light part is the target. */
function TargetBar({
  value,
  band,
  testId,
}: {
  value: number | null;
  band: { low: number; high: number };
  testId: string;
}) {
  const { from, to, marker } = barLayout(value, band.low, band.high);
  return (
    <div
      className={styles.bar}
      data-testid={testId}
      data-off={offTarget(value, band) ?? undefined}
      aria-hidden="true"
    >
      <i style={{ left: `${from * 100}%`, width: `${(to - from) * 100}%` }} />
      {marker !== null && <u style={{ left: `${marker * 100}%` }} />}
    </div>
  );
}

/** "target 213"; off target it says which way to go: "▲ to 213". */
function Goal({ value, off, testId }: { value: number; off: OffTarget; testId: string }) {
  const t = useT();
  const key = off === 'low' ? 'up' : off === 'high' ? 'down' : null;
  const text = key
    ? t(`training.duet.${key}`, { value })
    : t('training.live.target', { value: String(value) });
  return (
    <span className={styles.goal} data-warn={off !== null || undefined} data-testid={testId}>
      {text}
    </span>
  );
}

function EffortDial({ view, trainer, live, options }: DuetProps) {
  const t = useT();
  const inside = options.dialNames === 'inside';
  const level = Math.min(10, Math.max(0, Math.round(trainer ? trainer.level : view.effort)));
  const segments = ringSegments({ effort: level });
  const marked = trainer && trainer.targetLevel > 0 ? segments[trainer.targetLevel - 1] : undefined;
  const ring = (
    <div className={styles.effort} data-testid="effort-ring" data-effort={level}>
      <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        {segments.map((s, i) => (
          <path
            key={i}
            d={s.d}
            fill={s.color ?? 'none'}
            stroke={s.color ?? 'var(--v4-outline)'}
            strokeWidth={s.strokeWidth}
            strokeLinejoin="round"
          />
        ))}
        {marked && (
          <path
            d={marked.d}
            fill="none"
            stroke="#fff"
            strokeWidth={1.8}
            strokeLinejoin="round"
            data-testid="ring-marker"
          />
        )}
      </svg>
      <DialNumber
        value={trainer ? (trainer.watts === null ? dash : String(trainer.watts)) : String(level)}
        testId={trainer ? 'trainer-power' : 'effort-value-number'}
      />
    </div>
  );
  if (!trainer) {
    return (
      <Dial id="effort" name={t('training.effort')} inside={inside} ring={ring}>
        <span className={styles.under} data-testid="effort-name">
          {t(`effort.${view.labelKey}`)}
        </span>
      </Dial>
    );
  }
  // No signal takes the place of the dial's name: the number under it is a dash.
  const silent = trainer.watts === null && live !== undefined && live.signal !== 'live';
  const band = trainer.targetW === null ? undefined : targetBand(trainer.targetW);
  return (
    <Dial
      id="effort"
      inside={inside}
      warn={silent}
      name={
        silent ? (
          <span role="status" data-testid="live-signal">
            {t(`training.live.${live.signal as 'stale' | 'reconnecting' | 'lost'}`)}
          </span>
        ) : (
          <>
            <span className={styles.watts}>
              <Icon name="bolt" size="1.05em" />
            </span>
            {t('training.duet.powerW')}
          </>
        )
      }
      ring={ring}
    >
      {trainer.targetW !== null && band ? (
        <div className={styles.goalBox}>
          <Goal
            value={trainer.targetW}
            off={offTarget(trainer.watts, band)}
            testId="power-target"
          />
          <TargetBar value={trainer.watts} band={band} testId="power-bar" />
        </div>
      ) : (
        // A free sprint, or ERG without a target: how hard, in a word.
        <span className={styles.under}>{t(`effort.${view.labelKey}`)}</span>
      )}
    </Dial>
  );
}

function CadenceDial({ view, live, reducedMotion, getSong, options }: DuetProps) {
  const t = useT();
  const inside = options.dialNames === 'inside';
  const measured = live?.cadence;
  const target = view.segment.rpm;
  const band = measured?.band;
  const rpm = measured ? measured.rpm : target === undefined ? null : Math.round(target);
  const off = measured ? offTarget(rpm, band) : null;
  // A bike that measures shows the reading; the pulse is the pace to follow without one.
  const turn = useCadenceTurn(measured ? undefined : target, reducedMotion, getSong);
  const gauge = measured && band && options.cadenceTarget === 'dial' ? band : undefined;
  const mid = band ? (band.low + band.high) / 2 : 0;
  const needle = gauge && rpm !== null ? dialAngle(rpm, mid) : null;
  const arc = (low: number, high: number): string =>
    `M${dialPoint(43.5, dialAngle(low, mid))}A43.5 43.5 0 0 1 ${dialPoint(43.5, dialAngle(high, mid))}`;
  const line = (deg: number, from: number, to: number): string =>
    `M${dialPoint(from, deg)}L${dialPoint(to, deg)}`;
  const ring = (
    <div
      className={styles.cadence}
      data-testid="cadence-ring"
      data-turn={turn ?? undefined}
      data-gauge={gauge ? 'true' : undefined}
      data-off={off ?? undefined}
      data-motion={reducedMotion ? 'off' : 'on'}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <circle cx="50" cy="50" r="43.5" className={styles.face} />
        {turn !== null && turn >= 0 && target !== undefined && (
          // A new element per turn restarts the pulse. Only the ring moves, never the number.
          <circle
            key={turn}
            cx="50"
            cy="50"
            r="45.5"
            className={styles.pulse}
            data-testid="cadence-pulse"
            style={{ '--turn': `${(60 / target).toFixed(3)}s` } as CSSProperties}
          />
        )}
        {gauge && <path className={styles.zoneArc} d={arc(gauge.low, gauge.high)} />}
        {needle !== null && (
          <g data-needle>
            <path className={styles.needleEdge} d={line(needle, 37.7, 50.5)} />
            <path className={styles.needle} d={line(needle, 38.7, 49.5)} data-testid="needle" />
          </g>
        )}
      </svg>
      <DialNumber value={rpm === null ? dash : String(rpm)} testId="rpm-value-number" off={off} />
    </div>
  );
  return (
    <Dial
      id="cadence"
      inside={inside}
      name={
        <>
          <span className={styles.cadenceIcon}>
            <Icon name="cadence" size="1.05em" />
          </span>
          {t('training.cadence')}
        </>
      }
      ring={ring}
    >
      {measured && measured.target !== null ? (
        <div className={styles.goalBox}>
          <Goal value={measured.target} off={off} testId="cadence-target" />
          {band && options.cadenceTarget === 'bar' && (
            <TargetBar value={rpm} band={band} testId="cadence-bar" />
          )}
        </div>
      ) : (
        <span className={styles.under}>
          {t(target === undefined ? 'training.hud.tempoFree' : 'training.hud.rpmUnit')}
        </span>
      )}
    </Dial>
  );
}

/** Seated or standing now; in the last seconds before a change, the call to make it. */
function PositionNow({ view, reducedMotion }: { view: TrainingView; reducedMotion: boolean }) {
  const t = useT();
  const next = view.upcomingPosition;
  const shown = next ?? view.position;
  const word = t(shown === 'standing' ? 'training.standing' : 'training.seated');
  const call = t(shown === 'standing' ? 'training.duet.stand' : 'training.duet.sit');
  const inSec =
    next && view.upcomingInSec ? t('training.duet.inSec', { n: view.upcomingInSec }) : '';
  return (
    <div
      className={styles.position}
      data-testid="position-badge"
      data-position={view.position}
      data-upcoming={next}
      data-animated={next && !reducedMotion ? 'true' : undefined}
      role="img"
      aria-label={`${t('training.position')}: ${next ? `${call} ${inSec}`.trim() : word}`}
    >
      <PositionIcon position={shown} />
      <span className={styles.posWord}>
        {next ? call : word}
        {inSec && <span className={styles.posSec}> {inSec}</span>}
      </span>
    </div>
  );
}

function WattBox({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className={styles.wattBox}>
      <span className={styles.label}>{label}</span>
      <b className={styles.wattNum} data-testid={testId}>
        {value}
      </b>
    </div>
  );
}

/**
 * The Duet (owner's goal no. 1): effort and cadence side by side in ONE tile, whatever the bike,
 * the layout or the group. Under them, what else the rider holds now: the position, the watts of
 * a rider alone, the heart rate on a trainer.
 */
export function DuetTile(props: DuetProps) {
  const t = useT();
  const { view, live, trainer, soloTargetW, hideCadence, reducedMotion } = props;
  // Heart rate only on a bike that measures the ride: a spinning bike has none (owner, H10).
  const measures = trainer !== undefined || live?.cadence !== undefined;
  const hr = measures ? live?.hr : undefined;
  const alertKey = trainer ? ERG_ALERT[trainer.status] : undefined;
  const alert = alertKey ? t(alertKey) : null;
  // On a trainer the seat is the default and stays unsaid; standing, or a change ahead, is news.
  const position = !measures || view.position === 'standing' || view.upcomingPosition !== undefined;
  const meter = !trainer && live?.power ? live.power : undefined;
  const watts = meter ? (
    <WattBox
      label={t('training.duet.powerW')}
      value={meter.watts === null ? dash : String(meter.watts)}
      testId="live-power"
    />
  ) : soloTargetW !== undefined ? (
    <WattBox label={t('training.duet.targetW')} value={String(soloTargetW)} testId="solo-target" />
  ) : null;
  const foot = watts ? 'watts' : position || hr || alert ? 'row' : 'none';
  return (
    <div className={styles.duet} data-foot={foot} data-goal={measures ? 'true' : undefined}>
      <div className={styles.dials} data-dials={hideCadence ? 1 : 2}>
        <EffortDial {...props} />
        {!hideCadence && <CadenceDial {...props} />}
      </div>
      {foot !== 'none' && (
        <div className={styles.foot}>
          {alert ? (
            <span className={styles.alert} role="status" data-testid="erg-alert">
              <Fit text={alert} />
            </span>
          ) : (
            position && <PositionNow view={view} reducedMotion={reducedMotion} />
          )}
          {watts}
          {hr && (
            <span className={styles.heart}>
              <span className={styles.heartIcon}>
                <Icon name="heart" size="0.8em" />
              </span>
              <b data-testid="live-hr">{hr.bpm === null ? dash : String(hr.bpm)}</b>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
