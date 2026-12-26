import type { ReactNode } from 'react';
import { useT } from '../../../i18n';
import { Icon } from '../../../ui/Icon';
import type { TrainingView } from '../../view';
import {
  CadenceDial,
  CadenceReading,
  EffortDial,
  ErgAlert,
  HeartRate,
  NoContact,
  PositionNow,
  PowerReading,
  useDuetFacts,
  usePosition,
  WattBox,
  type DuetProps,
} from './Duet';
import styles from './HudV4.module.css';
import { Clock, Rail, Tile } from './tiles';

// Focus and Pasek na dole: strips instead of a board of tiles. The Duet stays one tile in both
// (owner, H01); in Pasek and upright the block's time stands in that same tile.

interface StripProps {
  duet: DuetProps;
  view: TrainingView;
  paused: boolean;
  /** The sprint's light in the Duet tile. */
  light: ReactNode;
}

/** A part of a strip with a size of its own to fit into. */
function Cell({ id, testId, children }: { id: string; testId?: string; children: ReactNode }) {
  return (
    <div className={styles.cell} data-cell={id} data-testid={testId}>
      {children}
    </div>
  );
}

function HeartCell({ value, noContact }: { value: string; noContact: boolean }) {
  const t = useT();
  return (
    <Cell id="heart">
      <span className={styles.label}>
        <span className={styles.heartIcon}>
          <Icon name="heart" size="1.05em" />
        </span>
        <span className={styles.heartWord}>{t('training.live.heartRate')}</span>
      </span>
      {noContact ? (
        <NoContact />
      ) : (
        <b className={styles.heartNum} data-testid="live-hr">
          {value}
        </b>
      )}
    </Cell>
  );
}

/**
 * Focus (owner, H04): the least a rider needs, in one strip at the top: what to
 * hold on the left, the Duet in the middle, the time on the right, the block's progress under them.
 */
export function FocusStrip({ duet, view, paused, light, next }: StripProps & { next: ReactNode }) {
  const t = useT();
  const { trainer, live, hideCadence, reducedMotion } = duet;
  const { position, watts, hr, noContact, alert } = useDuetFacts(duet);
  const parts = 1 + (hideCadence ? 0 : 1) + (watts ? 1 : 0) + (hr !== null ? 1 : 0);
  const cadence = live?.cadence;
  return (
    <div className={styles.strip} data-parts={parts} data-numbers={trainer ? 'true' : undefined}>
      <Tile id="hold">
        {alert ? (
          <ErgAlert text={alert} />
        ) : trainer ? (
          <div className={styles.holdRow}>
            <div className={styles.targets}>
              <span className={styles.label}>{t('training.duet.target')}</span>
              {trainer.targetW !== null && (
                <b className={styles.holdBig} data-testid="power-target">
                  {`${trainer.targetW} ${t('training.watts')}`}
                </b>
              )}
              {cadence && cadence.target !== null && (
                <span className={styles.lineText} data-testid="cadence-target">
                  {`${cadence.target} ${t('training.hud.rpmUnit')}`}
                </span>
              )}
            </div>
            {position && <PositionNow view={view} reducedMotion={reducedMotion} wordless />}
          </div>
        ) : (
          position && <PositionNow view={view} reducedMotion={reducedMotion} />
        )}
      </Tile>
      <Tile id="duet" testId="effort-group" light={light}>
        <div className={styles.cells}>
          {trainer ? (
            <>
              {hr !== null && <HeartCell value={hr} noContact={noContact} />}
              <Cell id="reading">
                <PowerReading trainer={trainer} {...(live ? { live } : {})} />
              </Cell>
              {!hideCadence && (
                <Cell id="reading">
                  <CadenceReading {...duet} />
                </Cell>
              )}
            </>
          ) : (
            <>
              <Cell id="dial">
                <EffortDial {...duet} bare />
              </Cell>
              {watts && (
                <Cell id="watts">
                  <WattBox
                    label={watts.short ?? watts.label}
                    value={watts.value}
                    testId={watts.testId}
                  />
                </Cell>
              )}
              {!hideCadence && (
                <Cell id="dial">
                  <CadenceDial {...duet} bare />
                </Cell>
              )}
              {hr !== null && <HeartCell value={hr} noContact={noContact} />}
            </>
          )}
        </div>
      </Tile>
      <Tile id="time" testId="block-timer">
        <Clock view={view} paused={paused} short />
      </Tile>
      <div className={styles.stripRail}>
        <Rail view={view} />
      </div>
      <div className={styles.stripNext} data-tile="next">
        {next}
      </div>
    </div>
  );
}

/**
 * Pasek na dole (owner, H16): one tile, one row. The short block axis stands where the next
 * section was, and its heading says what comes next.
 */
export function BarTile({ duet, view, paused, light, next }: StripProps & { next: ReactNode }) {
  const { trainer, hideCadence, reducedMotion } = duet;
  const { position, watts, hr, noContact, alert } = useDuetFacts(duet);
  const { word } = usePosition(view);
  return (
    <Tile id="duet" testId="effort-group" light={light}>
      <Rail view={view} />
      <div className={styles.cells} data-goals={trainer ? 'true' : undefined}>
        <Cell id="time" testId="block-timer">
          <Clock view={view} paused={paused} short />
        </Cell>
        <Cell id="dial">
          <EffortDial {...duet} bare />
        </Cell>
        {watts && (
          <Cell id="watts">
            <WattBox label={watts.short ?? watts.label} value={watts.value} testId={watts.testId} />
          </Cell>
        )}
        {!hideCadence && (
          <Cell id="dial">
            <CadenceDial {...duet} bare />
          </Cell>
        )}
        {alert ? (
          <Cell id="alert">
            <ErgAlert text={alert} />
          </Cell>
        ) : (
          hr !== null && <HeartCell value={hr} noContact={noContact} />
        )}
        {position && (
          <Cell id="position">
            <span className={styles.label}>{word}</span>
            <PositionNow view={view} reducedMotion={reducedMotion} wordless />
          </Cell>
        )}
        <div className={styles.ahead}>{next}</div>
      </div>
    </Tile>
  );
}

/** Focus and Pasek on an upright screen: dial, time, dial; the watts or the heart rate under them. */
export function UprightPanel({ duet, view, paused, light }: StripProps) {
  const { hideCadence, reducedMotion } = duet;
  const { measures, position, watts, hr, noContact, alert } = useDuetFacts(duet);
  const foot = watts || hr !== null || alert;
  return (
    <Tile id="duet" testId="effort-group" light={light}>
      <Rail view={view} />
      <div className={styles.cells} data-goals={measures ? 'true' : undefined}>
        <Cell id="dial">
          <EffortDial {...duet} />
        </Cell>
        <Cell id="time" testId="block-timer">
          <Clock view={view} paused={paused} short />
          {position && <PositionNow view={view} reducedMotion={reducedMotion} wordless />}
        </Cell>
        {!hideCadence && (
          <Cell id="dial">
            <CadenceDial {...duet} />
          </Cell>
        )}
      </div>
      {foot && (
        <div className={styles.panelFoot}>
          {alert ? (
            <ErgAlert text={alert} />
          ) : (
            watts && (
              <WattBox
                label={watts.short ?? watts.label}
                value={watts.value}
                testId={watts.testId}
              />
            )
          )}
          {hr !== null && <HeartRate value={hr} noContact={noContact} />}
        </div>
      )}
    </Tile>
  );
}
