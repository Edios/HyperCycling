import type { CSSProperties, ReactNode } from 'react';
import { targetWatts } from '../../../../domain/effort';
import type { Player } from '../../../../domain/player';
import { useT } from '../../../i18n';
import { formatClock } from '../../format';
import { AXIS_SHORT, type AxisSpan } from '../axis';
import { translateContentText } from '../../content-text';
import { ErgControls } from '../ErgControls';
import { HrTarget } from '../HrTarget';
import { Timeline } from '../Timeline';
import { isGroupRide } from '../v3/model';
import type { HudV3Props } from '../v3/HudV3';
import { RhythmLine } from '../v3/RhythmLine';
import { DuetTile, type DuetProps } from './Duet';
import {
  isBright,
  riderColumns,
  tileOpacity,
  zoneText,
  type Backdrop,
  type HudV4Layout,
} from './model';
import { BarTile, FocusStrip, UprightPanel } from './Strips';
import { sprintCharge } from './sprint';
import {
  GroupTile,
  LAST_SEC,
  NextLine,
  NextTile,
  SprintLight,
  Tile,
  TimeTile,
  type NextProps,
} from './tiles';
import styles from './HudV4.module.css';

export interface HudV4Props extends Omit<
  HudV3Props,
  'layout' | 'custom' | 'glass' | 'rpmIsTarget'
> {
  layout: HudV4Layout;
  /** Focus and Pasek on an upright screen (`portrait` always is). */
  upright?: boolean;
  /** The scene or video behind the HUD; none on the plain background. */
  backdrop?: Backdrop;
  /** The ride stands still: the time tile says so. */
  paused?: boolean;
  /** FTP of the rider on the smart trainer, for the next block's watts. */
  riderFtp?: number;
}

const hasFtp = (p: Player | undefined): p is Player =>
  p !== undefined && Number.isFinite(p.ftp) && p.ftp > 0;

/**
 * The new ride HUD (redesign V3, round 3; the default, flag `tabliczka`): the layouts of the approved mock-up,
 * each with effort and cadence in one tile. Sizes are the mock-up's pixels times `--v4-q`, which
 * follows the HUD's own box, and are capped by the tile they are in.
 */
