import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { effortRow } from '../../domain/effort';
import { experienceText, type Experience } from '../../domain/experience';
import { useLibrary } from '../data/useLibrary';
import { useSettings } from '../data/useSettings';
import { useLang, useT, type MessageKey } from '../i18n';
import { useDoneToday } from '../select/done-today';
import { clearRideNow, requestRideNow } from '../training/ride-again';
import { originStore, rememberOrigin } from '../training/ride-origin';
import { primeSound } from '../training/sound';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { chapterShot, clipFeed, lookShots } from './clip-feed';
import { useClipPolicy, type ClipPolicy } from './clip-policy';
import { COMING_SOON } from './coming-soon';
import { doorOf, doorPoints, soonShape, stageClip, type DoorShape } from './doors';
import { useMusicSource } from '../music/music-source';
import { YouTubeTerms } from '../youtube/YouTubeTerms';
import { experienceSetupUrl, experienceUrl, hasPageBehind, PAGE_BEHIND } from './ExperiencePicker';
import { LiveClip } from './LiveClip';
import {
  chapterCards,
  effortRange,
  formatSongTime,
  groupSeries,
  type ChapterCard,
  type SoonScenario,
} from './model';
import { MotionSwitch } from './MotionSwitch';
import { raiseCurtain } from './ride-curtain';
import { SceneStill } from './SceneStill';
import { ScenarioList } from './ScenarioList';
import { stillOf } from './stills';
import { useSongsLabel } from './useSongsLabel';
import { visibleExperiences } from './visible';
import styles from './ExperienceStage.module.css';

/** One fragment on the full screen, before it starts over. */
const SHOT_SEC = 20;
/** The screen settles and takes its first taps before the world engine starts. */
const CLIP_DELAY_MS = 1000;
/** A chapter shows this long before the next one comes by itself. */
const CHAPTER_MS = 4500;

/**
 * `/experiences/:id`: the way into a ride, full screen (redesign v3, mockup "experience"). First
 * the poster, a dark place with the world's door in it; "Enter" opens the door and the chapters of
 * the ride pass by with their songs; "Ride" goes the same way as "Ride" on the Start screen.
 */
export function ExperienceStage() {
  const { id = '' } = useParams();
  const soon = COMING_SOON.find((s) => s.id === id);
  if (soon) return <SoonPoster s={soon} />;
  // A world still in preview stays hidden here too: its workout is not in the library either.
  const e = visibleExperiences().find((x) => x.id === id);
  if (!e) return <Navigate to="/experiences" replace />;
  return <RideStage e={e} />;
}

/** Goes back where the rider came from; with no app page behind, goes to `fallback`. */
function useBack(fallback: string): () => void {
  const navigate = useNavigate();
  const behind = hasPageBehind(useLocation().state);
  return useCallback(() => {
    if (behind) navigate(-1);
    else navigate(fallback, { replace: true });
  }, [navigate, behind, fallback]);
}

/**
 * Keys of the screen, unless a dialog is open over it. Bound before the screen paints (layout
 * effects): a plain effect may run after, and a key pressed in between was lost.
 */
function useKeys(onKey: (key: string) => void): void {
  const latest = useRef(onKey);
  useLayoutEffect(() => {
    latest.current = onKey;
  });
  useLayoutEffect(() => {
    const handle = (ev: KeyboardEvent): void => {
      if (document.querySelector('[role="dialog"]')) return;
      latest.current(ev.key);
    };
    // Before the dialog hears the key: its Escape closes only the dialog.
    window.addEventListener('keydown', handle, true);
    return () => window.removeEventListener('keydown', handle, true);
  }, []);
}

function Stage(props: {
  step: 'poster' | 'chapters';
  shape: DoorShape;
  policy: ClipPolicy;
  back: { label: string; go(): void };
  /** The picture inside the door, the whole screen once it is open. */
  scene: ReactNode;
  outside?: string | undefined;
  children: ReactNode;
}) {
  const { step, shape, policy, back } = props;
  const open = step === 'chapters';
  return (
    <main
      className={styles.stage}
      data-testid="experience-stage"
      data-step={step}
      data-calm={!policy.motion || undefined}
    >
      <div className={styles.outside} aria-hidden="true">
        <SceneStill look={props.outside} />
      </div>
      <div className={styles.view} style={{ clipPath: stageClip(shape, open) }} aria-hidden="true">
        <div className={styles.picture}>{props.scene}</div>
      </div>
      <svg
        className={styles.frame}
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <polygon vectorEffect="non-scaling-stroke" points={doorPoints(shape)} />
      </svg>
      <div className={styles.scrim} aria-hidden="true" />
      <header className={styles.top}>
        <button
          type="button"
          className={styles.back}
          onClick={back.go}
          data-testid="experience-back"
        >
          <Icon name="back" size={20} />
          {back.label}
        </button>
        <MotionSwitch policy={policy} />
      </header>
      {props.children}
    </main>
  );
}

