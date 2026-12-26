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
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { effortRow } from '../../domain/effort';
import { experienceText, type Experience } from '../../domain/experience';
import type { Workout } from '../../domain/workout';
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
import { experienceSetupUrl, experienceUrl, hasPageBehind } from './ExperiencePicker';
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
 * `/experiences/:id`: the way into a ride, full screen (redesign v3, mockup "experience"). The
 * door opens by itself onto one screen: what the ride is, its lengths, the chapters passing by with
 * their songs, and "Ride", which goes the same way as "Ride" on the Start screen. An older link with
 * `?step=chapters` (once a second step) opens the same screen.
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
      // Enter held down on a door must not go on to press "Ride" here.
      if (ev.key === 'Enter' && ev.repeat) ev.preventDefault();
      latest.current(ev.key);
    };
    // Before the dialog hears the key: its Escape closes only the dialog.
    window.addEventListener('keydown', handle, true);
    return () => window.removeEventListener('keydown', handle, true);
  }, []);
}

function Stage(props: {
  /** The door opens onto the scene; a world in the making keeps it shut. */
  open: boolean;
  shape: DoorShape;
  policy: ClipPolicy;
  onBack(): void;
  /** The picture inside the door, the whole screen once it is open. */
  scene: ReactNode;
  outside?: string | undefined;
  children: ReactNode;
}) {
  const { open, shape, policy } = props;
  const t = useT();
  const shut = stageClip(shape, false);
  return (
    <main
      className={styles.stage}
      data-testid="experience-stage"
      data-open={open}
      data-calm={!policy.motion || undefined}
    >
      <div className={styles.outside} aria-hidden="true">
        <SceneStill look={props.outside} />
      </div>
      <div
        className={styles.view}
        style={{ clipPath: open ? stageClip(shape, true) : shut, '--shut': shut } as CSSProperties}
        aria-hidden="true"
      >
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
          onClick={props.onBack}
          data-testid="experience-back"
        >
          <Icon name="back" size={20} />
          {t('experience.doors')}
        </button>
        <MotionSwitch policy={policy} />
      </header>
      {props.children}
    </main>
  );
}

