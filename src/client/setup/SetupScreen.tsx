import { effectiveMusicCues, totalDurationSec } from '../../domain/workout';
import type { SoundtrackPrefs } from '../../domain/soundtrack-plan';
import { MIN_WIZARD_SEC, toggleCategory } from '../../domain/soundtrack-wizard';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { newId } from '../../domain/ids';
import { bikeOf, bikePairsTrainer, bikeShowsWatts, type BikeKind } from '../../domain/bike';
import {
  EXPERIENCE_QUALITIES,
  resolveCoachVoice,
  resolveResistanceMode,
  type ExperienceQuality,
  type RideMemories,
  type SessionConfig,
  type Settings,
  type WorldSettingId,
} from '../../domain/settings';
import { DEFAULT_PLAN_SETTINGS, easyRideSettings, type PlanSettings } from '../../domain/plan';
import { playerSchema, withRealFtp, type Player } from '../../domain/player';
import { ftpTestKindOf, isValidFtp } from '../../domain/ftp-test';
import { flattenWorkout } from '../../domain/segments';
import { canAddTabata, finisherSec, withTabata } from '../../domain/finisher';
import { getRepositories } from '../data/repositories';
import { localizedText } from '../data/localized';
import { useLibrary } from '../data/useLibrary';
import { didSettingsLoadFail, useSettings } from '../data/useSettings';
import { FACTORY_SESSION, rememberedRide } from './ride-memory';
import { useLang, useT, type MessageKey } from '../i18n';
import { getExperience } from '../data/builtin';
import { experienceText, type Experience } from '../../domain/experience';
import { ExperienceMusic } from '../experience/ExperienceMusic';
import { MusicSourceSelect } from '../experience/MusicSourceSelect';
import { loadChoices, type Choices } from '../experience/musicChoices';
import { chainChoices, withUserMusic } from '../experience/musicMatch';
import { YouTubeTerms } from '../youtube/YouTubeTerms';
import { ExperienceMusicCheck, redSlots } from '../experience/ExperienceMusicCheck';
import { useMusicSource } from '../music/music-source';
import { ipOriginHost } from '../music/origin';
import { deadRecordings, type ResultMap } from '../music/preflight';
import { useSpotifyConnected } from '../music/spotify/useSpotify';
import { cinemaUndecided, experienceQualityOf } from '../world/cinema';
import { useCinemaPick } from '../world/useCinemaPick';
import { CoachVoiceSettings } from '../voice/CoachVoiceSettings';
import { useSongsLabel } from '../experience/useSongsLabel';
import { WORLD_CHOICES } from '../world/world-options';
import { useSessionStore } from '../training/session-store';
import {
  keepPlan,
  matchMusic,
  drawNewOrder,
  forgetPlan,
  useSoundtrackSession,
} from '../soundtrack/session';
import { MusicSheet, type MusicChoice } from '../soundtrack/MusicSheet';
import {
  loadMusicMode,
  loadSoundtrackPrefs,
  saveMusicMode,
  saveSoundtrackPrefs,
  type MusicMode,
} from '../soundtrack/prefs';
import { useSoundtrackCatalog } from '../soundtrack/useCatalog';
import { useSoundtrackOverlay } from '../soundtrack/useSoundtrackOverlay';
import { formatClock } from '../training/format';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { Disclosure } from '../ui/Disclosure';
import { Field } from '../ui/Field';
import { ProfileChart } from '../ui/ProfileChart';
import { Segmented } from '../ui/Segmented';
import { SettingRow } from '../ui/SettingRow';
import { Toggle } from '../ui/Toggle';
import { parseYoutubeUrl } from '../youtube/parseYoutubeUrl';
import {
  addRecentYoutubeUrl,
  applyPlanSettings,
  buildConfig,
  buildRuntime,
  DEFAULT_PLAYER_FTP,
  effectiveLayout,
  ENABLED_BACKGROUNDS,
  layoutLabelKey,
  layoutOptions,
  initialSelection,
  openingSetup,
  MAX_SESSION_PLAYERS,
  parsePlanRef,
  peakEffort,
  pickPlayers,
  ridersAvailable,
  ridersHintKey,
  totalSec,
  type Background,
  type SetupState,
} from './model';
import type { LayoutKind } from '../training/overlay-layouts';
import { useDeviceStore, useDevicesState } from '../devices/useDevices';
import { DevicesPanel } from '../devices/DevicesPanel';
import { BikeWizard } from '../bike/BikeWizard';
import { SetupTiles, type SetupTile } from './SetupTiles';
import { StartBar, type StartNotice } from './StartBar';
import styles from './SetupScreen.module.css';
import { clearRideNow, requestAutostart, rideNowRequested } from '../training/ride-again';
import { RideHold } from './RideHold';
import { primeSound } from '../training/sound';
import { Icon } from '../ui/Icon';
import { AXIS_PHONE_QUERY, defaultAxisMode } from '../training/hud/axis';
import { useMediaQuery } from '../training/useMediaQuery';
import { usePhoneShape } from '../training/usePhoneShape';
import {
  PHONE_QUERY,
  phoneRidesAlone,
  phoneRodeGroup,
  rememberPhoneGroup,
  SOLO_HINT,
  soloReason,
  soloRiders,
} from '../training/solo';
import { flagEnabled } from '../world/flags';

const BIKE_LABEL: Record<BikeKind, MessageKey> = {
  knob: 'bike.shortKnob',
  knobPower: 'bike.shortKnobPower',
  smart: 'bike.shortSmart',
};

/** The three big buttons, in the order of the screen; each opens one sheet. */
type SheetId = 'sound' | 'screen' | 'devices';

const BACKGROUNDS: readonly { value: Background; labelKey: MessageKey }[] = [
  { value: 'basic', labelKey: 'setup.backgroundBasic' },
  { value: 'world', labelKey: 'setup.backgroundWorld' },
  { value: 'youtube', labelKey: 'setup.backgroundYoutube' },
];

/** How long the auto ride waits for the songs before it starts without them. */
const SONGS_WAIT_MS = 8000;

/**
 * Route /setup/:workoutId (query plan, week, slot when launched from a plan; `extra` with the plan id
 * for its optional easy ride: the plan's session length, but not one of its sessions).
 */
export function SetupScreen() {
  const { workoutId = '' } = useParams();
  const [params] = useSearchParams();
  const { workouts, loaded: libraryLoaded } = useLibrary();
  const { loaded: settingsLoaded } = useSettings();
  const plan = useMemo(() => parsePlanRef(params), [params]);
  const extraOf = plan ? null : params.get('extra');
  const planId = plan?.planId ?? extraOf ?? undefined;
  const expId = params.get('exp');
  const experience = useMemo(() => (expId ? getExperience(expId) : undefined), [expId]);

  const [players, setPlayers] = useState<Player[] | undefined>();
  const [planSettings, setPlanSettings] = useState<PlanSettings | undefined>();

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const repos = await getRepositories();
        const list = await repos.players.list();
        if (live) setPlayers(list);
        if (!planId) {
          if (live) setPlanSettings(DEFAULT_PLAN_SETTINGS);
          return;
        }
        const progress = await repos.planProgress.get(planId);
        if (live) setPlanSettings(progress?.settings ?? DEFAULT_PLAN_SETTINGS);
      } catch (err) {
        console.warn('Loading players or plan settings failed', err);
        if (live) {
          setPlayers((p) => p ?? []);
          setPlanSettings(DEFAULT_PLAN_SETTINGS);
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [planId]);

  const workout = workouts.find((w) => w.id === workoutId);
  if (libraryLoaded && !workout) return <Navigate to="/" replace />;
  if (!workout || !settingsLoaded || !players || !planSettings) {
    if (rideNowRequested(workoutId)) return <RideHold />;
    return <div className={styles.page} aria-busy="true" />;
  }
  return (
    <SetupForm
      key={workout.id}
      workout={workout}
      plan={plan}
      experience={experience}
      planSettings={extraOf ? easyRideSettings(planSettings) : planSettings}
      extraOf={extraOf ?? undefined}
      initialPlayers={players}
    />
  );
}