function RideStage({ e }: { e: Experience }) {
  const [params] = useSearchParams();
  const { workouts } = useLibrary();
  const { settings } = useSettings();
  const policy = useClipPolicy();
  const t = useT();
  const [lang] = useLang();
  const navigate = useNavigate();
  const step = params.get('step') === 'chapters' ? 'chapters' : 'poster';
  const url = experienceUrl(e.id);
  const goBack = useBack(step === 'chapters' ? url : '/experiences');
  // Opened by its address: a ride from here comes back to this poster, not to an older tab (the
  // stage is outside the app shell, which records the tabs).
  const { state } = useLocation();
  const direct = !hasPageBehind(state);
  useEffect(() => {
    if (direct) rememberOrigin(originStore(), url);
  }, [direct, url]);
  const workout = workouts.find((w) => w.id === e.workoutRef.id);
  const chapters = useMemo(
    () => (workout ? chapterCards(workout, e, settings.effortTable) : []),
    [workout, e, settings.effortTable],
  );
  const door = doorOf(e);

  // The chapter shown; belongs to one visit of the chapter step.
  const [at, setAt] = useState({ step, index: 0, auto: true });
  if (at.step !== step) setAt({ step, index: 0, auto: true });
  const index = Math.min(at.index, Math.max(0, chapters.length - 1));
  const pick = (i: number): void => setAt({ step, index: i, auto: false });
  const turning = step === 'chapters' && at.auto && policy.motion && index < chapters.length - 1;
  useEffect(() => {
    if (!turning) return undefined;
    const id = setTimeout(
      () => setAt((cur) => (cur.auto ? { ...cur, index: cur.index + 1 } : cur)),
      CHAPTER_MS,
    );
    return () => clearTimeout(id);
  }, [turning, index]);

  const look =
    step === 'chapters'
      ? chapters[index]?.look
      : (door.front.find((l) => chapters.some((c) => c.look === l)) ?? chapters[0]?.look);

  const feed = useMemo(
    () => (policy.clips && workout ? clipFeed(e, workout, settings.effortTable) : undefined),
    [policy.clips, workout, e, settings.effortTable],
  );
  const shots = useMemo(() => {
    if (!feed || look === undefined) return [];
    const chapter = step === 'chapters' ? feed.chapters[index] : undefined;
    const shot = chapter && chapterShot(chapter, SHOT_SEC);
    return shot ? [shot] : lookShots(feed, [look], SHOT_SEC);
  }, [feed, look, step, index]);

  // The pictures of the coming chapters, so that turning to one never waits for the network.
  useEffect(() => {
    for (const c of chapters) {
      const src = stillOf(c.look);
      if (src) new Image().src = src;
    }
  }, [chapters]);

  const enter = (): void => void navigate(`${url}?step=chapters`, { state: PAGE_BEHIND });
  const ride = (): void => {
    if (!workout) return;
    primeSound();
    // The same way as "Ride" on Start: the setup starts the ride at once unless something is missing.
    requestRideNow(workout.id);
    if (policy.motion) {
      // The still, already loaded: nothing to prepare between the tap and the ride.
      const picture = stillOf(look);
      if (picture !== undefined) raiseCurtain({ picture, workoutId: workout.id });
    }
    void navigate(experienceSetupUrl(e));
  };

  useKeys((key) => {
    if (key === 'Escape') goBack();
    if (step !== 'chapters') return;
    if (key === 'ArrowRight' && index < chapters.length - 1) pick(index + 1);
    if (key === 'ArrowLeft' && index > 0) pick(index - 1);
  });

  return (
    <Stage
      step={step}
      shape={door.shape}
      policy={policy}
      outside={door.outside}
      back={{
        label: step === 'chapters' ? experienceText(e, lang).title : t('experience.doors'),
        go: goBack,
      }}
      scene={
        <>
          <SceneStill look={look} />
          {feed && shots.length > 0 && (
            <LiveClip key={e.id} feed={feed} shots={shots} delayMs={CLIP_DELAY_MS} />
          )}
        </>
      }
    >
      {step === 'poster' ? (
        <Poster e={e} chapters={chapters} ready={workout !== undefined} onEnter={enter} />
      ) : (
        <Chapters e={e} chapters={chapters} index={index} onPick={pick} onRide={ride} />
      )}
    </Stage>
  );
}

