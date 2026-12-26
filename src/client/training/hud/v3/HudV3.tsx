import type { CSSProperties, ReactNode } from 'react';
import { targetWatts } from '../../../../domain/effort';
import { Timeline } from '../Timeline';
import type { AxisMode, GhostPoint } from '../axis';
import type { BasicLayoutProps } from '../../layouts/types';
import type { SongBeat } from '../../../../domain/cadence-pulse';
import { GRID_COLS, GRID_ROWS, type BlockPlacement, type HudBlockId } from './custom-layout';
import { isGroupRide, type HudV3Layout } from './model';
import {
  CadenceZone,
  hasCadence,
  FocusZone,
  HeartZone,
  NextZone,
  PowerZone,
  RidersZone,
  TimeZone,
} from './zones';
import styles from './HudV3.module.css';

export interface HudV3Props extends BasicLayoutProps {
  layout: HudV3Layout;
  /** The riders panel is switched on (it shows only in a group ride). */
  withPlayers: boolean;
  /** The song label (group S): left of the controls; a strip at the top in portrait. */
  chip?: ReactNode;
  /** Block axis: the whole ride or following it (R9). */
  axisMode?: AxisMode;
  /** Actual power so far, drawn over the axis (R9). */
  ghost?: readonly GhostPoint[];
  /**
   * The rider's own layout (R15): where each block sits on the grid. Ignored on a phone in
   * portrait, which keeps its one layout; without it the chosen base layout is drawn.
   */
  custom?: readonly BlockPlacement[];
  /** The beat grid of the song playing now (with music); the cadence ring takes its phase. */
  cadenceSong?: () => SongBeat | null;
}

/** Focus (review v3) draws the axis a little thinner: the one tile is what the room reads. */
const FOCUS_AXIS_K = 0.8;

/**
 * HUD v3 (redesign R8): the ride screen in five zones - 1 training data (ring with effort or power,
 * cadence, heart rate), 2 next block, 3 block time, 4 riders (group rides), 5 block axis with the
 * total time above it - plus the coach command on its own reserved plate. One markup per layout;
 * sizes follow the HUD's own box (container units), so the music player column or band and any
 * screen size need no extra rules. The material comes from the screen root: solid panels on
 * Basic, semi-transparent glass over World, Experience and YouTube.
 */