interface SetupFormProps {
  workout: ReturnType<typeof useLibrary>['workouts'][number];
  plan: ReturnType<typeof parsePlanRef>;
  experience: Experience | undefined;
  planSettings: PlanSettings;
  /** Plan id when this is the plan's optional easy ride: scaled like a session, but not one. */
  extraOf: string | undefined;
  initialPlayers: Player[];
}

function SetupForm({
  workout,
  plan,
  experience,
  planSettings,
  extraOf,
  initialPlayers,
}: SetupFormProps) {
  const t = useT();
  const [lang] = useLang();
  const navigate = useNavigate();
  const location = useLocation();
  const { settings, updateSettings } = useSettings();
  // A connected trainer IS the bike: smart, with watts. Nothing to ask about the bike then.
  const deviceStore = useDeviceStore();
  const devices = useDevicesState(deviceStore);
  const trainerConnected = devices.trainer.status === 'connected';
  const bikeKind: BikeKind = trainerConnected ? 'smart' : bikeOf(settings);
  const [players, setPlayers] = useState(initialPlayers);

  const [newHud] = useState(() => flagEnabled('tabliczka'));
  const axisPhone = useMediaQuery(AXIS_PHONE_QUERY);
  const phone = useMediaQuery(PHONE_QUERY);
  // What the screen opens with: this bike's last ride, else the saved defaults (see openingSetup).
  const openingFor = (bike: BikeKind) => {
    const last = rememberedRide(settings, bike);
    const memory = settings.rideMemory?.[bike];
    const ids = initialSelection(players, last?.playerIds);
    return {
      ...openingSetup(settings, bike, experience !== undefined, newHud),
      selected: phone && !phoneRodeGroup() ? ids.slice(0, 1) : ids,
      beeps: memory?.sounds ?? settings.sounds,
      coach: memory?.coach ?? settings.coach,
      youtubeUrl: last?.youtubeUrl ?? '',
    };
  };
  const [init] = useState(() => openingFor(bikeKind));
  const [background, setBackground] = useState<Background>(init.background);
  // The remembered layout, also with a preselected rider.
  const [chosenHud, setChosenHud] = useState<LayoutKind | undefined>(init.hud);
  const [showRiders, setShowRiders] = useState(init.showRiders);
  const [selected, setSelected] = useState<string[]>(init.selected);
  const [beeps, setBeeps] = useState(init.beeps);
  const [coach, setCoach] = useState(init.coach);
  // What the rider wants, which is what is remembered: a ride without songs does not switch it off.
  const [musicWanted, setMusicWanted] = useState(
    (location.state as SetupState | null)?.musicOn ?? init.music,
  );
  // An Experience is built around its music, so it starts on; the rider can switch it off here.
  // Songs just taken over in "Match music" switch the ride's music on.
  // Leaving that screen without a change brings back what was on here.
  const musicChosen = (location.state as SetupState | null)?.musicOn;
  const [music, setMusic] = useState(musicChosen ?? init.music);
  const [world, setWorld] = useState<WorldSettingId>(init.world);
  const [youtubeUrl, setYoutubeUrl] = useState(init.youtubeUrl);
  // The Desert and Neon Grid have two pictures; "Auto" measures this device here, beside the screen, and leaving
  // (Start included) stops that at once.
  const hasCinema =
    experience !== undefined &&
    experience.worldTheme.theme !== 'abstract' &&
    background === 'world';
  const autoQuality = hasCinema && cinemaUndecided(settings);
  const cinemaPick = useCinemaPick(autoQuality);
  // Another bike (the wizard, a trainer connecting) has its own memory: show that one, unless the
  // rider already changed something on this screen.
  const [touched, setTouched] = useState(false);
  const [shownBike, setShownBike] = useState(bikeKind);
  if (shownBike !== bikeKind) {
    setShownBike(bikeKind);
    if (!touched) {
      const next = openingFor(bikeKind);
      setBackground(next.background);
      setChosenHud(next.hud);
      setShowRiders(next.showRiders);
      setSelected(next.selected);
      setBeeps(next.beeps);
      setCoach(next.coach);
      setMusicWanted(musicChosen ?? next.music);
      setMusic(musicChosen ?? next.music);
      setWorld(next.world);
      setYoutubeUrl(next.youtubeUrl);
    }
  }
  /** A setter for a choice the rider makes by hand. */
  const byHand =
    <T,>(set: (value: T) => void) =>
    (value: T): void => {
      setTouched(true);
      set(value);
    };
  const [adding, setAdding] = useState(false);
  const [openSheet, setOpenSheet] = useState<SheetId | undefined>();
  // A notice sent the rider to "Who is riding?": the sheet opens there, not on its first button.
  const [toRiders, setToRiders] = useState(false);
  const [bikeOpen, setBikeOpen] = useState(false);
  const showsWatts = bikeShowsWatts(settings.equipment, trainerConnected);
  // A phone or a smart trainer is a solo ride (review v3): one rider, picked like a radio button.
  const solo = soloReason(phone && phoneRidesAlone(newHud), trainerConnected);
  const riders = soloRiders(selected, solo);
  const spotifyConnected = useSpotifyConnected();
  // Songs the rider matched to their Spotify for this Experience (kept in this browser only).
  const [matched, setMatched] = useState<Choices>(() =>
    experience ? loadChoices(experience.id) : {},
  );
  const chosenSource = useMusicSource();
  // YouTube does not play from an IP address (127.0.0.1): with Spotify connected it goes first.
  const musicSource =
    ipOriginHost() !== undefined && spotifyConnected && chosenSource === 'youtube'
      ? 'spotify'
      : chosenSource;
  // What the last "Check the music" found in this visit; empty until it ran.
  const [checked, setChecked] = useState<ResultMap>(new Map());

  const chainOpts = useMemo(
    () => ({ source: musicSource, spotifyUsable: spotifyConnected, dead: deadRecordings() }),
    // A finished check changes which recordings are known dead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [musicSource, spotifyConnected, checked],
  );

  // The plan's session length and difficulty apply to what is shown and to what is ridden.
  const scaledBase = useMemo(
    () => (plan || extraOf ? applyPlanSettings(workout, planSettings) : workout),
    [workout, plan, extraOf, planSettings],
  );
  // The music matched in this visit ("Match music") goes on top; an Experience has its own.
  const soundtrack = useSoundtrackOverlay(scaledBase, chainOpts);
  const saveFailed = useSoundtrackSession((s) => s.saveFailed);
  // "New order" draws other songs for this ride (kept after the ride only if the rider saves them).
  const hasPlan = useSoundtrackSession((s) => s.plans[workout.id] !== undefined);
  const drawn = useSoundtrackSession((s) => s.drawn[workout.id] === true);
  // Songs replaced or locked by hand (also under a newly drawn order) are only swapped on request.
  const handPicked = useSoundtrackSession(
    (s) =>
      s.plans[workout.id]?.handPicked === true ||
      (s.drawn[workout.id] === true && s.saved[workout.id]?.handPicked === true),
  );
  const orderCatalog = useSoundtrackCatalog(hasPlan);
  const drawOrder = (): void => {
    if (orderCatalog.status === 'ready') drawNewOrder(scaledBase, orderCatalog.catalog);
  };
  const scaled = useMemo(
    () =>
      experience ? withUserMusic(scaledBase, experience, matched, chainOpts) : soundtrack.workout,
    [scaledBase, experience, matched, chainOpts, soundtrack.workout],
  );
  // The queue of every slot in the scenario's own order (main upload first): what the music check
  // judges, so a dead main upload shows as "backup only" and is not hidden by the re-ordering the
  // ride itself does with the known-dead recordings.
  const chains = useMemo(
    () =>
      experience
        ? chainChoices(workout, experience, matched, {
            source: musicSource,
            spotifyUsable: spotifyConnected,
          })
        : {},
    [workout, experience, matched, musicSource, spotifyConnected],
  );
  const unplayable = experience ? redSlots(experience, workout, chains, checked) : [];
  // The Tabata finisher is for this ride only: off each time, never remembered. It goes in after the
  // music, so the songs matched to the workout still fit it; its own minutes get the next songs.
  const [tabataWanted, setTabataWanted] = useState(
    (location.state as SetupState | null)?.tabata === true,
  );
  const canTabata = !experience && canAddTabata(scaledBase);
  const tabata = canTabata && tabataWanted;
  const withFinisher = useMemo(
    () => withTabata(scaled, settings.effortTable),
    [scaled, settings.effortTable],
  );
  const ride = tabata ? withFinisher : scaled;
  const segments = useMemo(
    () => flattenWorkout(ride, settings.effortTable, resolveResistanceMode(settings)),
    [ride, settings],
  );
  const tabataMin = useMemo(
    () => finisherSec(flattenWorkout(withFinisher, settings.effortTable)) / 60,
    [withFinisher, settings.effortTable],
  );
  const cues = effectiveMusicCues(scaled);
  const cueCount = cues.length;
  const hasCues = cueCount > 0;
  // A Freestyle or plan ride long enough for "Match music": the music switch works without songs
  // picked first, since switching it on matches them (review v3 V7).
  const canMatch = !experience && totalDurationSec(scaledBase) >= MIN_WIZARD_SEC;
  // The app matches songs by itself where they can play: not where YouTube refuses to (the app
  // opened from an IP address) and not offline. Asking for music tries anyway.
  const [musicAsked, setMusicAsked] = useState(false);
  const canPlaySongs = ipOriginHost() === undefined && navigator.onLine;
  const [musicMode, setMusicMode] = useState(loadMusicMode);
  const [taste, setTaste] = useState(() => loadSoundtrackPrefs());
  const [rematching, setRematching] = useState(0);
  const [matchFailed, setMatchFailed] = useState(false);
  // Nothing to play yet, or the ride changed under songs the app had picked by itself.
  const needsMatch =
    music &&
    canMatch &&
    !hasCues &&
    !matchFailed &&
    (musicAsked || canPlaySongs) &&
    ((soundtrack.state === 'none' && !soundtrack.lookingUp) ||
      (soundtrack.state === 'stale' && !handPicked && (musicAsked || musicMode === 'auto')));
  const matching = needsMatch || rematching > 0;
  // The rider's own picks: they no longer fit the ride, or other music was just chosen. Ask first.
  const [otherWanted, setOtherWanted] = useState(false);
  const picksStale = music && canMatch && !hasCues && handPicked && soundtrack.state === 'stale';
  const askNewSongs = music && handPicked && !matching && (picksStale || otherWanted);
  useEffect(() => {
    if (!needsMatch) return undefined;
    let live = true;
    void matchMusic(scaledBase, musicMode).then((ok) => {
      if (!ok) {
        if (live) setMatchFailed(true);
        return;
      }
      // Asked for by hand: kept at once (the plan itself already ended this effect, so `live` says
      // nothing here). Matched by default: kept when the ride starts.
      if (musicAsked) void keepPlan(scaledBase.id);
    });
    return () => {
      live = false;
    };
  }, [needsMatch, scaledBase, musicMode, musicAsked]);
  const rematch = (mode: MusicMode): void => {
    setMatchFailed(false);
    if (!canMatch) return;
    setRematching((n) => n + 1);
    void matchMusic(scaledBase, mode).then((ok) => {
      setRematching((n) => n - 1);
      if (!ok) setMatchFailed(true);
    });
  };
  const turnMusic = (on: boolean): void => {
    setTouched(true);
    setMusicWanted(on);
    setMusic(on);
    setMusicAsked(on);
    setMatchFailed(false);
    setOtherWanted(false);
  };
  // The workout's own pinned songs, with nothing matched on top: "Automatic" leaves them be.
  const pinnedSongs = effectiveMusicCues(scaledBase).length > 0;
  const ownSongs = pinnedSongs && !hasPlan;
  // While the matched songs load too, or everything here would blink to "off" and back.
  const musicOn = music && (hasCues || matching || picksStale || soundtrack.state === 'loading');
  const musicChoice: MusicChoice = !musicOn ? 'off' : ownSongs ? 'auto' : musicMode;
  /** Other songs for this ride, the plan on it given up ("Automatic" leaves pinned songs be). */
  const newSongs = (mode: MusicMode): void => {
    setOtherWanted(false);
    if (mode === 'auto' && pinnedSongs) void forgetPlan(workout.id);
    else rematch(mode);
  };
  const chooseMusic = (choice: MusicChoice): void => {
    if (choice === 'off') {
      turnMusic(false);
      return;
    }
    turnMusic(true);
    const other = choice !== musicMode || ownSongs;
    saveMusicMode(choice);
    setMusicMode(choice);
    if (!other) return;
    if (handPicked) setOtherWanted(true);
    else if (hasPlan || pinnedSongs) newSongs(choice); // else the effect above matches
  };
  const changeTaste = (next: SoundtrackPrefs): void => {
    setTouched(true);
    setTaste(next);
    saveSoundtrackPrefs(next);
    if (handPicked) setOtherWanted(true);
    else rematch('genres');
  };
  const removeSongs = (): void => {
    void forgetPlan(workout.id);
    // Without this the app would match others at once.
    if (!pinnedSongs) turnMusic(false);
  };
  const text = localizedText(workout, lang);
  const songsLabel = useSongsLabel();
  const hasPlayers = riders.length > 0;
  const group = newHud && riders.length > 1;
  const phoneShape = usePhoneShape();
  const layout = effectiveLayout(
    background,
    chosenHud,
    experience !== undefined,
    group,
    phoneShape,
    newHud,
  );
  // No watts on the bike: the riders panel would only list names (audit A2).
  const ridersOk = ridersAvailable(layout, hasPlayers, newHud) && showsWatts;
  const ridersHint =
    hasPlayers && !showsWatts
      ? 'setup.ridersHint.noWatts'
      : ridersHintKey(layout, hasPlayers, newHud);

  const togglePlayer = (id: string): void => {
    setTouched(true);
    if (solo) {
      setSelected(riders.includes(id) ? [] : [id]);
      return;
    }
    setSelected((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      return cur.length >= MAX_SESSION_PLAYERS ? cur : [...cur, id];
    });
    setShowRiders(true); // picking someone means showing them
  };

  /** Throws when the rider could not be stored, so the form can say so and nobody gets selected. */
  const addPlayer = async (p: Player): Promise<void> => {
    const repos = await getRepositories();
    await repos.players.put(p);
    setTouched(true);
    setPlayers((cur) => [...cur, p]);
    setSelected((cur) =>
      solo ? [p.id] : cur.length >= MAX_SESSION_PLAYERS ? cur : [...cur, p.id],
    );
    setShowRiders(true);
    setAdding(false);
  };

  /** The FTP a rider gives here, for this ride and the next ones. */
  const saveFtp = async (p: Player, ftp: number): Promise<void> => {
    const next = withRealFtp(p, ftp);
    await (await getRepositories()).players.put(next);
    setPlayers((cur) => cur.map((x) => (x.id === p.id ? next : x)));
  };

  const youtubeTrimmed = youtubeUrl.trim();
  const youtubeInvalid =
    background === 'youtube' && (youtubeTrimmed === '' || parseYoutubeUrl(youtubeTrimmed) === null);

  /** This bike's memory after this Start: the next ride opens with what this one starts with. */
  const remembered = (config: SessionConfig): RideMemories => {
    const previous = rememberedRide(settings, bikeKind);
    // A solo ride (a phone, a trainer) keeps the group this bike rides with on a big screen, with the
    // rider just picked first: the next solo ride opens on them.
    const group = previous?.playerIds ?? [];
    const first = riders[0];
    const playerIds =
      (solo || (phone && riders.length === 1)) &&
      group.length > 1 &&
      first !== undefined &&
      group.includes(first)
        ? [first, ...group.filter((id) => id !== first)]
        : riders;
    const own = { playerIds, sounds: beeps, coach };
    // An Experience fixes its scenes and brings its music: those are not the rider's choices.
    const entry = experience
      ? {
          ...(previous ?? FACTORY_SESSION),
          ...own,
          ...(chosenHud !== undefined ? { hud: config.hud } : {}),
        }
      : {
          ...config,
          ...own,
          background, // the rider's choice, also when this ride goes without the video
          showRiders,
          music: musicWanted,
          world,
          ...(parseYoutubeUrl(youtubeTrimmed) !== null ? { youtubeUrl: youtubeTrimmed } : {}),
        };
    return { ...settings.rideMemory, [bikeKind]: entry };
  };

  // "Ride" stopped here: the reasons are said above Start for as long as they hold.
  const [rideStopped, setRideStopped] = useState(false);
  const start = (replace = false): void => {
    // Without a working link "Ride anyway" rides on the plain background (the notice says so).
    if (youtubeInvalid && !rideStopped) return;
    if (music && canMatch && soundtrack.state === 'ready') void keepPlan(workout.id);
    cinemaPick.stop(); // the ride never waits for the measurement
    primeSound();
    const config = buildConfig(
      {
        background: youtubeInvalid ? 'basic' : background,
        hud: chosenHud,
        group,
        showRiders,
        playerIds: riders,
        music,
        ...(background === 'youtube' ? { youtubeUrl: youtubeTrimmed } : {}),
      },
      hasCues,
    );
    const runtime = buildRuntime(ride, segments, config, pickPlayers(players, riders), plan);
    // One write with everything Start remembers: two at once can reach the server out of order and
    // the older one would win. Never awaited: a failed write must not hold up the ride.
    const patch: Partial<Settings> = {
      // Starting without answering the bike question is the answer: it is not asked again.
      ...(settings.bikeSetupDone ? {} : { bikeSetupDone: true }),
      // Unread settings would be replaced by the defaults.
      ...(didSettingsLoadFail() ? {} : { rideMemory: remembered(config) }),
      ...(config.youtubeUrl
        ? {
            recentYoutubeUrls: addRecentYoutubeUrl(settings.recentYoutubeUrls, config.youtubeUrl),
          }
        : {}),
    };
    updateSettings(patch).catch((err) => console.warn('Saving the ride choices failed', err));
    useSessionStore.getState().load({
      ...runtime,
      options: {
        sounds: beeps,
        coach,
        bike: bikeKind,
        ...(experience ? { setupExperienceId: experience.id } : {}),
        ...(extraOf ? { setupExtraOf: extraOf } : {}),
        ...(background === 'world' ? { world } : {}),
        ...(experience && background === 'world' && world === 'scenes'
          ? { experienceId: experience.id }
          : {}),
      },
    });
    if (phone) rememberPhoneGroup(riders.length > 1);
    requestAutostart();
    // Straight from "Ride": Cancel in the countdown goes back to where that press was.
    const from = (location.state as { cancelTo?: string } | null)?.cancelTo;
    navigate('/train', { replace, ...(replace ? { state: { cancelTo: from ?? -1 } } : {}) });
  };

  // "Ride" on the Start screen: go on by itself, unless something is missing (the bike is not
  // known, a smart trainer is not connected, nobody to show watts for, a video or a song). Then
  // this screen stays, with the way to fix it, and Start becomes "Ride anyway".
  const [rideNow, setRideNow] = useState(() => rideNowRequested(workout.id));
  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  });
  const bikeUnknown = !settings.bikeSetupDone && !trainerConnected;
  // A rider added on a bike without watts has a placeholder for an FTP: no targets by it unasked.
  const noFtp = showsWatts ? pickPlayers(players, riders).filter((p) => p.ftpGuess) : [];
  // An FTP test is its watts: on a bike that shows none it measures nothing.
  const blindTest = ftpTestKindOf(workout.id) !== undefined && !showsWatts;
  const missing =
    bikeUnknown ||
    (bikeKind === 'smart' && !trainerConnected) ||
    (showsWatts && !hasPlayers) ||
    noFtp.length > 0 ||
    blindTest ||
    youtubeInvalid ||
    unplayable.length > 0 ||
    (picksStale && canPlaySongs);
  const startAnyway = rideStopped && missing;
  // A smart trainer that is not connected sets no resistance: said above Start, which still rides.
  // A browser without Bluetooth has nothing to connect, so it stays quiet (as DevicesPanel does)
  // unless "Ride" stopped because of it.
  const trainerLink = devices.trainer.status;
  const trainerNotice =
    bikeKind === 'smart' && !trainerConnected && devices.supported
      ? {
          text: t(rideStopped ? 'setup.stopTrainer' : 'setup.trainerOff'),
          // While it connects by itself there is nothing to press.
          ...(trainerLink === 'none' || trainerLink === 'disconnected'
            ? {
                action: {
                  label: t('setup.trainerConnect'),
                  onClick: () =>
                    void (devices.trainer.reason === 'lost'
                      ? deviceStore.reconnect('trainer')
                      : deviceStore.connect('trainer')),
                },
              }
            : {}),
        }
      : undefined;
  const pickRider = (): void => {
    if (players.length === 0) setAdding(true);
    setToRiders(true);
    setOpenSheet('devices');
  };
  const bikeNotice = {
    text: t('setup.stopBike'),
    action: { label: t('setup.bikeEdit'), onClick: () => setBikeOpen(true) },
  };
  const riderNotice = {
    text: t(bikeKind === 'smart' ? 'setup.stopRiderSmart' : 'setup.stopRider'),
    action: { label: t('setup.stopRiderFix'), onClick: pickRider },
  };
  const ftpNotice = {
    text: t('setup.stopFtp', { name: noFtp.map((p) => p.name).join(', ') }),
    action: { label: t('setup.stopFtpFix'), onClick: pickRider },
  };
  const testNotice = {
    text: t('setup.stopTest'),
    action: { label: t('setup.bikeEdit'), onClick: () => setBikeOpen(true) },
  };
  const browserNotice = {
    text: t('setup.stopBrowser'),
    action: {
      label: t('setup.stopBrowserFix'),
      onClick: () => navigate('/settings?section=equipment'),
    },
  };
  // The rider's own songs no longer fit: without an answer the ride would be silent.
  const songsNotice = {
    text: t(
      soundtrack.staleReason === 'ownSongGone'
        ? 'musicSheet.pickedSongGone'
        : 'musicSheet.pickedStale',
    ),
    action: { label: t('musicSheet.matchNew'), onClick: () => newSongs(musicMode) },
  };
  const videoNotice = {
    text: t(startAnyway ? 'setup.stopVideo' : 'setup.youtubeNeeded'),
    action: { label: t('setup.fix'), onClick: () => setOpenSheet('screen') },
  };
  const unplayableNotice = {
    text: t(startAnyway ? 'setup.stopMusic' : 'setup.musicBlocked'),
    action: { label: t('setup.fix'), onClick: () => setOpenSheet('sound') },
  };
  // Start can go on in spite of all of these, so after a stop each one is said, not only the
  // first. A missing Bluetooth cannot be fixed here, so it comes after those that can.
  const found: (StartNotice | false | undefined)[] = [
    youtubeInvalid && videoNotice,
    unplayable.length > 0 && unplayableNotice,
    rideStopped && bikeUnknown && bikeNotice,
    blindTest && testNotice,
    // Before the trainer: a wrong target is worse than none.
    noFtp.length > 0 && ftpNotice,
    trainerNotice,
    rideStopped && showsWatts && !hasPlayers && riderNotice,
    rideStopped && bikeKind === 'smart' && !trainerConnected && !devices.supported && browserNotice,
    picksStale && !matching && songsNotice,
  ];
  const allNotices = found.filter((n): n is StartNotice => Boolean(n));
  const notices = startAnyway ? allNotices : allNotices.slice(0, 1);
  useEffect(() => clearRideNow, []);
  const loadingSongs = matching || soundtrack.lookingUp || soundtrack.state === 'loading';
  // A request that never settles (IndexedDB, the song catalog) must not hold the ride for good.
  const [startWaits, setStartWaits] = useState(false);
  const [songsGaveUp, setSongsGaveUp] = useState(false);
  useEffect(() => {
    if (!(rideNow || startWaits) || !loadingSongs) return undefined;
    const id = setTimeout(() => setSongsGaveUp(true), SONGS_WAIT_MS);
    return () => clearTimeout(id);
  }, [rideNow, startWaits, loadingSongs]);
  // Start pressed while the songs are still being matched: the ride begins with them, not without.
  useEffect(() => {
    if (!startWaits || (loadingSongs && !songsGaveUp)) return undefined;
    const id = setTimeout(() => {
      setStartWaits(false);
      startRef.current();
    }, 0);
    return () => clearTimeout(id);
  }, [startWaits, loadingSongs, songsGaveUp]);
  const pressStart = (): void => {
    if (!music || !loadingSongs || songsGaveUp) {
      start();
      return;
    }
    primeSound(); // inside the press: later the browser would keep the sound off
    setStartWaits(true);
  };
  // Once: while the ride starts, the cover stays (rideNow), so this screen is never drawn.
  const went = useRef(false);
  useEffect(() => {
    if (!rideNow || went.current || (loadingSongs && !songsGaveUp)) return undefined;
    const id = setTimeout(() => {
      went.current = true;
      clearRideNow();
      if (missing) {
        setRideNow(false);
        setRideStopped(true);
      } else startRef.current(true);
    }, 0);
    return () => clearTimeout(id);
  }, [rideNow, loadingSongs, songsGaveUp, missing]);

  const peak = peakEffort(segments);
  const musicAvailable = hasCues || canMatch;
  const mode = experience ? 'world' : plan ? 'plan' : 'free';
  const sourceKey = (['youtube', 'spotify', 'auto'] as const).find((k) => k === musicSource);
  const layoutLabel = t(layoutLabelKey(layout));
  const bikeName = t(BIKE_LABEL[bikeKind]);

  /**
   * The music screens leave this one, so whether the music is on goes with them, and stays in this
   * history entry too: the browser's Back (a swipe on a phone) returns through it. The address
   * goes along whole: the plan session or the Experience the ride belongs to comes back with it.
   */
  const openMusicScreen = (view?: 'songs'): void => {
    const state: SetupState = { musicOn: music, ...(tabata ? { tabata } : {}) };
    const query = new URLSearchParams(location.search);
    query.set('from', 'setup');
    if (view) query.set('view', view);
    void Promise.resolve(
      navigate(location.pathname + location.search, { replace: true, state }),
    ).then(() =>
      navigate(`/soundtrack/${encodeURIComponent(workout.id)}?${query.toString()}`, { state }),
    );
  };

  /** Opens the wizard on the ride as it is shown here (a plan's length and difficulty included). */
  const openSoundtrack = (): void => {
    useSoundtrackSession.getState().setWorkout(workout.id, scaledBase);
    openMusicScreen();
  };

  /** The songs of the ride, to swap, lock or shuffle; the wizard when nothing is matched yet. */
  const openSongs = (): void => {
    if (soundtrack.state !== 'ready') {
      openSoundtrack();
      return;
    }
    useSoundtrackSession.getState().setWorkout(workout.id, scaledBase);
    openMusicScreen('songs');
  };

  // What this ride will play, in order (the songs a "Match music" plan or the workout brings).
  const songs = cues.flatMap((c) => [c.track, ...(c.queue ?? [])]);
  const soundtrackNote =
    soundtrack.state === 'stale'
      ? t(
          soundtrack.staleReason === 'ownSongGone'
            ? 'soundtrack.setup.staleOwnSong'
            : 'soundtrack.setup.stale',
        )
      : soundtrack.state === 'loading'
        ? t('soundtrack.setup.loading')
        : soundtrack.state === 'error'
          ? t('soundtrack.setup.error')
          : soundtrack.state === 'none'
            ? t('soundtrack.setup.none')
            : undefined;

  // The songs of a Workouts or plan ride: what was matched, other songs, a new order.
  const songsPart = (
    <div className={styles.matchRow} data-testid="setup-soundtrack" data-state={soundtrack.state}>
      {!matching && !matchFailed && soundtrackNote !== undefined && (
        <p className={styles.note}>{soundtrackNote}</p>
      )}
      {soundtrack.state === 'ready' && songs.length > 0 && (
        <div className={styles.songs}>
          <Disclosure
            title={t('soundtrack.setup.chosen', { songs: songs.length })}
            testId="setup-songs"
          >
            <ol className={styles.songList} data-testid="setup-song-list">
              {songs.map((song, i) => (
                <li key={`${i}-${song.id}`}>
                  <b>{song.title}</b>
                  {song.artist ? <span> · {song.artist}</span> : null}
                </li>
              ))}
            </ol>
            <Button
              variant="text"
              className={styles.small}
              onClick={removeSongs}
              data-testid="setup-match-remove"
            >
              {t('soundtrack.setup.remove')}
            </Button>
          </Disclosure>
          {drawn && (
            <p className={styles.note} data-testid="setup-song-order">
              {t('soundtrack.setup.orderNewHelp')}
            </p>
          )}
        </div>
      )}
      {saveFailed && (
        <p className={styles.note} role="status" data-testid="setup-soundtrack-unsaved">
          {t('soundtrack.setup.unsaved')}
        </p>
      )}
      <div className={styles.matchActions}>
        <Button onClick={openSoundtrack} data-testid="setup-match-music">
          {soundtrack.state === 'none'
            ? t('soundtrack.entry')
            : soundtrack.state === 'stale'
              ? t('soundtrack.setup.rematch')
              : t('soundtrack.setup.change')}
        </Button>
        {soundtrack.state === 'ready' && (
          <Button
            variant="text"
            className={styles.small}
            onClick={drawOrder}
            disabled={orderCatalog.status !== 'ready'}
            data-testid="setup-song-order-again"
          >
            {t('soundtrack.setup.orderNew')}
          </Button>
        )}
      </div>
    </div>
  );

  const musicPart = (): ReactNode => {
    if (experience) {
      return (
        <>
          <SettingRow>
            <Toggle
              label={t('setup.musicInRide')}
              checked={musicOn}
              onChange={turnMusic}
              disabled={!musicAvailable}
            />
          </SettingRow>
          {musicOn && musicSource !== 'spotify' && <YouTubeTerms />}
          <SettingRow
            topic={t('experience.check.source.label')}
            help={
              <>
                <p>{t('setup.sourceHelp')}</p>
                {!spotifyConnected && (
                  <p>
                    <Link to="/settings?section=musicAdvanced" data-testid="exp-music-connect">
                      {t('experience.music.connect')}
                    </Link>
                  </p>
                )}
              </>
            }
          >
            <MusicSourceSelect />
          </SettingRow>
          <ExperienceMusicCheck
            experience={experience}
            workout={workout}
            chains={chains}
            results={checked}
            onResults={setChecked}
            spotifyConnected={spotifyConnected}
          />
          <ExperienceMusic
            experience={experience}
            workout={workout}
            connected={spotifyConnected}
            choices={matched}
            onChoices={setMatched}
          />
        </>
      );
    }
    if (!musicAvailable) {
      return (
        <p className={styles.note} data-testid="music-hint">
          {t('setup.musicDisabled')}
        </p>
      );
    }
    return (
      <MusicSheet
        choice={musicChoice}
        onChoice={chooseMusic}
        categories={taste.categories}
        onCategory={(c) =>
          changeTaste({ ...taste, categories: toggleCategory(taste.categories, c) })
        }
        polish={taste.polish === true}
        onPolish={(polish) => changeTaste({ ...taste, polish })}
        ownSongs={ownSongs}
        canMatch={canMatch}
        matching={matching}
        failed={matchFailed}
        {...(askNewSongs
          ? {
              ask: {
                text: picksStale ? songsNotice.text : t('musicSheet.pickedKeep'),
                onNew: () => newSongs(musicMode),
              },
            }
          : {})}
        onSongs={openSongs}
      >
        {musicOn && musicSource !== 'spotify' && <YouTubeTerms />}
        {canMatch && songsPart}
      </MusicSheet>
    );
  };

  const quality = experienceQualityOf(settings);
  const pickQuality = (next: ExperienceQuality): void => {
    if (next === 'auto') cinemaPick.again();
    updateSettings({ experienceQuality: next }).catch((err) =>
      console.warn('Saving the Experience quality failed', err),
    );
  };
  const qualityStatus = !autoQuality
    ? undefined
    : t(
        cinemaPick.cinema === undefined
          ? cinemaPick.noAnswer
            ? 'experience.quality.noAnswer'
            : 'experience.quality.measuring'
          : cinemaPick.cinema
            ? 'experience.quality.autoCinema'
            : 'experience.quality.autoLight',
      );

  const layoutOpts = layoutOptions(background, experience !== undefined);
  // The block axis is a setting (stored at once), the same one the ride's control bar changes.
  const axisMode =
    settings.axisMode ?? (newHud && layout === 'bottom' ? 'follow' : defaultAxisMode(axisPhone));
  const axisPart = (
    <div data-testid="part-axis">
      <h3 className={styles.label}>{t('setup.axis')}</h3>
      <Segmented
        label={t('setup.axis')}
        value={axisMode}
        options={[
          { value: 'follow', label: t('setup.axisFollow') },
          { value: 'fixed', label: t('setup.axisWhole') },
        ]}
        onChange={(next) =>
          void updateSettings({ axisMode: next }).catch((err) =>
            console.warn('Saving the axis choice failed', err),
          )
        }
      />
    </div>
  );
  // An Experience keeps to what matters: a layout and Lite. The riders appear on their own once
  // someone is picked, and the world and its scenes are fixed by the scenario.
  const experienceScreenSheet = (): ReactNode => (
    <>
      <SettingRow topic={t('setup.layout')} help={t('setup.layoutHelp')}>
        <label htmlFor="setup-layout-select">{t('setup.layout')}</label>
        <select
          id="setup-layout-select"
          value={layout}
          data-testid="setup-layout-select"
          onChange={(e) => byHand(setChosenHud)(e.target.value as LayoutKind)}
        >
          {layoutOpts.map((o) => (
            <option key={o.value} value={o.value}>
              {t(o.labelKey)}
            </option>
          ))}
        </select>
      </SettingRow>
      {axisPart}
      <SettingRow topic={t('experience.lite')} help={t('experience.liteHint')}>
        <Toggle
          label={t('experience.lite')}
          checked={background === 'basic'}
          onChange={(on) => byHand(setBackground)(on ? 'basic' : 'world')}
        />
      </SettingRow>
      {hasCinema && (
        <SettingRow
          topic={t('experience.quality.label')}
          help={t('experience.quality.help')}
          testId="setup-experience-quality"
          {...(qualityStatus ? { status: qualityStatus } : {})}
        >
          <span>{t('experience.quality.label')}</span>
          <Segmented
            label={t('experience.quality.label')}
            value={quality}
            options={EXPERIENCE_QUALITIES.map((q) => ({
              value: q,
              label: t(`experience.quality.${q}`),
            }))}
            onChange={pickQuality}
          />
        </SettingRow>
      )}
    </>
  );

  const screenSheet = (): ReactNode => (
    <>
      <div>
        <h3 className={styles.label}>{t('setup.layout')}</h3>
        <div className={styles.layoutSeg}>
          <Segmented
            label={t('setup.layout')}
            value={layout}
            options={layoutOptions(background, experience !== undefined).map((o) => ({
              value: o.value,
              label: t(o.labelKey),
            }))}
            onChange={byHand(setChosenHud)}
          />
        </div>
        {/* A solo ride (phone, smart trainer) has no group panel to switch: the note at the riders says why. */}
        {!solo && (
          <div className={styles.ridersRow}>
            <Toggle
              label={t('setup.riders')}
              checked={ridersOk && showRiders}
              onChange={byHand(setShowRiders)}
              disabled={!ridersOk}
            />
          </div>
        )}
        {!solo && ridersHint && (
          <p className={styles.note} data-testid="layout-hint">
            {t(ridersHint)}
          </p>
        )}
      </div>

      {axisPart}

      <div>
        <h3 className={styles.label}>{t('setup.background')}</h3>
        <div className={styles.tiles}>
          {BACKGROUNDS.map((b) => {
            const enabled = ENABLED_BACKGROUNDS.includes(b.value);
            return (
              <button
                key={b.value}
                type="button"
                disabled={!enabled}
                aria-pressed={background === b.value}
                onClick={() => byHand(setBackground)(b.value)}
                className={`${styles.tile} ${background === b.value ? styles.tileOn : ''}`}
              >
                <span className={`${styles.thumb} ${styles[`thumb_${b.value}`] ?? ''}`}>
                  {b.value === 'basic' && <b>{peak}</b>}
                  {b.value === 'youtube' && <Icon name="play" size={20} />}
                </span>
                <span className={styles.tileName}>
                  {t(b.labelKey)}
                  {!enabled && <small> · {t('setup.soon')}</small>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {!experience && background === 'world' && (
        <div>
          <h3 className={styles.label}>{t('setup.world')}</h3>
          <Segmented
            label={t('setup.world')}
            value={world}
            options={WORLD_CHOICES.map((w) => ({ value: w.value, label: t(w.labelKey) }))}
            onChange={byHand(setWorld)}
          />
        </div>
      )}

      {!experience && background === 'youtube' && (
        <div id="setup-youtube" data-testid="youtube-section">
          <Field
            label={t('setup.youtubeUrl')}
            {...(youtubeTrimmed !== '' && youtubeInvalid
              ? { error: t('setup.youtubeInvalid') }
              : { hint: t('setup.youtubeHint') })}
          >
            {(id) => (
              <input
                id={id}
                type="url"
                inputMode="url"
                placeholder="https://www.youtube.com/watch?v=…"
                // Missing: the sheet opens on this field (see Modal).
                {...(youtubeInvalid ? { 'data-autofocus': true } : {})}
                value={youtubeUrl}
                aria-invalid={youtubeTrimmed !== '' && youtubeInvalid}
                onChange={(e) => byHand(setYoutubeUrl)(e.target.value)}
              />
            )}
          </Field>
          <YouTubeTerms />
          {settings.recentYoutubeUrls.length > 0 && (
            <div>
              <h4 className={styles.recentTitle}>{t('setup.youtubeRecent')}</h4>
              <ul className={styles.recent} aria-label={t('setup.youtubeRecent')}>
                {settings.recentYoutubeUrls.map((u) => (
                  <li key={u}>
                    <button type="button" onClick={() => byHand(setYoutubeUrl)(u)}>
                      {u}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </>
  );

  const signalsPart = (): ReactNode => (
    <>
      <SettingRow>
        <Toggle label={t('setup.beeps')} checked={beeps} onChange={byHand(setBeeps)} />
      </SettingRow>
      <SettingRow topic={t('setup.coachCues')} help={t('setup.coachCuesHelp')}>
        <Toggle label={t('setup.coachCues')} checked={coach} onChange={byHand(setCoach)} />
      </SettingRow>
    </>
  );

  const whoPart = (): ReactNode => (
    <section className={styles.part} data-testid="part-who">
      <h3 className={styles.label}>{t('setup.who')}</h3>
      <div className={styles.chips}>
        {players.map((p, i) => {
          const on = riders.includes(p.id);
          return (
            <Chip
              key={p.id}
              on={on}
              className={styles.person}
              disabled={!solo && !on && selected.length >= MAX_SESSION_PLAYERS}
              onClick={() => togglePlayer(p.id)}
              // "Pick a rider" opens the sheet on the riders, or on the form when it is open.
              {...(i === 0 && toRiders && !adding && noFtp.length === 0
                ? { 'data-autofocus': true }
                : {})}
            >
              <span className={styles.avatar} aria-hidden="true">
                {p.name.trim().charAt(0).toUpperCase()}
              </span>
              {!showsWatts
                ? p.name
                : p.ftpGuess
                  ? t('setup.noFtp', { name: p.name })
                  : t('setup.watts', { name: p.name, ftp: p.ftp })}
            </Chip>
          );
        })}
        <Chip
          className={`${styles.person} ${styles.add}`}
          onClick={() => setAdding((v) => !v)}
          aria-expanded={adding}
        >
          <Icon name="plus" size={16} />
          {t('setup.add')}
        </Chip>
      </div>
      {solo ? (
        <p className={styles.note} data-testid="solo-note" data-solo={solo}>
          {t(SOLO_HINT[solo])}
        </p>
      ) : (
        selected.length >= MAX_SESSION_PLAYERS && (
          <p className={styles.note}>{t('setup.maxPlayers')}</p>
        )
      )}
      {adding && (
        <AddPlayerForm
          showsWatts={showsWatts}
          onAdd={addPlayer}
          onCancel={() => setAdding(false)}
        />
      )}
      {noFtp.map((p, i) => (
        <FtpForm key={p.id} player={p} onSave={saveFtp} focus={toRiders && i === 0} />
      ))}
    </section>
  );

  // A phone that carries one rider has nobody to pick: the part shows only when there is a choice
  // (two people in the app) or something to ask for. Once seen, it stays until the sheet closes.
  const picksRiders =
    !phone ||
    players.length > 1 ||
    adding ||
    (!hasPlayers && (showsWatts || players.length > 0)) ||
    noFtp.length > 0;
  const [ridersKept, setRidersKept] = useState(false);
  const showSheet = (id: SheetId | undefined): void => {
    setOpenSheet(id);
    setRidersKept(id !== undefined && picksRiders);
    if (id !== undefined) return;
    setAdding(false);
    setToRiders(false);
  };

  const soundSheet = (): ReactNode => (
    <>
      <section className={styles.part} data-testid="part-music">
        <h3 className={styles.label}>{t('musicSheet.title')}</h3>
        {musicPart()}
      </section>
      {/* The same setting as in Settings, stored at once: no copy of it here. */}
      <section className={styles.part} data-testid="part-voice">
        <CoachVoiceSettings />
      </section>
      <section className={styles.part} data-testid="part-signals">
        {signalsPart()}
      </section>
    </>
  );

  const devicesSheet = (): ReactNode => (
    <>
      {/* Only the devices this bike can use: a plain knob bike is never offered a trainer. */}
      <section className={styles.part} data-testid="part-bike">
        <DevicesPanel
          variant="compact"
          showTrainer={bikePairsTrainer(bikeKind)}
          showWatts={showsWatts}
          testLink
        />
        {!devices.supported && devices.unsupportedReason !== 'ios' && (
          <p className={styles.note}>{t('setup.noBluetooth')}</p>
        )}
      </section>
      {(picksRiders || ridersKept) && whoPart()}
    </>
  );

  const soundValue = [
    !musicAvailable
      ? t('setup.musicStatusNone')
      : !musicOn
        ? t('setup.noMusic')
        : experience
          ? t(`setup.source.${sourceKey ?? 'youtube'}`)
          : t(`musicSheet.${musicChoice}`),
    musicOn && !experience && songs.length > 0 && songsLabel(songs.length),
    resolveCoachVoice(settings).on && t('setup.voiceOn'),
  ];
  const screenValue = [
    layoutLabel,
    experience
      ? background === 'basic' && t('setup.lite')
      : t(BACKGROUNDS.find((b) => b.value === background)!.labelKey),
  ];
  const riderNames = pickPlayers(players, riders)
    .map((p) => (showsWatts && p.ftpGuess ? t('setup.noFtp', { name: p.name }) : p.name))
    .join(', ');
  const devicesValue = [
    bikeKind === 'smart' && t(trainerConnected ? 'setup.trainerRowOn' : 'setup.trainerRowOff'),
    devices.hr.status === 'connected' && t('devices.hr'),
    picksRiders && (hasPlayers ? riderNames : showsWatts && t('setup.nobody')),
  ];
  const line = (parts: readonly (string | false)[]): string => parts.filter(Boolean).join(' · ');
  const tiles: SetupTile<SheetId>[] = [
    {
      id: 'sound',
      icon: 'music',
      label: t('setup.sound'),
      value: line(soundValue),
      attention: unplayable.length > 0 || (picksStale && !matching),
      sheet: soundSheet,
    },
    {
      id: 'screen',
      icon: 'layout',
      label: t('setup.screen'),
      value: line(screenValue),
      attention: youtubeInvalid,
      sheet: experience ? experienceScreenSheet : screenSheet,
    },
    {
      id: 'devices',
      icon: 'heart',
      label: t('setup.devices'),
      value: line(devicesValue) || t('setup.noDevices'),
      attention:
        (showsWatts && (!hasPlayers || noFtp.length > 0)) ||
        (bikeKind === 'smart' && !trainerConnected),
      sheet: devicesSheet,
    },
  ];

  if (rideNow) {
    return <RideHold waiting={music && loadingSongs ? t('setup.startWaits') : undefined} />;
  }

  return (
    <main data-testid="setup-screen" data-mode={mode} className={styles.page}>
      <div className={styles.grid}>
        <Card className={styles.summary}>
          {plan && (
            <span
              data-testid="setup-badge"
              className={`${styles.badge} ${plan.slot === 'progres' ? styles.progres : styles.freestyle}`}
            >
              {t('setup.badgeWeek', {
                kind: t(plan.slot === 'progres' ? 'tag.progres' : 'tag.freestyle'),
                n: plan.week,
              })}
            </span>
          )}
          {experience && (
            <p className={styles.kicker} data-testid="setup-experience">
              {t('experience.kicker')}
            </p>
          )}
          <h1>{experience ? experienceText(experience, lang).title : text.name}</h1>
          {workout.source.kind === 'user' && (
            <Link
              to={`/editor/${encodeURIComponent(workout.id)}`}
              className={styles.editLink}
              data-testid="setup-edit"
            >
              {t('editor.edit')}
            </Link>
          )}
          <div className={styles.chart}>
            <ProfileChart segments={segments} height="clamp(4.5rem, 16vw, 6.875rem)" thick />
          </div>
          <div className={styles.stats}>
            <div>
              <b data-testid="setup-time">{formatClock(totalSec(segments))}</b>
              <span>{t('setup.time')}</span>
            </div>
            {experience ? (
              <div>
                <b data-testid="setup-songs">{scaled.songs?.length ?? 0}</b>
                <span>{t('setup.songs')}</span>
              </div>
            ) : (
              <div>
                <b data-testid="setup-blocks">{segments.length}</b>
                <span>{t('setup.blocks')}</span>
              </div>
            )}
            <div>
              <b className={styles.peak}>{peak}</b>
              <span>{t('setup.peak')}</span>
            </div>
          </div>
        </Card>

        <div className={styles.options}>
          <SetupTiles tiles={tiles} open={openSheet} onOpen={showSheet} />
          {/* The bike is picked on top of Start: here it is only said, with a way to change it. */}
          <p className={styles.bikeLine} data-testid="setup-bike">
            <span>
              {t('setup.bikeRow')}: {bikeName}
            </span>
            <button
              type="button"
              className={styles.linkBtn}
              onClick={() => setBikeOpen(true)}
              data-testid="setup-bike-edit"
              aria-label={`${t('setup.bikeEdit')}: ${bikeName}`}
            >
              {t('setup.bikeChange')}
            </button>
          </p>
          {canTabata && (
            <div className={`${styles.finisher} ${tabata ? styles.finisherOn : ''}`}>
              <Toggle label={t('setup.tabata')} checked={tabata} onChange={setTabataWanted} />
              <p className={styles.note} data-testid="setup-tabata-note">
                {t(tabataMin > 4 ? 'setup.tabataNoteRest' : 'setup.tabataNote', { min: tabataMin })}
              </p>
            </div>
          )}
          <StartBar
            notices={notices}
            anyway={startAnyway}
            {...(startWaits ? { waiting: t('setup.startWaits') } : {})}
            disabled={!startAnyway && (youtubeInvalid || unplayable.length > 0)}
            onStart={pressStart}
          />
        </div>
      </div>

      {bikeOpen && <BikeWizard onClose={() => setBikeOpen(false)} />}
    </main>
  );
}

function AddPlayerForm({
  showsWatts,
  onAdd,
  onCancel,
}: {
  /** Whether the bike measures power; if not, only the name is asked for. */
  showsWatts: boolean;
  onAdd: (p: Player) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useT();
  const [name, setName] = useState('');
  const [ftp, setFtp] = useState('');
  const [errors, setErrors] = useState<{ name?: string; ftp?: string; save?: string }>({});
  const [saving, setSaving] = useState(false);
  // A ref, not just state: a second submit can arrive before React re-renders with saving=true.
  const inFlight = useRef(false);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (inFlight.current) return;
    const trimmed = ftp.trim();
    const parsed = playerSchema.safeParse({
      id: newId(),
      name,
      ftp: !showsWatts ? DEFAULT_PLAYER_FTP : trimmed === '' ? Number.NaN : Number(trimmed),
      ...(showsWatts ? {} : { ftpGuess: true }),
    });
    if (!parsed.success) {
      const fields = new Set(parsed.error.issues.map((i) => i.path[0]));
      setErrors({
        ...(fields.has('name') ? { name: t('setup.nameError') } : {}),
        ...(fields.has('ftp') ? { ftp: t('setup.ftpError') } : {}),
      });
      return;
    }
    setErrors({});
    inFlight.current = true;
    setSaving(true);
    onAdd(parsed.data)
      .catch((err) => {
        console.warn('Saving the new player failed', err);
        setErrors({ save: t('setup.saveError') });
      })
      .finally(() => {
        inFlight.current = false;
        setSaving(false);
      });
  };

  return (
    <form className={styles.addForm} onSubmit={submit} noValidate data-testid="add-player-form">
      <Field label={t('setup.playerName')} {...(errors.name ? { error: errors.name } : {})}>
        {(id) => (
          <input
            id={id}
            value={name}
            maxLength={24}
            autoFocus
            data-autofocus
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </Field>
      {showsWatts && (
        <SettingRow topic={t('setup.playerFtp')} help={t('setup.ftpHelp')}>
          <Field label={t('setup.playerFtp')} {...(errors.ftp ? { error: errors.ftp } : {})}>
            {(id) => (
              <input
                id={id}
                inputMode="numeric"
                value={ftp}
                onChange={(e) => setFtp(e.target.value)}
              />
            )}
          </Field>
        </SettingRow>
      )}
      {errors.save && (
        <p role="alert" className={styles.saveError}>
          {errors.save}
        </p>
      )}
      <div className={styles.addButtons}>
        <Button onClick={onCancel}>{t('setup.playerCancel')}</Button>
        <Button type="submit" variant="primary" disabled={saving}>
          {t('setup.playerSave')}
        </Button>
      </div>
    </form>
  );
}

/** Asks a rider added without watts for the FTP this bike needs. */
function FtpForm({
  player,
  onSave,
  focus,
}: {
  player: Player;
  onSave: (player: Player, ftp: number) => Promise<void>;
  /** The sheet opens on this field. */
  focus: boolean;
}) {
  const t = useT();
  const [text, setText] = useState('');
  const [error, setError] = useState<MessageKey>();
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (text.trim() === '' || !isValidFtp(Number(text))) {
      setError('setup.ftpError');
      return;
    }
    setError(undefined);
    onSave(player, Number(text)).catch((err) => {
      console.warn('Saving the FTP failed', err);
      setError('setup.saveError');
    });
  };
  return (
    <form className={styles.ftpForm} onSubmit={submit} noValidate data-testid="ftp-form">
      <Field
        label={t('setup.ftpFor', { name: player.name })}
        {...(error ? { error: t(error) } : { hint: t('setup.ftpHelp') })}
      >
        {(id) => (
          <input
            id={id}
            inputMode="numeric"
            maxLength={3}
            {...(focus ? { 'data-autofocus': true } : {})}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </Field>
      <Button type="submit">{t('settings.equipment.ftpSave')}</Button>
    </form>
  );
}