/** "5 chapters" with the plural form of the language. */
function useChaptersLabel(): (n: number) => string {
  const t = useT();
  const [lang] = useLang();
  return (n) => {
    const form = new Intl.PluralRules(lang).select(n);
    const key = form === 'one' || form === 'few' || form === 'many' ? form : 'other';
    return t(`experience.chapters.${key}`, { n });
  };
}

function Poster({
  e,
  chapters,
  ready,
  onEnter,
}: {
  e: Experience;
  chapters: readonly ChapterCard[];
  ready: boolean;
  onEnter(): void;
}) {
  const t = useT();
  const [lang] = useLang();
  const navigate = useNavigate();
  const { state } = useLocation();
  const songsLabel = useSongsLabel();
  const chaptersLabel = useChaptersLabel();
  const { workouts } = useLibrary();
  const { settings } = useSettings();
  const done = useDoneToday().has(e.workoutRef.id);
  const musicSource = useMusicSource();
  const [listOpen, setListOpen] = useState(false);
  const enterRef = useRef<HTMLButtonElement>(null);
  useEffect(() => enterRef.current?.focus({ preventScroll: true }), []);

  const text = experienceText(e, lang);
  const { theme } = e.worldTheme;
  const variants = groupSeries(visibleExperiences()).find((s) => s.variants.includes(e))
    ?.variants ?? [e];
  const workout = workouts.find((w) => w.id === e.workoutRef.id);
  const peak = workout && effortRange(workout, settings.effortTable)?.max;
  const songs = chapters.reduce((n, c) => n + c.songs.length, 0);
  return (
    <section className={styles.poster} data-testid="experience-poster" data-experience={e.id}>
      <h1>{theme === 'abstract' ? text.title : t(`experience.theme.${theme}` as MessageKey)}</h1>
      <p className={styles.lead}>{text.description}</p>
      <div role="group" aria-label={t('experience.variantLabel')} className={styles.lengths}>
        {variants.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={v.id === e.id}
            data-variant={v.id}
            onClick={() => {
              if (v.id !== e.id) void navigate(experienceUrl(v.id), { replace: true, state });
            }}
          >
            {v.lengthMin} {t('common.min')}
            <span>{t(`experience.level.${v.level}`)}</span>
          </button>
        ))}
      </div>
      <p className={styles.facts} data-testid="experience-facts">
        {[
          chaptersLabel(chapters.length),
          songsLabel(songs),
          peak !== undefined ? t('experience.upTo', { n: peak }) : undefined,
        ]
          .filter(Boolean)
          .join(', ')}
        . {t('experience.musicInScript')}
        {done && (
          <span className={styles.done} data-testid="done-today">
            {' '}
            ✓ {t('home.doneToday')}
          </span>
        )}
      </p>
      <div className={styles.actions}>
        <Button
          ref={enterRef}
          variant="primary"
          size="big"
          onClick={onEnter}
          disabled={!ready}
          data-testid="experience-enter"
        >
          {t('experience.enter')}
        </Button>
        <Button
          variant="text"
          onClick={() => setListOpen(true)}
          disabled={!ready}
          data-testid="experience-details"
        >
          {t('experience.wholeScript')}
        </Button>
      </div>
      {musicSource !== 'spotify' && <YouTubeTerms />}
      {listOpen && workout && (
        <Modal title={text.title} onClose={() => setListOpen(false)}>
          <ScenarioList e={e} workout={workout} />
        </Modal>
      )}
    </section>
  );
}

