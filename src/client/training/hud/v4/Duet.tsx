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
import { PositionIcon } from './PositionIcon';
import styles from './HudV4.module.css';

const dash = '—';

/** ERG states in which the trainer does not hold the target: the rider has to know. */
const ERG_ALERT: Partial<Record<TrainerHud['status'], MessageKey>> = {
  free: 'training.erg.freeAlert',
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
  /** A bike with a resistance knob and no trainer: the rider is told when to turn it. */
  knob?: boolean;
  reducedMotion: boolean;
  getSong?: () => SongBeat | null;
  /** A bar has no height for the word under a dial; a trainer's targets always stay. */
  bare?: boolean;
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

/**
 * One dial with its name above it (owner, P1: only the number inside) and what is under it.
 * `nameless`: the only caption is under the ring; the row above stays, so the two rings line up.
 * `below`: the name itself goes under the ring, where a strip has one row for words.
 */
function Dial({
  id,
  name,
  warn = false,
  nameless = false,
  below = false,
  ring,
  children,
}: {
  id: 'effort' | 'cadence';
  name?: ReactNode;
  warn?: boolean;
  nameless?: boolean;
  below?: boolean;
  ring: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div
      className={styles.dial}
      data-duet={id}
      data-nameless={nameless || undefined}
      data-below={below || undefined}
      data-testid={id === 'cadence' ? 'rpm-value' : undefined}
    >
      <span
        className={styles.label}
        data-warn={warn || undefined}
        aria-hidden={nameless || undefined}
      >
        {name}
      </span>
      <div className={styles.ring}>{ring}</div>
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
  const number = String(value);
  const at = text.indexOf(number);
  return (
    <span
      className={styles.goal}
      data-warn={off !== null || undefined}
      data-testid={testId}
      // Sized for three digits, so the text keeps its size from block to block.
      style={{ '--len': text.replace(/\d+/, '999').length } as CSSProperties}
    >
      <span className={styles.goalWord}>{text.slice(0, at)}</span>
      <span>{text.slice(at)}</span>
    </span>
  );
}

/**
 * What to do with the knob now, in the place of the dial's name for the first seconds of a block or
 * step. Never "Hold": without a change there is nothing to say (owner, H05).
 */
function KnobCommand({ view, reducedMotion }: Pick<DuetProps, 'view' | 'reducedMotion'>) {
  const t = useT();
  const add = view.resistanceCommand === 'add';
  return (
    <span
      key={`${view.resistanceCommand}-${view.index}-${view.stepIndex}`}
      className={styles.command}
      data-testid="resistance-command"
      data-command={view.resistanceCommand}
      data-animated={reducedMotion ? undefined : 'true'}
      role="status"
    >
      {t(add ? 'training.resistanceAdd' : 'training.resistanceEase')}
    </span>
  );
}

export function EffortDial({
  view,
  trainer,
  live,
  knob = false,
  reducedMotion,
  bare = false,
}: DuetProps) {
  const t = useT();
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
    const turn = knob && (view.resistanceCommand === 'add' || view.resistanceCommand === 'ease');
    return (
      <Dial
        id="effort"
        below={bare && !live?.cadence}
        name={
          turn ? <KnobCommand view={view} reducedMotion={reducedMotion} /> : t('training.effort')
        }
        ring={ring}
      >
        {!bare && (
          <span className={styles.under} data-testid="effort-name">
            {t(`effort.${view.labelKey}`)}
          </span>
        )}
      </Dial>
    );
  }
  // No signal takes the place of the dial's name: the number under it is a dash.
  const silent = trainer.watts === null && live !== undefined && live.signal !== 'live';
  const band = trainer.targetW === null ? undefined : targetBand(trainer.targetW);
  return (
    <Dial
      id="effort"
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
          {bare && trainer.blockScore != null && trainer.watts !== null && (
            <span
              className={styles.goalScore}
              role="img"
              aria-label={t('training.duet.score', { score: trainer.blockScore })}
            >
              {`${trainer.blockScore}%`}
            </span>
          )}
        </div>
      ) : (
        // A free sprint, or ERG without a target: how hard, in a word.
        <span className={styles.under}>{t(`effort.${view.labelKey}`)}</span>
      )}
    </Dial>
  );
}

/**
 * The cadence. Without a sensor there is one number, the pace to hold, and one short caption under
 * it (owner, 27.12). With one there are two, the reading and its target: the name above says what
 * is measured, "target 95" under the ring what to reach.
 */