export function HudV3({
  layout,
  withPlayers,
  view,
  segments,
  players,
  showsWatts,
  knobCommand = false,
  rpmIsTarget,
  hideRpmTile,
  reducedMotion,
  glass,
  workoutName,
  controls,
  coach,
  live,
  trainer,
  chip,
  axisMode = 'fixed',
  ghost,
  custom,
  cadenceSong,
}: HudV3Props) {
  const own = custom && layout !== 'portrait' ? custom : null;
  // Focus (review v3): one big tile for a group on a big screen, with the coach and the axis.
  const focus = layout === 'focus' && !own;
  const shown = {
    cadence: !focus,
    hr: !focus,
    next: !focus,
  };
  const group = isGroupRide(players, withPlayers) && !focus;
  const solo = players.length === 1 ? players[0] : undefined;
  const soloTargetW =
    showsWatts && !trainer && solo && Number.isFinite(solo.ftp) && solo.ftp > 0
      ? targetWatts(solo.ftp, view.ftpPct)
      : undefined;
  const motion = !reducedMotion;

  const power = (
    <PowerZone
      view={view}
      {...(trainer ? { trainer } : {})}
      {...(live ? { live } : {})}
      showsWatts={showsWatts}
      {...(soloTargetW !== undefined ? { soloTargetW } : {})}
      knobCommand={knobCommand}
      // A group shares the screen: one rider's HR zone would mislead the rest (audit A6).
      hrTarget={players.length <= 1}
      {...(solo ? { rider: solo } : {})}
      motion={motion}
      glass={glass}
    />
  );
  const cadence =
    shown.cadence && hasCadence(view.segment.rpm, !hideRpmTile, live) ? (
      <CadenceZone
        {...(view.segment.rpm !== undefined ? { rpm: view.segment.rpm } : {})}
        isTarget={rpmIsTarget}
        {...(live ? { live } : {})}
        ring={!live?.cadence && !trainer}
        reducedMotion={reducedMotion}
        {...(cadenceSong ? { getSong: cadenceSong } : {})}
      />
    ) : null;
  const heart = shown.hr && live?.hr ? <HeartZone hr={live.hr} /> : null;
  const metrics =
    cadence || heart ? (
      <div className={styles.duo} data-count={(cadence ? 1 : 0) + (heart ? 1 : 0)}>
        {cadence}
        {heart}
      </div>
    ) : null;
  const next = shown.next ? <NextZone {...(view.next ? { next: view.next } : {})} /> : null;
  const time = <TimeZone view={view} layout={layout} reducedMotion={reducedMotion} />;
  const riders = group ? (
    <RidersZone
      players={players}
      ftpPct={view.ftpPct}
      effort={view.effort}
      showsWatts={showsWatts}
      row={layout === 'portrait'}
    />
  ) : null;
  const coachSlot = (
    <div className={styles.coach} data-testid="coach-slot">
      {coach}
    </div>
  );
  const axisK = focus ? FOCUS_AXIS_K : 1;
  const axis = (
    <div className={styles.ax} style={{ '--axk': axisK } as CSSProperties}>
      <Timeline
        segments={segments}
        elapsedSec={view.elapsedSec}
        blockIndex={view.index}
        title={workoutName}
        mode={axisMode}
        {...(ghost ? { ghost } : {})}
        className={styles.timeline}
      />
    </div>
  );

  let body;
  if (own) {
    const blocks: Record<HudBlockId, ReactNode> = {
      power,
      time,
      next,
      cadence,
      hr: heart,
      riders,
      coach: coachSlot,
    };
    body = (
      <div className={styles.cgrid} data-testid="hud-custom-grid">
        {own.map((it) => (
          <div
            key={it.id}
            className={`${styles.col} ${styles.cell}`}
            data-block={it.id}
            data-place={`${it.x},${it.y},${it.w},${it.h}`}
            style={{
              gridColumn: `${it.x + 1} / span ${it.w}`,
              gridRow: `${it.y + 1} / span ${it.h}`,
            }}
          >
            {blocks[it.id]}
          </div>
        ))}
      </div>
    );
  } else if (focus) {
    body = (
      <>
        <div className={`${styles.col} ${styles.c}`}>
          <FocusZone
            view={view}
            reducedMotion={reducedMotion}
            knobCommand={knobCommand}
            {...(cadenceSong ? { getSong: cadenceSong } : {})}
          />
        </div>
        {coachSlot}
      </>
    );
  } else if (layout === 'portrait') {
    body = (
      <>
        <div className={styles.tp}>{time}</div>
        <div className={`${styles.col} ${styles.c}`}>{power}</div>
        {coachSlot}
        {/* Cadence and heart rate big, side by side; the next block a tile of its own under them
            (owner, review v3: a phone is ridden alone, the group row is gone). */}
        {(cadence || heart) && (
          <div className={styles.mrow} data-cols={(cadence ? 1 : 0) + (heart ? 1 : 0)}>
            {cadence}
            {heart}
          </div>
        )}
        {next && <div className={styles.nxrow}>{next}</div>}
        {riders && <div className={styles.rdrow}>{riders}</div>}
      </>
    );
  } else if (layout === 'classic') {
    body = (
      <>
        <div className={`${styles.col} ${styles.l}`}>
          {time}
          {riders}
        </div>
        <div className={`${styles.col} ${styles.c}`}>{power}</div>
        <div className={`${styles.col} ${styles.r}`}>
          {metrics}
          {next}
        </div>
        {coachSlot}
      </>
    );
  } else if (layout === 'bottom') {
    body = (
      <>
        {/* H1 (experimental): every tile in one band at the bottom, around a narrower axis; the
            coach on top, the group in the top right as in Kolumna; the rest of the screen free. */}
        {coachSlot}
        {riders && <div className={`${styles.col} ${styles.r}`}>{riders}</div>}
        <div className={`${styles.col} ${styles.bp}`}>{power}</div>
        {(cadence || heart) && (
          <div
            className={`${styles.col} ${styles.bm}`}
            data-count={(cadence ? 1 : 0) + (heart ? 1 : 0)}
          >
            {cadence}
            {heart}
          </div>
        )}
        <div className={`${styles.col} ${styles.bt}`}>{time}</div>
        {next && <div className={`${styles.col} ${styles.bn}`}>{next}</div>}
      </>
    );
  } else if (layout === 'cockpit') {
    body = (
      <>
        <div className={`${styles.col} ${styles.l}`}>
          {power}
          {metrics}
        </div>
        <div className={`${styles.col} ${styles.c}`}>{coachSlot}</div>
        <div className={`${styles.col} ${styles.r}`}>
          {time}
          {next}
          {riders}
        </div>
      </>
    );
  } else {
    body = (
      <>
        {/* Kolumna (owner sketch, review v3 V6): ALL the ride data in one column on the left -
            effort, cadence and heart rate side by side, the next section; the coach on top of the
            free middle (the video); the time and the group on the right. In the markup the next
            section is in the right column: the left one takes it by grid area, except on a phone
            held sideways, where two columns of flexible tiles are what fits. */}
        <div className={`${styles.col} ${styles.l}`}>
          {power}
          {metrics}
        </div>
        {coachSlot}
        <div className={`${styles.col} ${styles.r}`}>
          {time}
          {next}
          {riders}
        </div>
      </>
    );
  }

  const testId = own
    ? 'layout-custom'
    : layout === 'classic'
      ? group
        ? 'layout-players'
        : 'layout-solo'
      : `layout-${layout}`;
  const drawn = own ? 'custom' : layout;
  return (
    <div
      className={styles.root}
      data-testid={testId}
      data-hud="v3"
      data-layout={drawn}
      data-material={glass ? 'glass' : 'solid'}
      data-players={group}
      data-chip={chip ? 'true' : undefined}
      data-focus={focus || undefined}
      data-measures={cadence !== null || heart !== null}
      data-live={live !== undefined}
      data-trainer={trainer ? 'true' : undefined}
      data-rider-in-power={(!!live?.power || !!trainer) && players.length <= 1}
    >
      {glass && <div className={styles.edge} aria-hidden="true" />}
      <div
        className={`${styles.lay} ${styles[`L-${drawn}`]}`}
        style={own ? ({ '--gc': GRID_COLS, '--gr': GRID_ROWS } as CSSProperties) : undefined}
      >
        {body}
        <div className={styles.controls}>
          {chip && <div className={styles.chipSlot}>{chip}</div>}
          {controls}
        </div>
        {axis}
      </div>
    </div>
  );
}