function Chapters({
  e,
  chapters,
  index,
  onPick,
  onRide,
}: {
  e: Experience;
  chapters: readonly ChapterCard[];
  index: number;
  onPick(i: number): void;
  onRide(): void;
}) {
  const t = useT();
  const { settings } = useSettings();
  const rideRef = useRef<HTMLButtonElement>(null);
  useEffect(() => rideRef.current?.focus({ preventScroll: true }), []);
  const nameOf = (c: ChapterCard, i: number): string =>
    c.look
      ? t(`experience.looks.${c.look}` as MessageKey)
      : t('experience.slotUnnamed', { n: i + 1 });
  const c = chapters[index];
  return (
    <section className={styles.chapters} data-testid="experience-chapters" data-experience={e.id}>
      {c && (
        <div key={index} className={styles.chapter} data-testid="experience-chapter">
          <div className={styles.number} aria-hidden="true">
            {index + 1}
          </div>
          <div>
            <h1>{nameOf(c, index)}</h1>
            {c.look && (
              <p className={styles.lead}>{t(`experience.lookLines.${c.look}` as MessageKey)}</p>
            )}
            <div className={styles.songs}>
              <Icon name="music" size={20} />
              <ul data-testid="experience-chapter-songs">
                {c.songs.length > 0 ? (
                  c.songs.map((s, i) => <li key={`${i}-${s}`}>{s}</li>)
                ) : (
                  <li>{t('experience.noSong')}</li>
                )}
              </ul>
            </div>
            <p>
              {formatSongTime(c.durationSec)},{' '}
              {c.minEffort === c.maxEffort
                ? t('experience.slotEffort', { effort: c.maxEffort })
                : t('experience.cardEffort', { min: c.minEffort, max: c.maxEffort })}
            </p>
          </div>
        </div>
      )}
      <div className={styles.bottom}>
        <div role="group" aria-label={t('experience.chapterNav')} className={styles.profile}>
          {chapters.map((x, i) => (
            <button
              key={i}
              type="button"
              style={{ flexGrow: x.durationSec }}
              aria-current={i === index ? 'step' : undefined}
              aria-label={t('experience.chapterOf', {
                n: i + 1,
                name: nameOf(x, i),
                time: formatSongTime(x.durationSec),
              })}
              onClick={() => onPick(i)}
            >
              <span className={styles.bars}>
                {x.segments.map((s) => {
                  const level = s.effortStart >= s.effortEnd ? s.effortStart : s.effortEnd;
                  return (
                    <i
                      key={s.index}
                      style={
                        {
                          flexGrow: s.durationSec,
                          height: `${level * 10}%`,
                          background: effortRow(level, settings.effortTable).color,
                        } as CSSProperties
                      }
                    />
                  );
                })}
              </span>
              <span className={styles.label}>
                {i + 1} <span>{nameOf(x, i)}</span>
              </span>
            </button>
          ))}
        </div>
        <div className={styles.go}>
          <Button
            ref={rideRef}
            variant="primary"
            size="big"
            onClick={onRide}
            disabled={chapters.length === 0}
            data-testid="experience-ride"
          >
            <Icon name="play" size={24} /> {t('home.ride')}
          </Button>
          <Link
            to={experienceSetupUrl(e)}
            onClick={clearRideNow}
            className={styles.settings}
            data-testid="experience-settings"
          >
            {t('home.rideSettings')} ›
          </Link>
        </div>
      </div>
    </section>
  );
}

function SoonPoster({ s }: { s: SoonScenario }) {
  const t = useT();
  const policy = useClipPolicy();
  const goBack = useBack('/experiences');
  useKeys((key) => {
    if (key === 'Escape') goBack();
  });
  return (
    <Stage
      step="poster"
      shape={soonShape(s)}
      policy={policy}
      back={{ label: t('experience.doors'), go: goBack }}
      scene={<SceneStill art={s.art} />}
    >
      <section className={styles.poster} data-testid="experience-poster" data-experience={s.id}>
        <h1 className={styles.long}>{t(`experience.soon.${s.id}.title` as MessageKey)}</h1>
        <p className={styles.lead}>{t(`experience.soon.${s.id}.description` as MessageKey)}</p>
        <p className={styles.facts}>
          {s.lengthMin} {t('common.min')}, {t('experience.upTo', { n: s.peak })}
        </p>
        <p className={styles.lead} data-testid="experience-soon-note">
          {t('experience.soonNote')}
        </p>
      </section>
    </Stage>
  );
}