export function CadenceDial(props: DuetProps) {
  const { view, live, trainer, reducedMotion, getSong, bare = false } = props;
  const t = useT();
  const measured = live?.cadence;
  // On a trainer the effort dial says so; without watts in the ring (no FTP yet) this one does.
  const silent = !trainer && measured?.rpm === null && live && live.signal !== 'live';
  const target = view.segment.rpm;
  const band = measured?.band;
  const rpm = measured ? measured.rpm : target === undefined ? null : Math.round(target);
  const off = measured ? offTarget(rpm, band) : null;
  // A bike that measures shows the reading; the pulse is the pace to follow without one.
  const turn = useCadenceTurn(measured ? undefined : target, reducedMotion, getSong);
  const gauge = measured ? band : undefined;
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
  if (!measured) {
    const caption = t(target === undefined ? 'training.hud.tempoFree' : 'training.cadence');
    return bare ? (
      <Dial id="cadence" below name={caption} ring={ring} />
    ) : (
      <Dial id="cadence" nameless ring={ring}>
        <span className={styles.under}>{caption}</span>
      </Dial>
    );
  }
  return (
    <Dial
      id="cadence"
      warn={!!silent}
      name={
        silent ? (
          <span role="status" data-testid="live-signal">
            {t(`training.live.${live.signal as 'stale' | 'reconnecting' | 'lost'}`)}
          </span>
        ) : (
          t('training.cadence')
        )
      }
      ring={ring}
    >
      {measured.target !== null ? (
        <div className={styles.goalBox}>
          <Goal value={measured.target} off={off} testId="cadence-target" />
        </div>
      ) : (
        !bare && <span className={styles.under}>{t('training.hud.tempoFree')}</span>
      )}
    </Dial>
  );
}

/** The position on screen: the coming one in the last seconds before a change. */
export function usePosition(view: TrainingView): {
  shown: TrainingView['position'];
  word: string;
  /** "in 5 s" before a change, else empty. */
  inSec: string;
  label: string;
} {
  const t = useT();
  const next = view.upcomingPosition;
  const shown = next ?? view.position;
  const now = t(shown === 'standing' ? 'training.standing' : 'training.seated');
  const call = t(shown === 'standing' ? 'training.duet.stand' : 'training.duet.sit');
  const inSec =
    next && view.upcomingInSec ? t('training.duet.inSec', { n: view.upcomingInSec }) : '';
  return {
    shown,
    word: next ? call : now,
    inSec,
    label: `${t('training.position')}: ${next ? `${call} ${inSec}`.trim() : now}`,
  };
}

/** Seated or standing now; in the last seconds before a change, the call to make it. */
export function PositionNow({
  view,
  reducedMotion,
  wordless = false,
}: {
  view: TrainingView;
  reducedMotion: boolean;
  /** Only the icon: the word is above it, or there is no room (its label still says it). */
  wordless?: boolean;
}) {
  const { shown, word, inSec, label } = usePosition(view);
  const next = view.upcomingPosition;
  return (
    <div
      className={styles.position}
      data-testid="position-badge"
      data-position={view.position}
      data-upcoming={next}
      data-animated={next && !reducedMotion ? 'true' : undefined}
      role="img"
      aria-label={label}
    >
      <PositionIcon position={shown} />
      {!wordless && (
        <span className={styles.posWord}>
          {word}
          {inSec && <span className={styles.posSec}> {inSec}</span>}
        </span>
      )}
    </div>
  );
}

export interface WattFact {
  label: string;
  /** The label where the box is narrow (Focus, Pasek). */
  short?: string;
  value: string;
  testId: string;
}

export function WattBox({ label, value, testId }: Omit<WattFact, 'short'>) {
  return (
    <div className={styles.wattBox}>
      <span className={styles.label}>{label}</span>
      <b className={styles.wattNum} data-testid={testId}>
        {value}
      </b>
    </div>
  );
}

export interface DuetFacts {
  /** The bike measures the ride: readings against targets instead of a pace to follow. */
  measures: boolean;
  position: boolean;
  watts: WattFact | null;
  /** The heart rate, a dash without a reading; null = no strap. */
  hr: string | null;
  /** The strap lost the skin: said in the place of the heart rate. */
  noContact: boolean;
  /** The trainer does not hold the target. */
  alert: string | null;
}

/** What stands beside the dials, the same in every layout. */
export function useDuetFacts({ view, live, trainer, soloTargetW }: DuetProps): DuetFacts {
  const t = useT();
  const measures = trainer !== undefined || live?.cadence !== undefined;
  // A paired strap shows on every bike (owner, 27.12; it was only on one that measures, H10).
  const hr = live?.hr;
  const alertKey = trainer ? ERG_ALERT[trainer.status] : undefined;
  const meter = !trainer && live?.power ? live.power : undefined;
  return {
    measures,
    // On a trainer the seat is the default and stays unsaid; standing, or a change ahead, is news.
    position: !measures || view.position === 'standing' || view.upcomingPosition !== undefined,
    watts: meter
      ? {
          label: t('training.duet.powerW'),
          value: meter.watts === null ? dash : String(meter.watts),
          testId: 'live-power',
        }
      : soloTargetW !== undefined
        ? {
            label: t('training.duet.targetW'),
            short: t('training.duet.targetShort'),
            value: String(soloTargetW),
            testId: 'solo-target',
          }
        : null,
    hr: hr ? (hr.bpm === null ? dash : String(hr.bpm)) : null,
    noContact: hr?.noContact === true,
    alert: alertKey ? t(alertKey) : null,
  };
}

