import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { publishDiagScene } from '../diagnostics/scene';
import { cinemaMode, rejectCinema } from '../world/cinema';
import { WorldCanvas } from '../world/WorldCanvas';
import { resolveWorld } from '../world/world-options';
import type { FrameInput, WorldTheme } from '../world/world';
import { flagEnabled, musicClockEnabled, sceneKitEnabled } from '../world/flags';
import { ALL_LAYERS } from '../../domain/living-road';
import { ALL_POSTFX } from '../world/world';
import { createSongClock } from '../world/song-clock';
import { getExperience } from '../data/builtin';
import { directorPlanFor } from '../data/director';
import { directorCuePlan } from '../../domain/director';
import { resolveChapters } from '../../domain/experience';
import { MusicPlayerDock } from '../music/MusicPlayerDock';
import { useMusicPlayerShown } from '../music/useMusicPlayerShown';
import { useMediaQuery } from './useMediaQuery';
import { useMusicDirector } from '../music/useMusicDirector';
import { rememberInRide } from '../setup/ride-memory';
import { Toast, ToastStack } from '../ui/Toast';
import { getSettingsSnapshot } from '../data/useSettings';
import { isSpotifyUsable } from '../music/spotify/shared';
import { spotifyErrorKey } from '../music/spotify/messages';
import { isSpotifyError } from '../music/spotify/errors';
import { parseYoutubeUrl } from '../youtube/parseYoutubeUrl';
import { YouTubeBackground, type YoutubeFailure } from '../youtube/YouTubeBackground';
import {
  layoutChoices,
  defaultLayout,
  pickedLayout,
  nextLayout,
  plainTilesOf,
  storedHud,
  supportsRiders,
  type LayoutKind,
} from './overlay-layouts';
import { usePhoneShape } from './usePhoneShape';
import { ridersHintKey } from '../setup/model';
import {
  bikeKindOf,
  bikeOf,
  bikeShowsWatts,
  hasKnob,
  bikePairsTrainer,
  showsHands,
} from '../../domain/bike';
import {
  resolveResistanceMode,
  resolveTrainerSettings,
  type SessionConfig,
} from '../../domain/settings';
import {
  Navigate,
  UNSAFE_DataRouterContext,
  useBlocker,
  useLocation,
  useNavigate,
  type Blocker,
} from 'react-router-dom';
import {
  buildCuePlan,
  cuePlanAt,
  cueForTransition,
  stepPreCue,
  type CoachCue,
} from '../../domain/coach';
import { hasFinisher } from '../../domain/finisher';
import type { TrackRef } from '../../domain/workout';
import { useSettings } from '../data/useSettings';
import { useLang, useT } from '../i18n';
import { localizedText } from '../data/localized';
import { ControlsBar } from './ControlsBar';
import { EndDialog } from './EndDialog';
import { NowPlaying } from './NowPlaying';
import { DeviceParts, RideSheet, ScreenParts, SoundParts, type RideSheetId } from './RideSheet';
import { withLiveChoice, youtubeUrlFor } from './quick-settings';
import { CoachOverlay } from './hud/CoachOverlay';
import { ChoreoCall } from './hud/ChoreoCall';
import { Countdown } from './hud/Countdown';
import { EdgeFlash } from './hud/EdgeFlash';
import { HudV3 } from './hud/v3/HudV3';
import { HudV4 } from './hud/v4/HudV4';
import { cueNow, type GivenCue } from './hud/v4/cue';
import { v4LayoutFor, type Backdrop } from './hud/v4/model';
import { AXIS_PHONE_QUERY, defaultAxisMode, type AxisMode } from './hud/axis';
import { useGhostLine } from './useGhostLine';
import { hudLayoutFor } from './hud/v3/model';
import {
  activeSlot,
  deviceClassOf,
  loadHudLayouts,
  saveHudLayouts,
  setActive,
} from './hud/v3/custom-layout';
import { HUD_LAYOUT_EDITOR } from './hud/editor/flag';
import { bindTrainingKeys, type TrainingKeyActions } from './keyboard';
import { PHONE_QUERY, phoneRidesAlone, soloReason } from './solo';
import type { SongBeat } from '../../domain/cadence-pulse';
import { bindMediaSession, browserMediaSession } from './media-session';
import { ShortcutsHelp } from './ShortcutsHelp';
import { useLastResult, type LastResult } from './last-result';
import { autostartRequested, consumeAutostart, keepForAgain } from './ride-again';
import { setupPath } from '../summary/model';
import { formatClock } from './format';
import { backTarget, originStore, readOrigin } from './ride-origin';
import { subscribeSessionEvents, useSessionStore, type SessionRuntime } from './session-store';
import { createSound, sectionSound, type Sound } from './sound';
import { useIdleHide } from './useIdleHide';
import { useToastClearance } from './useToastClearance';
import { useReducedMotion } from './useReducedMotion';
import { useSessionLoop } from './useSessionLoop';
import { pausesAtStandstill, useStandstillPause } from './useStandstillPause';
import { TrainerRiderToast } from './TrainerRiderToast';
import { useTrainerRider } from './useTrainerRider';
import { useCoachVoice } from '../voice/useCoachVoice';
import { hiddenPauseAction, isMobileDevice, watchPageHidden } from './hidden-pause';
import { buildTrainingView } from './view';
import { buildLiveMeasures } from './live-measures';
import { useDeviceStore, useDevicesState, useLiveSnapshot } from '../devices/useDevices';
import { liveMetricsFor } from '../devices/live-metrics';
import { ergTargetWatts, isSprint, powerLevel } from '../../domain/erg';
import { useErg } from './useErg';
import type { ExecutionTracker } from '../../domain/execution';
import { useExecution } from './useExecution';
import { useRideRecorder } from './useRideRecorder';
import { useRhythmLive } from './useRhythmLive';
import { isCadenceCoach, RHYTHM_BAND_RPM } from '../../domain/cadence-coach';
import { buildRideRecord, loadRideBlocks } from './ride-recorder';
import type { RideEventKind } from '../../domain/ride';
import { newId } from '../../domain/ids';
import { suggestCountTowardPlan } from '../../domain/plan';
import { hrTargetFor } from '../../domain/hr-zones';
import styles from './TrainingScreen.module.css';

const CONTROLS_HIDE_MS = 3000;
/** Music warnings carry instructions (open Spotify...), so they stay longer than other toasts. */
const MUSIC_WARNING_MS = 8000;
/** The background fell back silently: the toast explaining why must outlast the layout switch. */
/** The longest a ride waits for its first song once the countdown is over (owner's rule). */
const MUSIC_HOLD_SEC = 5;
const FALLBACK_TOAST_MS = 8000;

/**
 * Asks before browser Back / Forward leaves a started ride. Only mounted under a data router
 * (useBlocker needs one); the plain-router tests render without it.
 */
function LeaveGuard({
  shouldBlock,
  onBlocked,
}: {
  shouldBlock: () => boolean;
  onBlocked: (blocker: Blocker) => void;
}) {
  const blocker = useBlocker(shouldBlock);
  useEffect(() => {
    if (blocker.state === 'blocked') onBlocked(blocker);
  }, [blocker, onBlocked]);
  return null;
}

/** Route /train. Redirects home when no session is loaded. */
export function TrainingScreen() {
  const runtime = useSessionStore((s) => s.runtime);
  const { loaded } = useSettings();
  useSessionLoop();
  if (!runtime) return <Navigate to="/" replace />;
  if (!loaded) return null;
  return <ActiveTraining runtime={runtime} />;
}

/** True on a touch-first device (no fine pointer): no keyboard, so no Space hint. */
function isTouch(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
}

/** Closes the open block and returns the summary's execution part, if anything was scored. */
function executionSummary(tracker: ExecutionTracker): Pick<LastResult, 'execution'> {
  tracker.closeBlock();
  const total = tracker.total();
  if (total === null) return {};
  return {
    execution: {
      total,
      blocks: tracker
        .results()
        .map(({ segmentIndex, score, met }) => ({ segmentIndex, score, met })),
    },
  };
}

/** Plus the 3 s until the link reads "stale": about 10 s of silence before the auto-pause. */
const AUTO_PAUSE_AFTER_STALE_MS = 7000;
/** Riding without the trainer: this long after the app gave up reconnecting, it tries again. */
const WITHOUT_TRAINER_RETRY_MS = 15_000;
/** The notes about riding without the trainer leave the ride after this; back on every pause. */
const WITHOUT_TRAINER_NOTE_MS = 8000;
/**
 * The FTP test's note about free resistance comes this long before the block and is gone when it
 * starts, so it never covers − and + (the chip says it for the whole block).
 */
const FREE_TEST_AHEAD_SEC = 15;
const FREE_TEST_NOTE_MS = 12_000;
/** Time to answer "who is riding?" from the saddle; it is back on every pause. */
const TRAINER_RIDER_NOTE_MS = 30_000;