export function HudV4({
  layout,
  upright: tall = false,
  withPlayers,
  view,
  segments,
  players,
  showsWatts,
  knobCommand = false,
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
}: HudV4Props) {
  const t = useT();
  const group = isGroupRide(players, withPlayers);
  const portrait = layout === 'portrait';
  const upright = portrait || tall;
  // Klasyczny (either way round) fills the screen; the others leave the middle to the scene.
  const free = !portrait && layout !== 'classic';
  const solo = players.length === 1 ? players[0] : undefined;
  const soloFtp = showsWatts && !trainer && hasFtp(solo) ? solo.ftp : undefined;
  const total = segments.reduce((sum, s) => sum + s.durationSec, 0);
  const elapsed = Math.min(Math.max(view.elapsedSec, 0), total);
  const style = {
    '--zone-text': zoneText(view.color),
    '--tile-opacity': `${backdrop ? tileOpacity(backdrop) : 100}%`,
    '--riders': group ? players.length : 0,
    '--rider-rows': group
      ? Math.ceil(players.length / riderColumns(players.length, layout, upright))
      : 0,
  } as CSSProperties;
  const next: NextProps = {
    next: view.next,
    color: view.nextColor,
    trainer,
    riderFtp,
    soloFtp,
  };
  const duet: DuetProps = {
    view,
    ...(live ? { live } : {}),
    ...(trainer ? { trainer } : {}),
    ...(soloFtp !== undefined ? { soloTargetW: targetWatts(soloFtp, view.ftpPct) } : {}),
    hideCadence: hideRpmTile,
    knob: knobCommand,
    reducedMotion,
    ...(cadenceSong ? { getSong: cadenceSong } : {}),
  };
  // Just before a change the list turns to the watts of the next block (half a short block at most).
  const coming =
    view.next !== undefined && view.remainingSec <= Math.min(LAST_SEC, view.durationSec / 2);
  const riders = group && (
    <GroupTile
      players={players}
      ftpPct={coming && view.next ? view.next.ftpPctStart : view.ftpPct}
      coming={coming}
      layout={layout}
      upright={upright}
    />
  );
  const charge = sprintCharge(view);
  const light = <SprintLight charge={charge} reducedMotion={reducedMotion} />;
  const left = t('training.remaining', { time: formatClock(total - elapsed) });
  const elapsedText = t('training.elapsedOf', {
    elapsed: formatClock(Math.floor(elapsed)),
    total: formatClock(total),
  });
  // How much of the block so far was on target (H47); the result itself is the ride's toast.
  const score = trainer?.blockScore != null && trainer.watts !== null && (
    <span className={styles.score} data-testid="block-score">
      {t('training.duet.score', { score: trainer.blockScore })}
    </span>
  );
  const blockName = view.segment.label ? translateContentText(view.segment.label, 'label') : '';
  // The trainer rides a stepped ramp smoothly: no steps to count there.
  const step =
    !trainer && view.stepCount > 1
      ? t('training.step', { n: view.stepIndex + 1, total: view.stepCount })
      : '';
  // Cadence coach: how the rhythm goes is what this ride is about, so it takes the title's place.
  const rhythm = live?.cadence?.rhythm;
  const caption = (
    <div className={styles.caption} data-testid="ride-caption" data-rhythm={!!rhythm || undefined}>
      {rhythm ? (
        <div className={styles.rhythm}>
          <RhythmLine rhythm={rhythm} />
        </div>
      ) : (
        !upright && <b className={styles.title}>{workoutName}</b>
      )}
      {/* The heart rate to hold in this block: the rider's own, so not in front of a group. */}
      {players.length <= 1 && (
        <span className={styles.hrTarget}>
          <HrTarget
            segment={view.segment}
            elapsedInSegSec={view.durationSec - view.remainingSec}
            {...(solo ? { rider: solo } : {})}
          />
        </span>
      )}
      <span className={styles.block}>
        <span data-testid="block-counter">
          {t('training.blockOf', { n: view.index + 1, total: segments.length })}
        </span>
        {blockName && (
          <span className={styles.blockName} data-testid="block-name">{` · ${blockName}`}</span>
        )}
        {step && (
          <span className={styles.blockName}>
            {' · '}
            <span data-testid="step-line">{step}</span>
          </span>
        )}
      </span>
      {score}
      <span className={styles.elapsed}>{elapsedText}</span>
      <strong>{left}</strong>
    </div>
  );
  const song = chip && <div className={styles.chip}>{chip}</div>;
  // The coach's cue and the woken controls; in the board layouts the caption shares their strip.
  const slot = (inside?: ReactNode, beside?: ReactNode) => (
    <div className={styles.slot}>
      <div className={styles.coach} data-testid="coach-slot">
        {coach}
      </div>
      {beside}
      <div className={styles.slotMain}>
        {inside}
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
  );
  const axis = (span?: AxisSpan) => (
    <div className={styles.axis}>
      <Timeline
        segments={segments}
        elapsedSec={view.elapsedSec}
        mode={axisMode}
        {...(span ? { followSpan: span } : {})}
        caption={false}
        levels
        {...(ghost ? { ghost } : {})}
        className={styles.timeline}
      />
    </div>
  );
  // Where the slot is not beside the caption, the song stands in the caption's line.
  const floor = (
    <>
      <div className={styles.floor}>
        {song}
        {caption}
      </div>
      {axis()}
    </>
  );
  const time = <TimeTile view={view} paused={paused} />;
  const duetTile = (
    <Tile id="duet" testId="effort-group" light={light}>
      <DuetTile narrow={layout === 'cockpit' || layout === 'column'} {...duet} />
    </Tile>
  );
  const strip = { duet, view, paused, light };
  const chipRow = upright && chip && <div className={styles.chipRow}>{chip}</div>;

  const parts = (): ReactNode => {
    if (layout === 'cockpit')
      return (
        <>
          <div className={styles.wing} data-side="left">
            {duetTile}
          </div>
          {/* The same plane as the wing above it; on a phone a list of its own between the wings. */}
          {riders && (
            <div className={styles.wing} data-side="left" data-part="riders">
              {riders}
            </div>
          )}
          <div className={styles.wing} data-side="right">
            {time}
            <NextTile {...next} />
          </div>
          {slot()}
          {floor}
        </>
      );
    if (layout === 'column')
      return (
        <>
          <div className={styles.stack}>
            {time}
            {duetTile}
            <NextTile {...next} />
          </div>
          {riders}
          {slot()}
          {floor}
        </>
      );
    if (layout === 'focus' && !upright)
      return (
        <>
          <div className={styles.tab} data-testid="ride-elapsed">
            {elapsedText}
            {score}
          </div>
          <FocusStrip {...strip} next={<NextLine {...next} />} />
          {riders}
          {slot()}
          {floor}
        </>
      );
    if (layout === 'focus')
      return (
        <>
          {chipRow}
          <UprightPanel {...strip} />
          <div className={styles.stripNext} data-tile="next">
            <NextLine {...next} />
          </div>
          {slot()}
          {riders}
          <div className={styles.floor}>{caption}</div>
          {axis()}
        </>
      );
    if (layout === 'bottom' && !upright)
      return (
        <>
          {slot(undefined, song)}
          {riders}
          <BarTile
            {...strip}
            next={
              <>
                <NextLine {...next} tight />
                {axis(AXIS_SHORT)}
                <div className={styles.aheadFoot} data-testid="ride-caption">
                  <span>
                    {axisMode === 'follow' && total > AXIS_SHORT.span
                      ? t('training.duet.minutes', { n: Math.floor(AXIS_SHORT.span / 60) })
                      : formatClock(total)}
                  </span>
                  {score}
                  <strong>{left}</strong>
                </div>
              </>
            }
          />
        </>
      );
    if (layout === 'bottom')
      return (
        <>
          {chipRow}
          {slot()}
          {riders}
          <UprightPanel {...strip} />
          <div className={styles.stripNext} data-tile="next">
            <NextLine {...next} />
          </div>
          <div className={styles.axisRow}>
            {axis()}
            {score}
            <span data-testid="ride-caption">{`−${formatClock(total - elapsed)}`}</span>
          </div>
        </>
      );
    return (
      <>
        {chipRow}
        {time}
        {duetTile}
        {riders}
        <NextTile {...next} />
        {slot(caption, !portrait && song)}
        {axis()}
      </>
    );
  };

  return (
    <div
      className={`${styles.root} ${free ? styles.free : styles.board}`}
      data-testid={
        layout !== 'classic' ? `layout-${layout}` : group ? 'layout-players' : 'layout-solo'
      }
      data-hud="v4"
      data-layout={layout}
      data-upright={upright || undefined}
      data-material={backdrop ? 'glass' : 'solid'}
      data-bright={(backdrop && isBright(backdrop)) || undefined}
      data-players={group}
      data-crowd={(group && players.length > 3) || undefined}
      data-grid={(group && players.length > 5) || undefined}
      data-full={(group && players.length > 10) || undefined}
      data-paused={paused || undefined}
      data-sprint={charge?.state}
      data-trainer={trainer ? 'true' : undefined}
      data-watts={soloFtp !== undefined || (!trainer && live?.power !== undefined) || undefined}
      data-strap={(!trainer && live?.hr !== undefined) || undefined}
      style={style}
    >
      <div className={styles.lay}>{parts()}</div>
    </div>
  );
}