/** "Strap not touching skin", in the place of a number that is not there. */
export function NoContact() {
  const t = useT();
  return (
    <span className={styles.noContact} role="status" data-testid="hr-no-contact">
      {t('training.live.noContact')}
    </span>
  );
}

/** The heart rate: a red heart and the number, never a bar (owner, H32). */
export function HeartRate({ value, noContact }: { value: string; noContact: boolean }) {
  return (
    <span className={styles.heart}>
      <span className={styles.heartIcon}>
        <Icon name="heart" size="0.8em" />
      </span>
      {noContact ? <NoContact /> : <b data-testid="live-hr">{value}</b>}
    </span>
  );
}

export function ErgAlert({ text }: { text: string }) {
  return (
    <span className={styles.alert} role="status" data-testid="erg-alert">
      <Fit text={text} />
    </span>
  );
}

/**
 * The Duet (owner's goal no. 1): effort and cadence side by side in ONE tile, whatever the bike,
 * the layout or the group. Under them, what else the rider holds now: the position, the watts of
 * a rider alone, the heart rate with a strap.
 */
/** `narrow`: Kokpit and Kolumna, where the full "Target, watts" has no room beside the position. */
export function DuetTile({ narrow = false, ...props }: DuetProps & { narrow?: boolean }) {
  const { view, hideCadence, reducedMotion } = props;
  const { measures, position, watts, hr, noContact, alert } = useDuetFacts(props);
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
            <ErgAlert text={alert} />
          ) : (
            position && <PositionNow view={view} reducedMotion={reducedMotion} />
          )}
          {watts && (
            <WattBox
              label={(narrow && watts.short) || watts.label}
              value={watts.value}
              testId={watts.testId}
            />
          )}
          {hr !== null && <HeartRate value={hr} noContact={noContact} />}
        </div>
      )}
    </div>
  );
}

/**
 * A reading as a plain number with its target under it (Focus on a trainer): the
 * triangle says which way to go, the strip is the target band or, for the cadence, a light that is
 * green inside its zone.
 */
function Reading({
  id,
  name,
  warn,
  value,
  off,
  testId,
  children,
}: {
  id: 'effort' | 'cadence';
  name: ReactNode;
  warn?: boolean;
  value: string;
  off: OffTarget;
  testId: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.reading} data-duet={id}>
      <span className={styles.label} data-warn={warn || undefined}>
        {name}
      </span>
      <b className={styles.readNum} data-off={off ?? undefined} data-testid={testId}>
        {value}
      </b>
      {children}
    </div>
  );
}

export function PowerReading({ trainer, live }: { trainer: TrainerHud; live?: LiveMeasures }) {
  const t = useT();
  const silent = trainer.watts === null && live !== undefined && live.signal !== 'live';
  const band = trainer.targetW === null ? undefined : targetBand(trainer.targetW);
  return (
    <Reading
      id="effort"
      warn={silent}
      name={
        silent ? (
          <span role="status" data-testid="live-signal">
            {t(`training.live.${live.signal as 'stale' | 'reconnecting' | 'lost'}`)}
          </span>
        ) : (
          t('training.duet.powerW')
        )
      }
      value={trainer.watts === null ? dash : String(trainer.watts)}
      off={offTarget(trainer.watts, band)}
      testId="trainer-power"
    >
      {band && <TargetBar value={trainer.watts} band={band} testId="power-bar" />}
    </Reading>
  );
}

export function CadenceReading(props: DuetProps) {
  const { view, live } = props;
  const t = useT();
  const measured = live?.cadence;
  const target = view.segment.rpm;
  const rpm = measured ? measured.rpm : target === undefined ? null : Math.round(target);
  const band = measured?.band;
  const off = measured ? offTarget(rpm, band) : null;
  return (
    <Reading
      id="cadence"
      name={t('training.cadence')}
      value={rpm === null ? dash : String(rpm)}
      off={off}
      testId="rpm-value-number"
    >
      {band && (
        <i
          className={styles.zoneLight}
          data-testid="cadence-zone"
          data-zone={rpm === null ? undefined : off ? 'off' : 'in'}
        />
      )}
    </Reading>
  );
}