function ActiveTraining({ runtime }: { runtime: SessionRuntime }) {
  const t = useT();
  const [lang] = useLang();
  const navigate = useNavigate();
  const { settings, updateSettings } = useSettings();
  const state = useSessionStore((s) => s.state);
  const muted = useSessionStore((s) => s.muted);
  const reducedMotion = useReducedMotion() || settings.effectsIntensity === 0;
  const controlsIdle = useIdleHide(CONTROLS_HIDE_MS);

  const hasPlayers = runtime.players.length > 0;
  const wantsWorld = runtime.config.background === 'world';
  // WebGL missing or the world failed to start: Basic (dark) for the rest of the session.
  const [worldFailed, setWorldFailed] = useState(false);
  const [unavailableDismissed, setUnavailableDismissed] = useState(false);
  const world = wantsWorld && !worldFailed;
  // Automatic quality switched to low for this session (the canvas reports it once).
  const [autoLowered, setAutoLowered] = useState(false);
  const [autoToastDismissed, setAutoToastDismissed] = useState(false);
  // Cinematic or Light is settled when the ride opens; a slow Cinematic goes back to Light once.
  const [cinema] = useState(() => cinemaMode(settings));
  const [cinemaLost, setCinemaLost] = useState(false);
  const effectiveQuality =
    settings.worldQuality === 'auto' ? (autoLowered ? 'low' : 'high') : settings.worldQuality;
  // A video that cannot be played (or a link that cannot be read) also means Basic (dark).
  const youtubeTarget = useMemo(
    () =>
      runtime.config.background === 'youtube' && runtime.config.youtubeUrl
        ? parseYoutubeUrl(runtime.config.youtubeUrl)
        : null,
    [runtime.config.background, runtime.config.youtubeUrl],
  );
  const wantsYoutube = runtime.config.background === 'youtube';
  const [youtubeFailure, setYoutubeFailure] = useState<YoutubeFailure | undefined>();
  const [youtubeToastDismissed, setYoutubeToastDismissed] = useState(false);
  const youtube = youtubeFailure === undefined ? youtubeTarget : null;
  const wantsOverlay = wantsWorld || wantsYoutube;
  const overlay = world || youtube !== null;
  const onYoutubeFail = useCallback((reason: YoutubeFailure) => setYoutubeFailure(reason), []);
  // An Experience carries its own background; its Screen sheet has Lite instead.
  const isExperience = runtime.options?.experienceId !== undefined;
  // HUD v3: a stored layout v3 no longer offers (Corners, Minimal) opens the background's default.
  const [picked, setPicked] = useState<LayoutKind | undefined>(() =>
    pickedLayout(runtime.config.hud, runtime.config.background, isExperience),
  );
  // With nothing picked the default follows the phone, also when it is turned mid-ride.
  const phoneShape = usePhoneShape();
  const [newHud] = useState(() => flagEnabled('tabliczka'));
  // A group of the new HUD: Kokpit is its default on Basic too, so Classic is stored outright.
  const v4Group = newHud && runtime.players.length > 1;
  const kind =
    picked ?? defaultLayout(runtime.config.background, isExperience, v4Group, phoneShape, newHud);
  // Saved Solo means "no riders panel"; every other stored layout shows riders when there are any.
  const [showPlayers, setShowPlayers] = useState(
    hasPlayers && (runtime.config.showRiders ?? runtime.config.hud !== 'solo'),
  );
  // A track that cannot be played only shows a notice; the workout carries on.
  const [musicWarning, setMusicWarning] = useState<{ id: number; message: string } | null>(null);
  const musicWarningCount = useRef(0);
  const onMusicWarning = useCallback(
    (track: TrackRef, error?: unknown) => {
      // A Spotify track with no provider at all means the user never connected (or cleared) it.
      const notConnected =
        track.provider === 'spotify' &&
        !isSpotifyError(error) &&
        !isSpotifyUsable(getSettingsSnapshot().spotify);
      const key = notConnected ? 'music.error.notConnected' : spotifyErrorKey(error);
      setMusicWarning({
        id: ++musicWarningCount.current,
        message: t(key, { title: track.title || t('music.unknownTrack') }),
      });
    },
    [t],
  );
  const [nowPlaying, setNowPlaying] = useState<TrackRef | null>(null);
  // The browser waits for a tap before it lets the music play (phones, mostly).
  const [musicBlocked, setMusicBlocked] = useState(false);
  // Beeps, cues and world are per ride (Setup / quick settings); Settings only supplies defaults.
  const soundsOn = runtime.options?.sounds ?? settings.sounds;
  const coachOn = runtime.options?.coach ?? settings.coach;
  const worldId = runtime.options?.world ?? settings.worldScene;
  const musicAudible = soundsOn && !muted;
  const playerSlot = useRef<HTMLDivElement>(null);
  // On a mobile device the player starts off (the rider's own choice always wins).
  const portraitPhone = useMediaQuery('(max-width: 760px) and (orientation: portrait)');
  // A tablet held upright (768 x 1024) gets the portrait HUD too: the landscape layouts size from
  // the width there and left tiny text in huge empty tiles (HUD audit).
  const tabletPortrait = useMediaQuery(
    '(min-width: 761px) and (max-width: 1100px) and (orientation: portrait)',
  );
  // Block axis (R9): a phone (either way round) follows the ride, a PC shows all of it; the
  // rider's choice (the Screen sheet, before or during the ride) is a setting and wins.
  const phoneScreen = useMediaQuery(AXIS_PHONE_QUERY);
  const phone = useMediaQuery(PHONE_QUERY);
  const [axisChoice, setAxisChoice] = useState<AxisMode | null>(null);
  // The new HUD's Pasek has room for a short axis only: it follows the ride on every screen.
  const autoAxis = newHud && kind === 'bottom' ? 'follow' : defaultAxisMode(phoneScreen);
  const axisMode = axisChoice ?? settings.axisMode ?? autoAxis;
  // Own layouts (R15) of this screen, kept on the device: none saved, nothing changes. Picking a
  // layout of the menu or H switches the own one off for this ride.
  const [hudLayouts, setHudLayouts] = useState(loadHudLayouts);
  const hudDevice = deviceClassOf(portraitPhone, phoneScreen);
  const [ownOff, setOwnOff] = useState(false);
  // Off with the editor (review v3): a layout saved earlier is not drawn either.
  const ownSlot = ownOff || !HUD_LAYOUT_EDITOR ? null : activeSlot(hudLayouts, hudDevice);
  const pickOwnLayout = useCallback(
    (index: number | null): void => {
      if (!hudDevice) return;
      const next = setActive(hudLayouts, hudDevice, index);
      saveHudLayouts(next);
      setHudLayouts(next);
      setOwnOff(false);
    },
    [hudLayouts, hudDevice, setOwnOff],
  );
  const pickAxis = useCallback(
    (next: AxisMode): void => {
      setAxisChoice(next); // holds for this ride also when the setting cannot be stored
      void updateSettings({ axisMode: next }).catch((err) =>
        console.warn('Saving the axis choice failed', err),
      );
    },
    [updateSettings],
  );
  const playerShown = useMusicPlayerShown();
  const setPlayerShown = useCallback(
    (on: boolean): void => {
      void updateSettings({ showMusicPlayer: on }).catch((err) =>
        console.warn('Saving the music player choice failed', err),
      );
    },
    [updateSettings],
  );
  const music = useMusicDirector(runtime, onMusicWarning, {
    volume: musicAudible ? 1 : 0,
    onPlaying: setNowPlaying,
    onBlocked: setMusicBlocked,
    getPlayerSlot: () => playerSlot.current,
  });
  // The beat grid of the song playing now, for the cadence ring's phase (review v3).
  const songPosition = music.songPosition;
  const cadenceSong = useCallback((): SongBeat | null => {
    const pos = songPosition();
    const grid = pos?.track.choreo;
    return pos && grid ? { bpm: grid.bpm, downbeatSec: grid.downbeatSec, songSec: pos.sec } : null;
  }, [songPosition]);
  const rootRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  });
  const [flash, setFlash] = useState(0);
  const [cue, setCue] = useState<{ given: GivenCue | null; key: number }>({ given: null, key: 0 });
  const giveCue = useCallback((c: CoachCue) => {
    const { state: now, runtime: rt } = useSessionStore.getState();
    const given: GivenCue = {
      cue: c,
      atSec: now.workoutElapsedSec,
      block: now.segmentIndex,
      blockSec: rt?.segments[now.segmentIndex]?.durationSec ?? 0,
    };
    setCue((prev) => ({ given, key: prev.key + 1 }));
  }, []);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [sheet, setSheet] = useState<RideSheetId | null>(null);
  // On a phone or an upright tablet an open sheet lies over the control bar and stands in for it.
  const sheetOverBar = phoneScreen || tabletPortrait;
  const [sessionYoutubeUrl, setSessionYoutubeUrl] = useState(runtime.config.youtubeUrl);
  const pausedByDialog = useRef(false);
  const ended = useRef(false);
  const startedAt = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (startedAt.current === undefined && state.status !== 'idle') {
      startedAt.current = new Date().toISOString();
    }
  }, [state.status]);
  // The store is emptied only once the screen is gone, so leaving never bounces through "/".
  useEffect(
    () => () => {
      const s = useSessionStore.getState();
      if (ended.current) s.stop();
      // Leaving without ending: do not keep running invisibly; the runtime stays for resuming.
      else if (s.state.status === 'running' || s.state.status === 'countdown') s.pause();
    },
    [],
  );

  const sound = useMemo<Sound>(() => createSound(), []);
  useEffect(() => () => sound.dispose(), [sound]);
  useEffect(() => {
    sound.setEnabled(soundsOn && !muted);
  }, [sound, soundsOn, muted]);

  // Live trainer and strap values. They update from notifications, not from the render loop; the
  // memo rebuilds only when a shown value or the block's target changes.
  const linkSnapshot = useLiveSnapshot();
  // A trainer counts from its first data in this ride. Until then (being connected on this screen,
  // or already lost when the ride began) the ride is one without it, and nothing pauses it.
  const [trainerSeen, setTrainerSeen] = useState(
    linkSnapshot.trainer === 'live' || linkSnapshot.trainer === 'stale',
  );
  if (trainerSeen ? linkSnapshot.trainer === 'off' : linkSnapshot.trainer === 'live') {
    setTrainerSeen(!trainerSeen);
  }
  const trainerWaiting = !trainerSeen && linkSnapshot.trainer !== 'live';
  const liveSnapshot = useMemo(
    () =>
      trainerWaiting
        ? { ...linkSnapshot, trainer: 'off' as const, powerW: null, cadenceRpm: null }
        : linkSnapshot,
    [trainerWaiting, linkSnapshot],
  );
  // The trainer went silent and the rider chose to go on without it: until its signal is back the
  // ride is one on effort 1-10, as if no trainer was there, and nothing pauses it.
  const [withoutTrainer, setWithoutTrainer] = useState(false);
  const shownSnapshot = useMemo(
    () =>
      withoutTrainer
        ? { ...liveSnapshot, trainer: 'off' as const, powerW: null, cadenceRpm: null }
        : liveSnapshot,
    [withoutTrainer, liveSnapshot],
  );
  // The trainer follows the rider picked for this ride, not the "me" profile (decision D3, 26.12).
  const { rider, loaded: ridersLoaded } = useTrainerRider(runtime.players);
  const riderFtp = rider && Number.isFinite(rider.ftp) && rider.ftp > 0 ? rider.ftp : undefined;
  // The setup's rule: the switch or a trainer that is connected (a fresh profile has no switch).
  const showsWatts =
    !withoutTrainer && bikeShowsWatts(settings.equipment, liveSnapshot.trainer !== 'off');
  const trainerSettings = useMemo(() => resolveTrainerSettings(settings), [settings]);
  // Why the next pause happens, for the ride recording (auto-pause, stop on the trainer).
  const pauseReason = useRef<RideEventKind | null>(null);
  const releaseStandstillRef = useRef<(() => void) | null>(null);
  const onDeviceStop = useCallback((running: boolean) => {
    if (running) pauseReason.current = 'deviceStop';
    // Stopped on the trainer while paused at a standstill: only a tap may bring the load back.
    else releaseStandstillRef.current?.();
  }, []);
  const { driver: erg, snapshot: ergSnap } = useErg(runtime, riderFtp, trainerSettings, {
    onDeviceStop,
    held: withoutTrainer,
    waiting: trainerWaiting,
  });
  // Smart trainer mode: a trainer is (or was) connected and the bike shows watts.
  const trainerPresent = liveSnapshot.trainer !== 'off' && erg !== null && ergSnap !== null;
  const trainerMode = showsWatts && trainerPresent;
  const handsOn = showsHands(settings, trainerMode);
  const view = useMemo(
    () => buildTrainingView(runtime.segments, state, settings.effortTable, handsOn),
    [runtime.segments, state, settings.effortTable, handsOn],
  );
  const sprint =
    view !== undefined && trainerSettings.sprintMode && isSprint(view.segment) && trainerMode;
  // The measured part of an FTP test on a trainer: no target, the rider sets the resistance.
  const freeTest = trainerMode && view?.segment.freeTest === true;
  // The test block to tell about: the coming one, or this one when the rider skipped into it.
  const freeNoteFor =
    trainerMode && view
      ? freeTest
        ? view.index
        : view.next?.freeTest && view.remainingSec <= FREE_TEST_AHEAD_SEC
          ? view.index + 1
          : -1
      : -1;
  /** Index of the test block whose note was already shown (2 x 8 has two). */
  const [freeNoteDone, setFreeNoteDone] = useState(-1);
  const targetW =
    view && riderFtp !== undefined && !sprint && !freeTest
      ? ergTargetWatts({ ftp: riderFtp, ftpPct: view.ftpPct, biasPct: ergSnap?.biasPct ?? 0 })
      : null;
  const targetRpm = view?.segment.rpm;
  const hrMax = rider?.hrMax;
  // The block's HR zone in bpm for the range bar (D22); primitives keep the memo stable.
  const hrZoneBpm = view
    ? hrTargetFor(view.segment, view.durationSec - view.remainingSec, hrMax)?.bpm
    : undefined;
  const hrLow = hrZoneBpm?.min;
  const hrHigh = hrZoneBpm?.max;
  const hrBand = useMemo(
    () => (hrLow !== undefined && hrHigh !== undefined ? { low: hrLow, high: hrHigh } : undefined),
    [hrLow, hrHigh],
  );
  const live = useMemo(
    () =>
      buildLiveMeasures(shownSnapshot, {
        showsWatts,
        targetW,
        targetRpm,
        hrMax,
        powerInRing: trainerMode,
        ...(hrBand ? { hrBand } : {}),
      }),
    [shownSnapshot, showsWatts, targetW, targetRpm, hrMax, trainerMode, hrBand],
  );
  const effortTable = settings.effortTable;
  // Execution score (D21), sampled every second (see useExecution): a block result shows when the
  // block ends, the total goes to the summary.
  // A ride resumed after a reload or from another screen carries on with its kept recording.
  const [resumedRide] = useState(() => state.status !== 'idle' || state.workoutElapsedSec > 0);
  const rideId = runtime.rideId ?? runtime.workout.id;
  const [closedBefore] = useState(() => (resumedRide ? loadRideBlocks(rideId) : []));
  const {
    tracker: execution,
    blockScore,
    blockResult,
    dismissBlockResult,
  } = useExecution(
    {
      active: trainerMode && state.status === 'running',
      segmentIndex: view?.index ?? -1,
      powerW: liveSnapshot.powerW,
      targetW,
    },
    { closedBefore },
  );

  // Ride recording (T6): power, cadence and HR every second of riding, with or without a trainer.
  // Power of each second from the raw readings (FIT / Coach), not the HUD's 3 s average.
  const deviceStore = useDeviceStore();
  const devices = useDevicesState(deviceStore);
  const readPowerW = useCallback(() => liveMetricsFor(deviceStore).secondPowerW(), [deviceStore]);
  const readRawPowerW = useCallback(() => liveMetricsFor(deviceStore).rawPowerW(), [deviceStore]);
  const ride = useRideRecorder(
    {
      status: state.status,
      trainerLink: liveSnapshot.trainer,
      readPowerW,
      cadenceRpm: liveSnapshot.cadenceRpm,
      hrBpm: liveSnapshot.hrBpm,
      targetW,
      segmentIndex: view?.index ?? 0,
      ergEnabled: trainerMode && ergSnap ? ergSnap.enabled : null,
    },
    {
      rideId,
      resumed: resumedRide,
      pauseReasonRef: pauseReason,
      blocks: () => execution.results(),
      rider: { ftp: riderFtp ?? null, hrMax: hrMax ?? null },
    },
  );

  // Cadence coach: the rhythm of the ride so far, from the recording, only with a cadence source.
  const rhythm = useRhythmLive(
    ride.recorder,
    runtime.segments,
    isCadenceCoach(runtime.workout) && liveSnapshot.trainer !== 'off',
  );
  // The bar's band is the one the rhythm is scored on (±3 rpm), so green on the bar is a hit.
  const liveView = useMemo(() => {
    const c = live?.cadence;
    if (!live || !c || !rhythm) return live;
    const band =
      c.target === null
        ? c.band
        : { low: c.target - RHYTHM_BAND_RPM, high: c.target + RHYTHM_BAND_RPM };
    return { ...live, cadence: { ...c, ...(band ? { band } : {}), rhythm } };
  }, [live, rhythm]);

  // The ghost line over the axis (R9): actual power, with a trainer, while riding.
  const ghost = useGhostLine({
    active: trainerMode && state.status === 'running',
    elapsedSec: view?.elapsedSec ?? 0,
    watts: liveSnapshot.powerW,
    ftp: riderFtp,
    table: effortTable,
  });

  const trainerHud = useMemo(() => {
    if (!trainerMode || !erg || !ergSnap || riderFtp === undefined) return undefined;
    return {
      watts: liveSnapshot.powerW,
      targetW,
      level: powerLevel(liveSnapshot.powerW, riderFtp, effortTable),
      targetLevel: powerLevel(targetW, riderFtp, effortTable),
      status: ergSnap.status,
      enabled: ergSnap.enabled,
      biasPct: ergSnap.biasPct,
      freePct: ergSnap.freePct,
      blockScore,
      onToggle: () => erg.setEnabled(!erg.getSnapshot().enabled),
      onNudge: (steps: number) => erg.nudge(steps),
      onRetry: () => erg.retry(),
    };
  }, [trainerMode, erg, ergSnap, riderFtp, liveSnapshot.powerW, targetW, effortTable, blockScore]);

  // Auto-pause (owner decision): the trainer stays silent for ~10 s during a ride → pause with a
  // clear message; resume by itself when the signal is back. (The link reads "stale" after 3 s.)
  // One failure pauses once: any resume by the rider after that means "ride without the trainer".
  const autoPausedRef = useRef(false);
  const [autoPauseNotice, setAutoPauseNotice] = useState(false);
  const [withoutNoteDone, setWithoutNoteDone] = useState(false);
  const [riderNoteDone, setRiderNoteDone] = useState(false);
  const [groupNoteDone, setGroupNoteDone] = useState(false);
  // The last note about a trainer that is not connected that had its time on screen.
  const [trainerNoteDone, setTrainerNoteDone] = useState<string | null>(null);
  const signalBad = trainerPresent && liveSnapshot.trainer !== 'live';
  const signalLive = liveSnapshot.trainer === 'live';
  const engineStatus = state.status;
  const trainerLost = liveSnapshot.trainer === 'lost';
  if (!signalBad && !confirmEnd && (autoPauseNotice || withoutTrainer || withoutNoteDone)) {
    // The signal is back: the trainer takes over, and its next failure is a new one. (Not behind
    // the exit question: the signal may go again before it is answered.)
    setAutoPauseNotice(false);
    setWithoutTrainer(false);
    setWithoutNoteDone(false);
  } else if (signalBad && autoPauseNotice && !withoutTrainer && engineStatus === 'running') {
    setWithoutTrainer(true); // resumed by the rider (button, Space, the "Resume" card)
  }
  useEffect(() => {
    if (!signalBad) {
      // The exit question is open: the ride must not start behind it, it goes on once that closes.
      if (confirmEnd) return;
      if (autoPausedRef.current) {
        autoPausedRef.current = false;
        const session = useSessionStore.getState();
        // Only data resumes the ride: a trainer that was disconnected leaves it paused.
        if (signalLive && session.state.status === 'paused') session.resume();
      }
      return;
    }
    if (engineStatus !== 'running') return;
    // Riding again: a later pause is the rider's own, the returning signal must not end it.
    autoPausedRef.current = false;
    if (withoutTrainer) return;
    const id = setTimeout(() => {
      const session = useSessionStore.getState();
      if (session.state.status !== 'running') return;
      pauseReason.current = 'autoPause';
      session.pause();
      autoPausedRef.current = true;
      setAutoPauseNotice(true);
    }, AUTO_PAUSE_AFTER_STALE_MS);
    return () => clearTimeout(id);
  }, [signalBad, signalLive, engineStatus, withoutTrainer, confirmEnd]);
  // The note promises that the trainer takes over when it is back: keep trying for as long as the
  // ride goes on without it. In a pause the note offers Reconnect instead, and stays still.
  useEffect(() => {
    if (!withoutTrainer || !trainerLost || engineStatus !== 'running') return;
    const id = setTimeout(() => void deviceStore.reconnect('trainer'), WITHOUT_TRAINER_RETRY_MS);
    return () => clearTimeout(id);
  }, [withoutTrainer, trainerLost, engineStatus, deviceStore]);
  const rideWithoutTrainer = useCallback(() => {
    setWithoutTrainer(true);
    const session = useSessionStore.getState();
    if (session.state.status === 'paused') session.resume();
  }, []);

  // The rider stopped pedalling (owner decision, K6): pause, and go on when they pedal again. Only
  // with a measured cadence, and not in a group, where the others are still riding.
  const {
    paused: standstill,
    pausedRef: standstillRef,
    release: releaseStandstill,
  } = useStandstillPause({
    status: engineStatus,
    cadenceRpm: shownSnapshot.cadenceRpm,
    readRawPowerW,
    allowed: runtime.players.length <= 1 && pausesAtStandstill(view?.segment),
    hold: confirmEnd,
    pauseReasonRef: pauseReason,
  });
  useEffect(() => {
    releaseStandstillRef.current = releaseStandstill;
  }, [releaseStandstill]);

  // On a phone the ride pauses when the app leaves the screen (bug #17): the phone silences the
  // music then and only a tap plays it again, so the "Resume" card waits for that tap.
  const [hiddenPaused, setHiddenPausedState] = useState(false);
  const hiddenPausedRef = useRef(false);
  // The store changes every frame while riding: React is told only when the flag flips.
  const setHiddenPaused = useCallback((on: boolean) => {
    if (hiddenPausedRef.current === on) return;
    hiddenPausedRef.current = on;
    setHiddenPausedState(on);
  }, []);
  useEffect(() => {
    const offHidden = watchPageHidden(document, window, () => {
      const session = useSessionStore.getState();
      const action = hiddenPauseAction({
        mobile: isMobileDevice(),
        status: session.state.status,
        trainerAutoPaused: autoPausedRef.current || standstillRef.current,
      });
      if (action === 'none') return;
      // Pausing a countdown cancels it back to idle: Start waits for the rider.
      if (action !== 'takeOver') session.pause();
      if (action === 'cancelCountdown') return;
      autoPausedRef.current = false;
      releaseStandstill();
      setHiddenPaused(true);
    });
    // Resumed some other way (controls, Space, the end dialog): the card goes away.
    const offStore = useSessionStore.subscribe((s) => {
      if (s.state.status !== 'paused') setHiddenPaused(false);
    });
    return () => {
      offHidden();
      offStore();
    };
  }, [setHiddenPaused, standstillRef, releaseStandstill]);
  // The computer slept during the ride: it is paused where that began, and the same card says so.
  useEffect(
    () =>
      subscribeSessionEvents((e) => {
        if (e.type !== 'suspended') return;
        autoPausedRef.current = false;
        releaseStandstill();
        setHiddenPaused(true);
      }),
    [setHiddenPaused, releaseStandstill],
  );
  const resumeFromHidden = useCallback(() => {
    sound.unlock();
    setHiddenPaused(false);
    const session = useSessionStore.getState();
    if (session.state.status === 'paused') session.resume();
  }, [sound, setHiddenPaused]);

  // Pre-cue for the next step of a stepped ramp ("In 5 s: add resistance"), once per step.
  const lastStepCue = useRef<string | undefined>(undefined);
  useEffect(() => {
    // Step pre-cues tell a knob rider to turn the knob; in trainer mode ERG does it (review #113).
    if (!coachOn || trainerMode || state.status !== 'running') return;
    const seg = runtime.segments[state.segmentIndex];
    if (!seg) return;
    const pre = stepPreCue(seg, state.segmentElapsedSec);
    if (!pre || pre.key === lastStepCue.current) return;
    lastStepCue.current = pre.key;
    giveCue(pre.cue);
  }, [
    coachOn,
    giveCue,
    trainerMode,
    runtime.segments,
    state.status,
    state.segmentIndex,
    state.segmentElapsedSec,
  ]);

  // M2 script: announcement, closing and silence notice, driven by the workout clock (not frames).
  // With a director script its short texts are the announcements instead; the command at the
  // change itself ("Stand up!") stays.
  const directorPlan = useMemo(() => {
    const id = runtime.options?.experienceId;
    return id ? directorPlanFor(id, runtime.workout, runtime.segments) : undefined;
  }, [runtime.options?.experienceId, runtime.workout, runtime.segments]);
  const cuePlan = useMemo(
    () =>
      directorPlan
        ? directorCuePlan(directorPlan, lang)
        : buildCuePlan(runtime.segments, {
            numericCadence: settings.equipment.showsCadence,
            ...(runtime.workout.silenceLastSec
              ? { silenceLastSec: runtime.workout.silenceLastSec }
              : {}),
          }),
    [
      directorPlan,
      lang,
      runtime.segments,
      runtime.workout.silenceLastSec,
      settings.equipment.showsCadence,
    ],
  );
  const lastPlanKey = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!coachOn || state.status !== 'running') return;
    const hit = cuePlanAt(cuePlan, state.workoutElapsedSec);
    if (!hit || hit.key === lastPlanKey.current) return;
    lastPlanKey.current = hit.key;
    giveCue(hit.cue);
  }, [coachOn, giveCue, cuePlan, state.status, state.workoutElapsedSec]);

  // The spoken coach (on by default). Without on-screen cues a live instructor leads: no voice.
  useCoachVoice({
    runtime,
    active: soundsOn && !muted && coachOn,
    trainerMode,
    ergStatus: ergSnap?.status,
    musicHeard: runtime.config.music && nowPlaying !== null,
    music,
  });

  const leave = useCallback(
    (reachedEnd: boolean) => {
      const s = useSessionStore.getState();
      const rt = s.runtime;
      if (!rt || ended.current) return;
      const total = rt.segments.reduce((sum, seg) => sum + seg.durationSec, 0);
      const reachedSec = reachedEnd ? total : Math.min(s.state.workoutElapsedSec, total);
      const riddenSec = s.state.riddenSec ?? reachedSec;
      const exec = executionSummary(execution);
      const logId = rt.rideId ?? newId();
      const started = startedAt.current ?? new Date().toISOString();
      const rideRecord = buildRideRecord(ride.recorder.data(), {
        id: logId,
        workoutId: rt.workout.id,
        startedAt: started,
        endedAt: new Date().toISOString(),
        ftp: riderFtp ?? null,
        hrMax: hrMax ?? null,
        blocks: execution.results(),
      });
      ride.finish();
      useLastResult.getState().set({
        workout: rt.workout,
        riddenSec,
        reachedSec,
        // Skipping through to the end is not a completed ride.
        completed: reachedEnd && suggestCountTowardPlan(riddenSec, total),
        config: rt.config,
        players: rt.players,
        startedAt: started,
        ...(rt.plan ? { plan: rt.plan } : {}),
        ...(rt.options?.experienceId ? { experienceId: rt.options.experienceId } : {}),
        ...(rt.options?.setupExtraOf ? { extraOf: rt.options.setupExtraOf } : {}),
        ...exec,
        logId,
        ...(rideRecord ? { ride: rideRecord } : {}),
      });
      ended.current = true;
      keepForAgain(rt); // "Ride again" on the summary: the same workout and settings
      navigate('/summary');
    },
    [navigate, execution, ride, riderFtp, hrMax],
  );

  /** Leave without a summary, back to the tab the ride came from; the unmount cleanup drops it. */
  const leaveWithoutSaving = useCallback(() => {
    const rt = useSessionStore.getState().runtime;
    ended.current = true;
    ride.finish();
    navigate(
      backTarget(readOrigin(originStore()), {
        experience: rt?.options?.experienceId !== undefined,
        plan: rt?.plan !== undefined,
      }).to,
    );
  }, [navigate, ride]);

  /** Where "Cancel" leads when the ride was started by a "Ride" button (-1: one step back). */
  const location = useLocation();
  const [cancelTo] = useState(
    () => (location.state as { cancelTo?: string | -1 } | null)?.cancelTo,
  );
  /** "Cancel" in the countdown, "Back" in the waiting room: nothing saved. */
  const backToSetup = useCallback(() => {
    const rt = useSessionStore.getState().runtime;
    if (!rt) return;
    ended.current = true;
    ride.finish();
    // Straight from a "Ride" button: back to where it was pressed, not to the setup.
    if (cancelTo === -1) return void navigate(-1);
    if (cancelTo !== undefined) return void navigate(cancelTo, { replace: true });
    const experienceId = rt.options?.setupExperienceId;
    navigate(
      setupPath({
        workout: rt.workout,
        ...(rt.plan ? { plan: rt.plan } : {}),
        ...(experienceId ? { experienceId } : {}),
        ...(rt.options?.setupExtraOf ? { extraOf: rt.options.setupExtraOf } : {}),
      }),
      { replace: true, ...(hasFinisher(rt.workout) ? { state: { tabata: true } } : {}) },
    );
  }, [navigate, ride, cancelTo]);

  // Engine events: beeps, edge flash, coach cue, finish.
  useEffect(() => {
    const { segments } = runtime;
    // The engine has no event for the start of the ride: the countdown giving way is it.
    const offStart = useSessionStore.subscribe(({ state }, prev) => {
      if (prev.state.status === 'countdown' && state.status === 'running') sound.segment('go');
    });
    const offEvents = subscribeSessionEvents((e) => {
      if (e.type === 'countdownTick') {
        sound.tick();
      } else if (e.type === 'segmentChanged') {
        if (!e.skipped) sound.segment(sectionSound(segments[e.from], segments[e.to]));
        setFlash((n) => n + 1);
        const next = segments[e.to];
        if (coachOn && next) {
          const c = cueForTransition(segments[e.from], next, {
            numericCadence: settings.equipment.showsCadence,
          });
          if (c) giveCue(c);
        }
      } else if (e.type === 'finished') {
        sound.finish();
        leave(true);
      }
    });
    return () => {
      offStart();
      offEvents();
    };
  }, [runtime, sound, coachOn, giveCue, settings.equipment.showsCadence, leave]);

  // The first song loads from the rider's tap on; the ride waits for it a few seconds at most.
  const preloadMusic = music.preload;
  const musicHold = useMemo(
    () => ({ maxSec: MUSIC_HOLD_SEC, wanted: music.worthWaiting }),
    [music.worthWaiting],
  );
  // A group waits in the waiting room for its Start and then goes at once; a solo ride counts down.
  const group = runtime.players.length > 1;
  const toggle = useCallback(() => {
    sound.unlock();
    const s = useSessionStore.getState();
    switch (s.state.status) {
      case 'idle':
        preloadMusic();
        s.start(group ? 0 : undefined, musicHold);
        break;
      case 'paused':
        s.resume();
        break;
      case 'running':
      case 'countdown': // pausing a countdown cancels it back to idle
        s.pause();
        break;
      case 'finished':
        break;
    }
  }, [sound, group, preloadMusic, musicHold]);

  // The single Start (setup, "Ride again"): straight into the countdown, 3 s on a phone and 10 s
  // on a big screen (once; never after a reload). A group stays in its waiting room.
  // Deferred a tick, so a development double mount (StrictMode) cannot pause it again at once.
  const [starting, setStarting] = useState(() => autostartRequested() && !group);
  useEffect(() => {
    const id = setTimeout(() => {
      setStarting(false);
      const s = useSessionStore.getState();
      if (!consumeAutostart() || s.state.status !== 'idle') return;
      preloadMusic(); // a group's song loads while it waits in its room
      if (group) return;
      sound.unlock();
      s.start(window.matchMedia?.(PHONE_QUERY).matches ? 3 : 10, musicHold);
    }, 0);
    return () => clearTimeout(id);
  }, [sound, group, preloadMusic, musicHold]);

  const openEnd = useCallback(() => {
    const s = useSessionStore.getState();
    const status = s.state.status;
    // Asked to leave before the countdown began: it must not start behind the question.
    consumeAutostart();
    setStarting(false);
    pausedByDialog.current = status === 'running';
    // Pausing a countdown cancels it back to idle; Resume then returns to the Start prompt.
    if (status === 'running' || status === 'countdown') s.pause();
    setConfirmEnd(true);
  }, []);

  // Browser Back / Forward during a started ride opens the same exit question.
  const dataRouter = useContext(UNSAFE_DataRouterContext) !== null;
  const blockedNav = useRef<Blocker | null>(null);
  const shouldBlockNav = useCallback(
    () => !ended.current && useSessionStore.getState().state.status !== 'idle',
    [],
  );
  const onNavBlocked = useCallback(
    (blocker: Blocker) => {
      const already = blockedNav.current !== null;
      blockedNav.current = blocker;
      if (!already) openEnd();
    },
    [openEnd],
  );

  const resumeFromDialog = useCallback(() => {
    blockedNav.current?.reset?.();
    blockedNav.current = null;
    setConfirmEnd(false);
    if (pausedByDialog.current) useSessionStore.getState().resume();
    pausedByDialog.current = false;
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void document.documentElement.requestFullscreen().catch(() => undefined);
  }, []);

  // A background that fell back to Basic always shows the plain tiles, as before.
  const renderKind: LayoutKind = wantsOverlay && !overlay ? 'classic' : kind;
  // Focus is chosen for a room and reads well upright too: it stays.
  const hudLayout = hudLayoutFor(
    renderKind,
    portraitPhone || (tabletPortrait && renderKind !== 'focus'),
  );
  // The new HUD is the default; `?tabliczka=0` keeps HUD v3.
  const v4Layout =
    newHud && !ownSlot ? v4LayoutFor(renderKind, portraitPhone || tabletPortrait) : null;
  const cueShown = cueNow(cue.given, state.workoutElapsedSec, state.segmentIndex) !== null;
  useToastClearance(
    rootRef,
    v4Layout !== null,
    `${v4Layout}-${portraitPhone || tabletPortrait}-${cueShown}-${controlsIdle}-${state.status}`,
  );
  // Focus of the new HUD lists the riders too.
  const roomForRiders = useCallback(
    (k: LayoutKind): boolean => supportsRiders(k) || (newHud && k === 'focus'),
    [newHud],
  );
  // A phone or a smart trainer is a solo ride (review v3): never a group panel there, except in the
  // new HUD's phone layouts. A phone in portrait draws its one layout whatever was picked.
  const solo = soloReason(phone && phoneRidesAlone(v4Layout !== null), trainerHud !== undefined);
  // Without watts on the bikes the riders panel would show bare names with nothing to read
  // (the effort target is the same for everyone and already in the ring): no panel (audit A2).
  const playersOn =
    showPlayers && hasPlayers && (roomForRiders(kind) || portraitPhone) && !solo && showsWatts;
  // Classic tiles with a single rider: the effort ring already shows the target, so the riders
  // column (and its toggle) would only repeat it on a quarter of the screen.
  // HUD v3 shows the riders zone only in a group ride (two riders or more).
  const soloTiles = runtime.players.length === 1;
  const ridersAvailable = hasPlayers && !soloTiles && !solo && showsWatts;

  const bike = runtime.options?.bike;
  const background = runtime.config.background;
  const togglePlayers = useCallback(() => {
    if (!ridersAvailable) return;
    if (playersOn) {
      setShowPlayers(false);
      rememberInRide(bike, { showRiders: false });
      return;
    }
    // Focus has no riders panel: showing them switches to Klasyczny.
    if (!roomForRiders(kind)) {
      setPicked('classic');
      const hud = storedHud('classic', true, plainTilesOf(background, isExperience, v4Group));
      rememberInRide(bike, { hud });
    }
    setShowPlayers(true);
    rememberInRide(bike, { showRiders: true });
  }, [ridersAvailable, playersOn, roomForRiders, kind, bike, background, isExperience, v4Group]);

  const ownOn = ownSlot !== null;
  const cycleLayout = useCallback(() => {
    // With an own layout on screen, H first brings back the chosen one, then cycles as before.
    if (ownOn) {
      setOwnOff(true);
      return;
    }
    const next = nextLayout(kind, background, isExperience);
    setPicked(next);
    const hud = storedHud(
      next,
      playersOn && roomForRiders(next),
      plainTilesOf(background, isExperience, v4Group),
    );
    rememberInRide(bike, { hud });
  }, [background, isExperience, v4Group, ownOn, setOwnOff, kind, playersOn, roomForRiders, bike]);

  // An Experience's theme for the Scenes world; built once per ride, not per frame.
  const experienceId = runtime.options?.experienceId;
  // Scene Kit (flag `sceneKit`, off by default): the living road and the Experience moments.
  const livingRoad = useMemo(() => (sceneKitEnabled() ? ALL_LAYERS : undefined), []);
  const worldTheme = useMemo((): WorldTheme | undefined => {
    const exp = experienceId ? getExperience(experienceId) : undefined;
    if (!exp || exp.worldTheme.theme === 'abstract') return undefined;
    // Scene Kit moments and transitions only with the `sceneKit` flag: without it the chapters
    // are exactly what they were (look and start), so the ride looks as before.
    const kit = livingRoad !== undefined;
    const chapters = resolveChapters(exp, runtime.workout).map((c) =>
      kit ? c : { startSec: c.startSec, look: c.look },
    );
    return { id: exp.worldTheme.theme, chapters };
  }, [experienceId, runtime.workout, livingRoad]);
  const isDesert = worldTheme?.id === 'desert';
  // both Experience themes have it (the canvas ignores it in a world that does not)
  const cinemaNow = worldTheme && !cinemaLost ? cinema : undefined;
  // The world's music clock (flag `musicClock`, off by default): beat and part of a song with a
  // cue sheet. Without the flag the clock is never read and the world runs exactly as before.
  const songClock = useMemo(
    () => (musicClockEnabled() ? createSongClock(songPosition) : undefined),
    [songPosition],
  );
  const getFrameInput = useCallback((): FrameInput => {
    const state = useSessionStore.getState().state;
    const clock =
      songClock && state.status === 'running' ? songClock(performance.now()) : undefined;
    return {
      segments: runtime.segments,
      state,
      table: settingsRef.current.effortTable,
      theme: worldTheme,
      ...(clock ? { music: clock } : {}),
      ...(livingRoad ? { road: livingRoad, postFx: ALL_POSTFX } : {}),
      ...(directorPlan ? { director: directorPlan } : {}),
    };
  }, [runtime.segments, worldTheme, songClock, livingRoad, directorPlan]);
  const motionOn = !reducedMotion;
  const onSway = useCallback((x: number, y: number) => {
    const el = rootRef.current;
    if (!el) return;
    el.style.setProperty('--sx', `${x.toFixed(1)}px`);
    el.style.setProperty('--sy', `${y.toFixed(1)}px`);
  }, []);
  useEffect(() => {
    if (motionOn) return;
    rootRef.current?.style.removeProperty('--sx');
    rootRef.current?.style.removeProperty('--sy');
  }, [motionOn]);

  const youtubeUrl = youtubeUrlFor(sessionYoutubeUrl, settings.recentYoutubeUrls);

  /** Applies a live background / layout choice to this ride only; saved defaults stay untouched. */
  const applyChoice = useCallback(
    (bg: SessionConfig['background'], hud: SessionConfig['hud'], url: string | undefined) => {
      useSessionStore.getState().setConfig(withLiveChoice(runtime.config, bg, hud, url));
    },
    [runtime.config],
  );

  const changeBackground = (bg: SessionConfig['background']): void => {
    if (bg === background) return;
    const url = bg === 'youtube' ? youtubeUrl : undefined;
    if (bg === 'youtube' && !url) return;
    // A fresh choice gets a fresh try: earlier failures belonged to the previous background.
    setWorldFailed(false);
    setUnavailableDismissed(false);
    setYoutubeFailure(undefined);
    setYoutubeToastDismissed(false);
    // HUD v3: every layout works on every background, and each background opens with its own
    // default (Basic Classic, World and Experience Cockpit, YouTube Column).
    setPicked(undefined);
    if (url) setSessionYoutubeUrl(url);
    // The World's default is stored as "nothing picked", so it can follow the phone.
    const hud =
      bg === 'world' || isExperience
        ? 'players'
        : storedHud(defaultLayout(bg, false, v4Group), playersOn, plainTilesOf(bg, false, v4Group));
    applyChoice(bg, hud, url);
    // An Experience's "Lite" is for this ride: it always opens on its scenes.
    if (!isExperience) {
      rememberInRide(bike, { background: bg, hud, ...(url ? { youtubeUrl: url } : {}) });
    }
  };

  const changeLayout = (next: LayoutKind): void => {
    setOwnOff(true);
    setPicked(next);
    const hud = storedHud(
      next,
      playersOn && roomForRiders(next),
      plainTilesOf(background, isExperience, v4Group),
    );
    rememberInRide(bike, { hud });
    applyChoice(background, hud, background === 'youtube' ? youtubeUrl : undefined);
  };

  // ± the trainer's load from the keys and remotes: only while the ±5 % buttons show (ERG on).
  const ergStatus = ergSnap?.status;
  const ergEnabled = ergSnap?.enabled === true;
  const nudgeOk =
    trainerHud !== undefined &&
    (ergEnabled || ergSnap?.freePct != null) &&
    ergStatus !== 'unsupported' &&
    ergStatus !== 'blocked' &&
    ergStatus !== 'ftpInvalid';
  const [helpOpen, setHelpOpen] = useState(false);
  const skipSong = music.skip;

  // What each key does now. The listener below is bound once and reads this, so a render never
  // swaps the listener: a key pressed while React was swapping it (it flushes pending effects at
  // the start of a key event) reached neither the old nor the new one and was lost.
  const store = useSessionStore.getState;
  const keyActions: TrainingKeyActions = {
    toggle,
    prev: () => store().prev(),
    next: () => store().next(),
    togglePlayers,
    cycleLayout,
    fullscreen: toggleFullscreen,
    mute: () => store().toggleMute(),
    nextSong: () => void skipSong(),
    ...(nudgeOk && erg ? { harder: () => erg.nudge(1), easier: () => erg.nudge(-1) } : {}),
    help: () => setHelpOpen(true),
    // Esc closes the open sheet first; with nothing open it asks how to leave.
    escape: sheet ? () => setSheet(null) : openEnd,
  };
  const keyActionsRef = useRef(keyActions);
  useLayoutEffect(() => {
    keyActionsRef.current = keyActions;
  });
  // Bound before the screen paints: a plain effect may run after, and a key was lost.
  useLayoutEffect(() => {
    if (confirmEnd || helpOpen) return;
    const live = (name: keyof TrainingKeyActions) => () => keyActionsRef.current[name]?.();
    const unbind = bindTrainingKeys(window, {
      toggle: live('toggle'),
      prev: live('prev'),
      next: live('next'),
      togglePlayers: live('togglePlayers'),
      cycleLayout: live('cycleLayout'),
      fullscreen: live('fullscreen'),
      mute: live('mute'),
      nextSong: live('nextSong'),
      harder: live('harder'),
      easier: live('easier'),
      help: live('help'),
      escape: live('escape'),
    });
    // Marked on the page: automated rides wait for it (it goes while a dialog has the keys).
    document.documentElement.dataset.rideKeys = 'on';
    return () => {
      unbind();
      delete document.documentElement.dataset.rideKeys;
    };
  }, [confirmEnd, helpOpen]);

  // Bluetooth remotes, headphone buttons and the system media controls (Media Session API).
  const hasMusic = runtime.config.music;
  useEffect(
    () =>
      bindMediaSession(browserMediaSession(), {
        play: () => {
          const st = useSessionStore.getState().state.status;
          if (st === 'idle' || st === 'paused') toggle();
        },
        pause: () => {
          if (useSessionStore.getState().state.status === 'running') toggle();
        },
        nextSong: hasMusic ? () => void skipSong() : undefined,
      }),
    [toggle, skipSong, hasMusic],
  );

  // The global Diagnostics overlay (Root) shows what is drawn behind the HUD; nothing when off.
  const diagOn = settings.diagnostics === true;
  const hasYoutube = youtube !== null;
  useEffect(() => {
    if (!diagOn) return;
    publishDiagScene({
      scene: world
        ? `${t('setup.backgroundWorld')} / ${resolveWorld(worldId)}`
        : t(hasYoutube ? 'setup.backgroundYoutube' : 'setup.backgroundBasic'),
      quality: world ? (cinemaNow ? 'cinema' : effectiveQuality) : undefined,
    });
    return () => publishDiagScene(null);
  }, [diagOn, world, worldId, hasYoutube, effectiveQuality, cinemaNow, t]);

  if (!view) return null;

  const status = state.status;
  const hideControls = controlsIdle && status === 'running' && sheet === null;
  const holdN = status === 'countdown' ? state.startHold : undefined;
  // 0 = a group's Start, which has no countdown.
  const countdownN = holdN ?? (status === 'countdown' ? state.startCountdown || null : null);
  const workoutName = localizedText(runtime.workout, lang).name;
  const first = runtime.segments[0];
  const firstBlock = first
    ? t('training.firstBlock', {
        effort: first.effortStart,
        time: formatClock(first.durationSec),
      }) + (first.rpm !== undefined ? `, ${first.rpm} RPM` : '')
    : '';

  const controls = (
    <ControlsBar
      status={status}
      muted={muted}
      hidden={hideControls}
      covered={sheet !== null && sheetOverBar}
      sheet={sheet}
      onPrev={() => useSessionStore.getState().prev()}
      onToggle={toggle}
      onNext={() => useSessionStore.getState().next()}
      onSheet={(id) => setSheet((open) => (open === id ? null : id))}
      onEnd={openEnd}
    />
  );
  const coach = (
    <CoachOverlay
      cue={cue.given?.cue ?? null}
      cueKey={cue.key}
      color={view.color}
      reducedMotion={reducedMotion}
      {...(v4Layout ? { now: cueNow(cue.given, state.workoutElapsedSec, state.segmentIndex) } : {})}
    />
  );
  const tiled = renderKind === 'classic';
  const layoutProps = {
    view,
    segments: runtime.segments,
    players: runtime.players,
    showsWatts,
    // With a smart trainer in control there is no knob to turn: no relative knob commands.
    knobCommand:
      !trainerHud && hasKnob(bikeKindOf(resolveResistanceMode(settings), settings.equipment)),
    rpmIsTarget: !settings.equipment.showsCadence,
    hideRpmTile: settings.equipment.hideRpmTile,
    reducedMotion,
    glass: overlay,
    workoutName: localizedText(runtime.workout, lang).name,
    controls,
    coach,
    ...(liveView ? { live: liveView } : {}),
    ...(trainerHud ? { trainer: trainerHud } : {}),
  };
  // A ride on a smart trainer that is not connected ("Start anyway"): it can be connected here. A
  // browser without Bluetooth cannot, which the setup said; the Devices sheet repeats it.
  const smartBike = (bike ?? bikeOf(settings)) === 'smart';
  const trainerSlot = devices.trainer;
  const trainerNote =
    !smartBike || !devices.supported || liveSnapshot.trainer !== 'off' || status === 'finished'
      ? null
      : trainerSlot.status === 'none' || trainerSlot.status === 'disconnected'
        ? trainerSlot.reason === 'failed'
          ? 'training.erg.connectFailed'
          : 'training.erg.notConnected'
        : 'training.erg.connecting';
  const connectAction = {
    label: t('setup.trainerConnect'),
    onClick: () =>
      void (trainerSlot.reason === 'lost'
        ? deviceStore.reconnect('trainer')
        : deviceStore.connect('trainer')),
  };
  const reconnectAction = {
    label: t('devices.reconnect'),
    onClick: () => void deviceStore.reconnect('trainer'),
  };
  const withoutAction = { label: t('training.erg.rideWithout'), onClick: rideWithoutTrainer };
  const rootStyle: CSSProperties & Record<'--zone', string> = { '--zone': view.color };
  // Group S, the song label: in the band of the controls (a strip at the top on a phone in
  // portrait).
  const nowPlayingLabel =
    runtime.config.music && nowPlaying ? (
      <NowPlaying track={nowPlaying} muted={!musicAudible} />
    ) : null;
  const backdrop: Backdrop | undefined =
    youtube !== null
      ? 'youtube'
      : world
        ? isDesert
          ? 'desert'
          : resolveWorld(worldId)
        : undefined;
  const hudProps = {
    ...layoutProps,
    withPlayers: playersOn,
    chip: nowPlayingLabel,
    axisMode,
    ghost,
    ...(runtime.config.music ? { cadenceSong } : {}),
  };
  const hudLayer = (
    <div className={styles.layout} data-hud-layer={v4Layout ? 'v4' : 'v3'}>
      {v4Layout ? (
        <HudV4
          {...hudProps}
          layout={v4Layout}
          upright={portraitPhone || tabletPortrait}
          paused={status === 'paused'}
          {...(backdrop ? { backdrop } : {})}
          {...(riderFtp !== undefined ? { riderFtp } : {})}
        />
      ) : (
        <HudV3 {...hudProps} layout={hudLayout} {...(ownSlot ? { custom: ownSlot.items } : {})} />
      )}
    </div>
  );

  return (
    <div
      ref={rootRef}
      data-testid="training-screen"
      data-hud-version="v3"
      data-theme={wantsOverlay || !tiled || v4Layout ? 'dark' : settings.basicTheme}
      data-status={status}
      data-background={world ? 'world' : youtube !== null ? 'youtube' : 'basic'}
      data-material={overlay ? 'glass' : 'solid'}
      data-cursor-hidden={hideControls}
      data-chip={runtime.config.music && nowPlaying !== null ? 'true' : undefined}
      // The HUD steps aside for the music player: a column on its left, or on a phone in portrait
      // a band at the bottom (the HUD is laid out in what is left, smaller).
      data-player={playerShown && nowPlaying?.provider === 'youtube' ? 'true' : undefined}
      className={`${styles.root} ${hideControls ? styles.noCursor : ''}`}
      style={rootStyle}
    >
      {world ? (
        <>
          <WorldCanvas
            getFrameInput={getFrameInput}
            quality={settings.worldQuality}
            onAutoLowered={() => {
              setAutoLowered(true);
              setAutoToastDismissed(false); // Cinematic may have said so before
            }}
            cinema={cinemaNow}
            onCinemaLost={() => {
              rejectCinema();
              setCinemaLost(true);
            }}
            world={isDesert ? 'desert' : resolveWorld(worldId)}
            {...(motionOn ? { onSway } : {})}
            onUnavailable={() => setWorldFailed(true)}
          />
          <div className={styles.topbar} aria-hidden="true" />
          {hudLayer}
        </>
      ) : youtube !== null ? (
        <>
          <YouTubeBackground
            videoId={youtube.videoId}
            startSec={youtube.startSec}
            paused={status === 'paused'}
            reducedMotion={reducedMotion}
            onFail={onYoutubeFail}
          />
          <div className={styles.topbar} aria-hidden="true" />
          {hudLayer}
        </>
      ) : (
        <>
          <div className={styles.topbar} aria-hidden="true" />
          {hudLayer}
        </>
      )}
      <ToastStack>
        {blockResult && (
          <Toast
            message={t(blockResult.met ? 'training.exec.met' : 'training.exec.notMet', {
              n: blockResult.segmentIndex + 1,
              score: blockResult.score,
            })}
            onClose={dismissBlockResult}
          />
        )}
        {freeNoteFor >= 0 &&
          freeNoteDone !== freeNoteFor &&
          ergStatus !== 'unsupported' &&
          ergStatus !== 'blocked' && (
            <Toast
              key={`free-${freeNoteFor}`}
              message={t('training.erg.freeIntro')}
              durationMs={FREE_TEST_NOTE_MS}
              onClose={() => setFreeNoteDone(freeNoteFor)}
            />
          )}
        {/* The app gave up reconnecting: retry from here, without leaving the ride. */}
        {trainerLost && !withoutTrainer && (
          <Toast
            message={t('training.erg.lost')}
            durationMs={0}
            onClose={() => undefined}
            action={reconnectAction}
            secondAction={withoutAction}
          />
        )}
        {autoPauseNotice && signalBad && !trainerLost && !withoutTrainer && (
          <Toast
            message={t('training.erg.autoPaused')}
            durationMs={0}
            onClose={() => undefined}
            action={withoutAction}
          />
        )}
        {/* Riding on without it: said once, then only while paused, so it never covers the ride. */}
        {withoutTrainer && signalBad && (status === 'paused' || !withoutNoteDone) && (
          <Toast
            message={t(trainerLost ? 'training.erg.withoutLost' : 'training.erg.without')}
            durationMs={status === 'paused' ? 0 : WITHOUT_TRAINER_NOTE_MS}
            onClose={() => setWithoutNoteDone(true)}
            {...(trainerLost ? { action: reconnectAction } : {})}
          />
        )}
        {/* No rider means no FTP: no watts and no ERG. Not over the countdown and its "Cancel". */}
        {liveSnapshot.trainer === 'live' &&
          ridersLoaded &&
          riderFtp === undefined &&
          (status === 'idle' ||
            status === 'paused' ||
            (status === 'running' && !riderNoteDone)) && (
            <TrainerRiderToast
              durationMs={status === 'running' ? TRAINER_RIDER_NOTE_MS : 0}
              onRider={(p) => useSessionStore.getState().setPlayers([p])}
              onClose={() => setRiderNoteDone(true)}
            />
          )}
        {/* A group and one trainer: whose watts it holds, and one tap to change that. */}
        {trainerMode &&
          group &&
          rider &&
          riderFtp !== undefined &&
          (status === 'idle' ||
            status === 'paused' ||
            (status === 'running' && !groupNoteDone)) && (
            <Toast
              message={t('training.erg.groupRider', { name: rider.name, ftp: riderFtp })}
              durationMs={status === 'running' ? TRAINER_RIDER_NOTE_MS : 0}
              onClose={() => setGroupNoteDone(true)}
              actions={runtime.players
                .filter((p) => p.id !== rider.id)
                .map((p) => ({
                  key: p.id,
                  label: p.name,
                  // The first rider is the one on the trainer; a resumed ride keeps the order.
                  onClick: () =>
                    useSessionStore
                      .getState()
                      .setPlayers([p, ...runtime.players.filter((x) => x.id !== p.id)]),
                }))}
            />
          )}
        {/* Not over the countdown: on a phone it would cover "Cancel". */}
        {trainerNote &&
          status !== 'countdown' &&
          (status !== 'running' || trainerNoteDone !== trainerNote) && (
            <Toast
              message={t(trainerNote)}
              durationMs={status === 'running' ? WITHOUT_TRAINER_NOTE_MS : 0}
              onClose={() => setTrainerNoteDone(trainerNote)}
              {...(trainerNote === 'training.erg.notConnected' ||
              trainerNote === 'training.erg.connectFailed'
                ? { action: connectAction }
                : {})}
            />
          )}
        {wantsWorld && worldFailed && !unavailableDismissed && (
          <Toast
            message={t('world.unavailable')}
            onClose={() => setUnavailableDismissed(true)}
            durationMs={10_000}
            action={{
              label: t('world.retry'),
              // A fresh canvas with fresh tries (WorldCanvas mounts again).
              onClick: () => {
                setWorldFailed(false);
                setUnavailableDismissed(false);
              },
            }}
          />
        )}
        {wantsYoutube && youtube === null && !youtubeToastDismissed && (
          <Toast
            message={t(
              youtubeFailure === 'embed-blocked' ? 'youtube.embedBlocked' : 'youtube.unavailable',
            )}
            durationMs={FALLBACK_TOAST_MS}
            onClose={() => setYoutubeToastDismissed(true)}
          />
        )}
        {(autoLowered || cinemaLost) && !autoToastDismissed && (
          <Toast
            message={t('diagnostics.autoLowered')}
            onClose={() => setAutoToastDismissed(true)}
          />
        )}
        {musicBlocked && status === 'running' && (
          <Toast
            message={t('music.tapToPlay')}
            durationMs={0}
            onClose={() => setMusicBlocked(false)}
          />
        )}
        {musicWarning && (
          <Toast
            key={musicWarning.id}
            message={musicWarning.message}
            durationMs={MUSIC_WARNING_MS}
            onClose={() => setMusicWarning(null)}
          />
        )}
      </ToastStack>
      {runtime.config.music && (
        <MusicPlayerDock
          track={nowPlaying}
          shown={playerShown}
          slotRef={playerSlot}
          onHide={() => setPlayerShown(false)}
        />
      )}
      <EdgeFlash trigger={flash} color={view.color} reducedMotion={reducedMotion} />
      <div className={styles.center}>
        <Countdown
          n={countdownN}
          waitingFor={holdN === undefined ? undefined : t('training.countdown.music')}
          color={view.color}
          reducedMotion={reducedMotion}
          title={workoutName}
          detail={firstBlock}
          onNow={() => useSessionStore.getState().startNow()}
          onCancel={backToSetup}
        />
      </div>
      {runtime.config.music && (
        <ChoreoCall
          getSongPosition={music.songPosition}
          segments={runtime.segments}
          color={view.color}
          reducedMotion={reducedMotion}
        />
      )}
      {status === 'idle' && !starting && (
        <div className={`${styles.promptSlot} ${styles.promptOverlay}`}>
          <div className={`${styles.prompt} ${group ? styles.lobby : ''}`}>
            {group && (
              <div className={styles.lobbyInfo} data-testid="lobby">
                <strong>{workoutName}</strong>
                <span>{firstBlock}</span>
                <ul>
                  {runtime.players.map((p) => (
                    <li key={p.id}>
                      {p.name}
                      {showsWatts && first && Number.isFinite(p.ftp) && p.ftp > 0 && (
                        <b>{`${ergTargetWatts({ ftp: p.ftp, ftpPct: first.ftpPctStart }) ?? '—'} W`}</b>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <button
              type="button"
              className={styles.startButton}
              onClick={(e) => {
                e.currentTarget.blur();
                toggle();
              }}
            >
              {t('training.start')}
            </button>
            <span>{t(isTouch() ? 'training.tapToStart' : 'training.pressToStart')}</span>
            {group && (
              <button type="button" className={styles.lobbyBack} onClick={backToSetup}>
                {t('training.lobbyBack')}
              </button>
            )}
          </div>
        </div>
      )}
      {status === 'paused' && hiddenPaused && !confirmEnd && (
        <div className={`${styles.promptSlot} ${styles.promptOverlay}`} data-testid="hidden-pause">
          <div className={styles.prompt} role="dialog" aria-labelledby="hidden-pause-title">
            <strong id="hidden-pause-title" className={styles.hiddenTitle}>
              {t('training.hiddenPause.title')}
            </strong>
            <span className={styles.hiddenBody}>{t('training.hiddenPause.body')}</span>
            <button
              type="button"
              className={styles.startButton}
              autoFocus
              onClick={(e) => {
                e.currentTarget.blur();
                resumeFromHidden();
              }}
            >
              {t('training.hiddenPause.resume')}
            </button>
          </div>
        </div>
      )}
      {/* With the trainer gone, its own message says what to do. */}
      {status === 'paused' && standstill && !hiddenPaused && !trainerLost && !confirmEnd && (
        <div
          className={`${styles.promptSlot} ${styles.promptOverlay}`}
          data-testid="standstill-pause"
        >
          <div className={styles.prompt}>
            <div role="status" className={styles.standstillText}>
              <strong className={styles.hiddenTitle}>{t('training.standstill.title')}</strong>
              <span className={styles.hiddenBody}>{t('training.standstill.body')}</span>
            </div>
            <button
              type="button"
              className={styles.startButton}
              onClick={(e) => {
                e.currentTarget.blur();
                toggle();
              }}
            >
              {t('training.hiddenPause.resume')}
            </button>
          </div>
        </div>
      )}
      {status === 'paused' && !hiddenPaused && !confirmEnd && (
        // The new HUD says it in its time tile: here only for a screen reader.
        <div role="status" className={v4Layout ? 'sr-only' : styles.paused}>
          {t('training.paused')}
          <small className={styles.pausedHint}>{t('training.shortcutHint')}</small>
        </div>
      )}
      {sheet && !confirmEnd && (
        <RideSheet
          key={sheet}
          id={sheet}
          onClose={() => setSheet(null)}
          layout={v4Layout ?? hudLayout}
          ride={
            sheetOverBar
              ? { status, onToggle: toggle, onNext: () => useSessionStore.getState().next() }
              : undefined
          }
        >
          {sheet === 'sound' && (
            <SoundParts
              muted={muted}
              onMuted={(on) => {
                if (on !== muted) useSessionStore.getState().toggleMute();
              }}
              music={
                runtime.config.music
                  ? {
                      player: playerShown,
                      onPlayer: setPlayerShown,
                      onNextSong: () => void skipSong(),
                    }
                  : undefined
              }
              beeps={soundsOn}
              onBeeps={(on) => {
                useSessionStore.getState().setOptions({ sounds: on });
                rememberInRide(bike, { sounds: on });
              }}
              cues={coachOn}
              onCues={(on) => {
                useSessionStore.getState().setOptions({ coach: on });
                rememberInRide(bike, { coach: on });
              }}
            />
          )}
          {sheet === 'screen' && (
            <ScreenParts
              experience={isExperience}
              layout={kind}
              layoutChoices={layoutChoices(background, isExperience)}
              onLayout={changeLayout}
              own={
                hudDevice && HUD_LAYOUT_EDITOR
                  ? {
                      layouts: hudLayouts[hudDevice],
                      active: ownSlot ? hudLayouts[hudDevice].active : null,
                      onPick: pickOwnLayout,
                    }
                  : undefined
              }
              riders={
                solo || !group // one rider: nobody to show
                  ? undefined
                  : {
                      on: playersOn,
                      hint: showsWatts
                        ? ridersHintKey(kind, hasPlayers, newHud)
                        : 'setup.ridersHint.noWatts',
                      onChange: (on) => {
                        if (on !== playersOn) togglePlayers();
                      },
                    }
              }
              axis={axisMode}
              onAxis={pickAxis}
              background={background}
              onBackground={changeBackground}
              youtubeAvailable={youtubeUrl !== undefined}
              onRetryWorld={
                wantsWorld && worldFailed
                  ? () => {
                      setWorldFailed(false);
                      setUnavailableDismissed(false);
                    }
                  : undefined
              }
              world={worldId}
              onWorld={(w) => {
                useSessionStore.getState().setOptions({ world: w });
                rememberInRide(bike, { world: w });
              }}
              onFullscreen={
                'requestFullscreen' in document.documentElement ? toggleFullscreen : undefined
              }
            />
          )}
          {sheet === 'devices' && (
            <DeviceParts
              trainerBike={bikePairsTrainer(bike ?? bikeOf(settings))}
              showWatts={showsWatts}
              supported={devices.supported}
              ios={devices.unsupportedReason === 'ios'}
            />
          )}
        </RideSheet>
      )}
      {dataRouter && <LeaveGuard shouldBlock={shouldBlockNav} onBlocked={onNavBlocked} />}
      {helpOpen && !confirmEnd && <ShortcutsHelp onClose={() => setHelpOpen(false)} />}
      {confirmEnd && (
        <EndDialog
          onResume={resumeFromDialog}
          onEnd={() => leave(false)}
          onLeave={leaveWithoutSaving}
        />
      )}
    </div>
  );
}
