import { useMemo, type CSSProperties } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DEFAULT_EFFORT_TABLE } from '../../domain/effort';
import { ergTargetWatts, powerLevel } from '../../domain/erg';
import type { Player } from '../../domain/player';
import { flattenWorkout } from '../../domain/segments';
import { getWorkout } from '../data/builtin';
import { localizedText } from '../data/localized';
import { useLang } from '../i18n';
import { ControlsBar } from '../training/ControlsBar';
import { defaultAxisMode } from '../training/hud/axis';
import { CoachOverlay } from '../training/hud/CoachOverlay';
import type { TrainerHud } from '../training/hud/ErgControls';
import { HudV4 } from '../training/hud/v4/HudV4';
import { v4LayoutFor } from '../training/hud/v4/model';
import type { LiveMeasures } from '../training/live-measures';
import styles from '../training/TrainingScreen.module.css';
import { useMediaQuery } from '../training/useMediaQuery';
import { buildTrainingView } from '../training/view';

const FTP = 250;
/** The riders of the approved mock-up, with their FTP. */
const RIDERS: readonly (readonly [string, number])[] = [
  ['Ania', 190],
  ['Bartek', 230],
  ['Celina', 175],
  ['Darek', 260],
  ['Ewa', 205],
  ['Filip', 240],
  ['Gosia', 160],
  ['Hubert', 280],
  ['Iza', 185],
  ['Janek', 250],
  ['Kasia M.', 170],
  ['Kasia W.', 195],
  ['Leszek', 235],
  ['Magda', 180],
  ['Norbert', 265],
  ['Ola', 165],
];

const LAYOUTS = ['classic', 'cockpit', 'column', 'focus', 'bottom'] as const;

const noop = (): void => undefined;

/**
 * Developer page: the new ride HUD on sample data, the moment of the ride the approved mock-up
 * draws, so the two can be laid side by side. Query: `bike` knob | power | trainer, `riders`
 * 1..16 (power only), `state` normal | soon | sprint | cue | pause | lost | strap, `rpm` and `w` the trainer's
 * readings, `scene=1` glass tiles, `block` and `left` another moment (block number, seconds left),
 * `layout` classic | cockpit | column | focus | bottom.
 */
export function DevHud() {
  const [params] = useSearchParams();
  const [lang] = useLang();
  const portrait = useMediaQuery('(max-width: 1100px) and (orientation: portrait)');
  const phone = useMediaQuery('(max-width: 760px), (max-height: 500px)');
  const workout = getWorkout('climb-and-attack') ?? getWorkout('demo-mixed');
  const segments = useMemo(
    () => (workout ? flattenWorkout(workout, DEFAULT_EFFORT_TABLE) : []),
    [workout],
  );
  const number = (key: string, fallback: number): number => {
    const raw = params.get(key);
    const n = raw === null ? NaN : Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };
  const kind = LAYOUTS.find((k) => k === params.get('layout')) ?? 'classic';
  const bike = params.get('bike') ?? 'power';
  const state = params.get('state') ?? 'normal';
  const paused = state === 'pause';
  const lost = state === 'lost';
  const strapOff = state === 'strap';
  const sprint = state === 'sprint';
  const index = Math.min(segments.length, Math.max(1, number('block', sprint ? 13 : 12))) - 1;
  const segment = segments[index];
  if (!segment || !workout) return null;
  const left = Math.min(
    segment.durationSec,
    number('left', state === 'soon' ? 4 : sprint ? 13 : 84),
  );
  const view = buildTrainingView(
    segments,
    {
      status: paused ? 'paused' : 'running',
      segmentIndex: index,
      segmentElapsedSec: segment.durationSec - left,
      segmentRemainingSec: left,
      workoutElapsedSec: segment.startSec + segment.durationSec - left,
    },
    DEFAULT_EFFORT_TABLE,
  );
  if (!view) return null;

  const isTrainer = bike === 'trainer';
  const count = bike === 'power' ? Math.min(16, Math.max(1, number('riders', 1))) : 1;
  const players: Player[] =
    count === 1
      ? [{ id: 'me', name: 'Mirek', ftp: FTP }]
      : RIDERS.slice(0, count).map(([name, ftp]) => ({ id: name, name, ftp }));
  const watts = lost ? null : number('w', 209);
  const rpm = lost ? null : number('rpm', 71);
  const targetW = ergTargetWatts({ ftp: FTP, ftpPct: view.ftpPct });
  const target = view.segment.rpm ?? null;
  const trainer: TrainerHud | undefined = isTrainer
    ? {
        watts,
        targetW,
        level: powerLevel(watts, FTP),
        targetLevel: powerLevel(targetW, FTP),
        status: 'erg',
        enabled: true,
        biasPct: 0,
        blockScore: lost ? null : strapOff ? 100 : 87,
        onToggle: noop,
        onNudge: noop,
        onRetry: noop,
      }
    : undefined;
  const live: LiveMeasures | undefined = isTrainer
    ? {
        signal: lost ? 'stale' : 'live',
        cadence: {
          rpm,
          target,
          judgement: null,
          ...(target === null ? {} : { band: { low: target - 5, high: target + 5 } }),
        },
        hr: strapOff
          ? { bpm: null, zone: null, noContact: true }
          : { bpm: 148, zone: 3, noContact: false },
      }
    : undefined;
  const axisMode = kind === 'bottom' ? 'follow' : defaultAxisMode(phone);
  const scene = params.get('scene') === '1';
  // Still by default, for screenshots; `motion=1` as in a ride.
  const calm = params.get('motion') !== '1';
  const style = {
    '--zone': view.color,
    ...(scene ? { background: 'linear-gradient(160deg, #04050c, #1b1f6b 45%, #05060f)' } : {}),
  } as CSSProperties;
  return (
    <div className={styles.root} data-theme="dark" data-testid="dev-hud" style={style}>
      <div className={styles.topbar} aria-hidden="true" />
      <div className={styles.layout}>
        <HudV4
          layout={v4LayoutFor(kind, portrait)}
          upright={portrait}
          view={view}
          segments={segments}
          players={players}
          withPlayers
          showsWatts={bike !== 'knob'}
          knobCommand={!isTrainer}
          hideRpmTile={false}
          reducedMotion={calm}
          paused={paused}
          workoutName={localizedText(workout, lang).name}
          axisMode={axisMode}
          riderFtp={FTP}
          {...(trainer ? { trainer } : {})}
          {...(live ? { live } : {})}
          {...(scene ? { backdrop: 'neon-tunnel' as const } : {})}
          controls={
            <ControlsBar
              status={paused ? 'paused' : 'running'}
              muted={false}
              hidden={!paused}
              hasPlayers={count > 1}
              onPrev={noop}
              onToggle={noop}
              onNext={noop}
              onMute={noop}
              onFullscreen={noop}
              onPlayers={noop}
              onMenu={noop}
              quickOpen={false}
              onQuick={noop}
              axisMode={axisMode}
              onAxis={noop}
            />
          }
          coach={
            state === 'cue' || state === 'soon' ? (
              <CoachOverlay
                cue={{ kind: 'pre', change: 'attack', inSec: 4 }}
                cueKey={1}
                color={view.color}
                reducedMotion
              />
            ) : null
          }
        />
      </div>
    </div>
  );
}