function RideStage({ e }: { e: Experience }) {
  const { workouts } = useLibrary();
  const { settings } = useSettings();
  const policy = useClipPolicy();
  const navigate = useNavigate();
  const musicSource = useMusicSource();
  const url = experienceUrl(e.id);
  const goBack = useBack('/experiences');
  // Opened by its address: a ride from here comes back to this screen, not to an older tab (the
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

  // The chapter shown; another length starts again from its first one.
  const [at, setAt] = useState({ id: e.id, index: 0, auto: true });
  if (at.id !== e.id) setAt({ id: e.id, index: 0, auto: true });
  const index = Math.min(at.index, Math.max(0, chapters.length - 1));
  const pick = (i: number): void => setAt({ id: e.id, index: i, auto: false });
  const turning = at.auto && policy.motion && index < chapters.length - 1;
  useEffect(() => {
    if (!turning) return undefined;
    const id = setTimeout(
      () => setAt((cur) => (cur.auto ? { ...cur, index: cur.index + 1 } : cur)),
      CHAPTER_MS,
    );
    return () => clearTimeout(id);
  }, [turning, index, e.id]);

  const look = chapters[index]?.look;

  const feed = useMemo(
    () => (policy.clips && workout ? clipFeed(e, workout, settings.effortTable) : undefined),
    [policy.clips, workout, e, settings.effortTable],
  );
  const shots = useMemo(() => {
    if (!feed || look === undefined) return [];
    const chapter = feed.chapters[index];
    const shot = chapter && chapterShot(chapter, SHOT_SEC);
    return shot ? [shot] : lookShots(feed, [look], SHOT_SEC);
  }, [feed, look, index]);

  // The pictures of the coming chapters, so that turning to one never waits for the network.
  useEffect(() => {
    for (const c of chapters) {
      const src = stillOf(c.look);
      if (src) new Image().src = src;
    }
  }, [chapters]);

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
    if (key === 'ArrowRight' && index < chapters.length - 1) pick(index + 1);
    if (key === 'ArrowLeft' && index > 0) pick(index - 1);
  });

  return (
    <Stage
      open
      shape={door.shape}
      policy={policy}
      outside={door.outside}
      onBack={goBack}
      scene={
        <>
          <SceneStill look={look} />
          {feed && shots.length > 0 && (
            <LiveClip key={e.id} feed={feed} shots={shots} delayMs={CLIP_DELAY_MS} />
          )}
        </>
      }
    >
      <section className={styles.panel} data-testid="experience-poster" data-experience={e.id}>
        <div className={styles.content}>
          <About e={e} chapters={chapters} workout={workout} />
          <Chapters chapters={chapters} index={index} onPick={pick} />
          <Go e={e} workout={workout} onRide={ride} />
          {musicSource !== 'spotify' && (
            <div className={styles.terms}>
              <YouTubeTerms />
            </div>
          )}
        </div>
      </section>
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

/** What the ride is, and its lengths. */
function About({
  e,
  chapters,
  workout,
}: {
  e: Experience;
  chapters: readonly ChapterCard[];
  workout: Workout | undefined;
}) {
  const t = useT();
  const [lang] = useLang();
  const navigate = useNavigate();
  const { state } = useLocation();
  const songsLabel = useSongsLabel();
  const chaptersLabel = useChaptersLabel();
  const { settings } = useSettings();
  const done = useDoneToday().has(e.workoutRef.id);

  const text = experienceText(e, lang);
  const { theme } = e.worldTheme;
  const variants = groupSeries(visibleExperiences()).find((s) => s.variants.includes(e))
    ?.variants ?? [e];
  const peak = workout && effortRange(workout, settings.effortTable)?.max;
  const songs = chapters.reduce((n, c) => n + c.songs.length, 0);
  return (
    <div className={styles.about}>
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
    </div>
  );
}

/** The chapters passing by over the picture, and the whole ride as a profile to pick them from. */
function Chapters({
  chapters,
  index,
  onPick,
}: {
  chapters: readonly ChapterCard[];
  index: number;
  onPick(i: number): void;
}) {
  const t = useT();
  const { settings } = useSettings();
  const nameOf = (c: ChapterCard, i: number): string =>
    c.look
      ? t(`experience.looks.${c.look}` as MessageKey)
      : t('experience.slotUnnamed', { n: i + 1 });
  const chapterText = (c: ChapterCard, i: number, songsId?: string): ReactNode => (
    <>
      <div className={styles.number} aria-hidden="true">
        {i + 1}
      </div>
      <div>
        <h2>{nameOf(c, i)}</h2>
        {c.look && (
          <p className={styles.line}>{t(`experience.lookLines.${c.look}` as MessageKey)}</p>
        )}
        <div className={styles.songs}>
          <Icon name="music" size={20} />
          <ul data-testid={songsId}>
            {c.songs.length > 0 ? (
              c.songs.map((s, k) => <li key={`${k}-${s}`}>{s}</li>)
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
    </>
  );
  const c = chapters[index];
  return (
    <>
      <div className={styles.passing}>
        {/* Unseen, they keep the room of the longest chapter: nothing jumps when one turns. */}
        {chapters.map((x, i) => (
          <div key={`room-${i}`} className={styles.room} aria-hidden="true">
            {chapterText(x, i)}
          </div>
        ))}
        {c && (
          <div key={index} className={styles.chapter} data-testid="experience-chapter">
            {chapterText(c, index, 'experience-chapter-songs')}
          </div>
        )}
      </div>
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
    </>
  );
}

function Go({
  e,
  workout,
  onRide,
}: {
  e: Experience;
  workout: Workout | undefined;
  onRide(): void;
}) {
  const t = useT();
  const [lang] = useLang();
  const [listOpen, setListOpen] = useState(false);
  const ready = workout !== undefined;
  const rideRef = useRef<HTMLButtonElement>(null);
  // Opened by its address, the library may load after the screen: the focus waits for it, and
  // stays where the rider has put it since.
  useEffect(() => {
    const free = document.activeElement === null || document.activeElement === document.body;
    if (ready && (free || !document.activeElement?.closest('main')))
      rideRef.current?.focus({ preventScroll: true });
  }, [ready]);
  return (
    <div className={styles.go}>
      <Button
        ref={rideRef}
        variant="primary"
        size="big"
        onClick={onRide}
        disabled={!ready}
        data-testid="experience-ride"
      >
        <Icon name="play" size={24} /> {t('home.ride')}
      </Button>
      <div className={styles.more}>
        <button
          type="button"
          onClick={() => setListOpen(true)}
          disabled={!ready}
          data-testid="experience-details"
        >
          {t('experience.wholeScript')}
        </button>
        <Link to={experienceSetupUrl(e)} onClick={clearRideNow} data-testid="experience-settings">
          {t('home.rideSettings')} ›
        </Link>
      </div>
      {listOpen && workout && (
        <Modal title={experienceText(e, lang).title} onClose={() => setListOpen(false)}>
          <ScenarioList e={e} workout={workout} />
        </Modal>
      )}
    </div>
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
      open={false}
      shape={soonShape(s)}
      policy={policy}
      onBack={goBack}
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
