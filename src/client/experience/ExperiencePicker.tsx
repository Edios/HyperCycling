import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useSearchParams,
  useViewTransitionState,
} from 'react-router-dom';
import { experienceText, type Experience } from '../../domain/experience';
import { useLibrary } from '../data/useLibrary';
import { useSettings } from '../data/useSettings';
import { useLang, useT, type MessageKey } from '../i18n';
import { useDoneToday } from '../select/done-today';
import { useMediaQuery } from '../training/useMediaQuery';
import { clipFeed, lookShots } from './clip-feed';
import { useClipPolicy, type ClipPolicy } from './clip-policy';
import { COMING_SOON } from './coming-soon';
import { doorClip, doorOf, doorPoints, doors, type Door, type DoorShape } from './doors';
import { featuredExperience, useCompletedWorkouts } from './featured';
import { LiveClip } from './LiveClip';
import { effortRange } from './model';
import { MotionSwitch } from './MotionSwitch';
import { SceneStill } from './SceneStill';
import { visibleExperiences } from './visible';
import styles from './ExperiencePicker.module.css';

export function experienceSetupUrl(e: Experience): string {
  return `/setup/${encodeURIComponent(e.workoutRef.id)}?exp=${encodeURIComponent(e.id)}`;
}

/** The full screen of a ride (or of a world still in the making). */
export const experienceUrl = (id: string): string => `/experiences/${encodeURIComponent(id)}`;

/**
 * Location state of a full-screen entry that has an app page behind it, so "back" may step
 * back in history. Set on every push into the stage and kept across `replace`. The history key
 * cannot tell: a replace changes it without adding an entry.
 */
export const PAGE_BEHIND = { pageBehind: true };
export const hasPageBehind = (state: unknown): boolean =>
  (state as Partial<typeof PAGE_BEHIND> | null)?.pageBehind === true;

/** How long one fragment plays behind a door. */
const SHOT_SEC = 6;
/** A door must stay the chosen one this long before anything is loaded for it. */
const CLIP_DELAY_MS = 900;
/** The doors stand in a row to swipe through. */
const SWIPE_QUERY = '(max-width: 760px)';

/**
 * Experience tab: a corridor of doors, one per world, each showing its own scene (redesign v3,
 * mockup "experience"). A door leads to the ride's full screen. One door at a time shows a short
 * live fragment: the one under the pointer or focus, on a phone the one in the middle. Until the
 * rider picks, it is the door of the newest ride not completed yet.
 */
export function ExperiencePicker() {
  const t = useT();
  const policy = useClipPolicy();
  const all = useMemo(() => doors(visibleExperiences(), COMING_SOON), []);
  const completed = useCompletedWorkouts();
  const featured = useMemo(
    () => featuredExperience(visibleExperiences(), completed ?? new Set()),
    [completed],
  );
  const featuredDoor = all.find(
    (d) => d.kind === 'world' && d.series.variants.some((v) => v.id === featured?.id),
  )?.id;
  const [picked, setLive] = useState<string>();
  const live = picked ?? featuredDoor;
  const [params] = useSearchParams();
  const { state } = useLocation();
  const swipe = useMediaQuery(SWIPE_QUERY);
  const row = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!swipe || !row.current || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setLive((e.target as HTMLElement).dataset.door);
        }
      },
      { root: row.current, threshold: 0.7 },
    );
    for (const el of row.current.children) io.observe(el);
    return () => io.disconnect();
  }, [swipe]);

  // On a phone the row starts at that door, unless the rider has already swiped.
  const loaded = completed !== undefined;
  useEffect(() => {
    const el = row.current;
    if (!swipe || !loaded || !el || el.scrollLeft > 0) return;
    const door = [...el.children].find((c) => (c as HTMLElement).dataset.door === featuredDoor);
    if (door && door !== el.firstElementChild)
      door.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [swipe, loaded, featuredDoor]);

  // An older link or shortcut to a scenario (`/experiences?e=<id>`) opens its full screen.
  const linkedId = params.get('e');
  if (linkedId) return <Navigate to={experienceUrl(linkedId)} state={state} replace />;

  return (
    <div className={styles.page} data-testid="experience-picker">
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>{t('experience.title')}</h1>
          <p className={styles.intro}>{t('experience.tagline')}</p>
        </div>
        <MotionSwitch policy={policy} />
      </header>
      <ul ref={row} className={styles.doors} data-testid="experience-grid">
        {all.map((d) => (
          <li
            key={d.id}
            data-door={d.id}
            data-kind={d.kind}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse' && d.kind === 'world') setLive(d.id);
            }}
            onFocus={() => {
              if (d.kind === 'world') setLive(d.id);
            }}
          >
            {d.kind === 'world' ? (
              <WorldDoor d={d} live={d.id === live} policy={policy} completed={completed} />
            ) : (
              <SoonDoor d={d} motion={policy.motion} />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function DoorFrame({ shape }: { shape: DoorShape }) {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <polygon vectorEffect="non-scaling-stroke" points={doorPoints(shape)} />
    </svg>
  );
}

function WorldDoor({
  d,
  live,
  policy,
  completed,
}: {
  d: Extract<Door, { kind: 'world' }>;
  live: boolean;
  policy: ClipPolicy;
  completed: ReadonlySet<string> | undefined;
}) {
  const t = useT();
  const [lang] = useLang();
  const { workouts } = useLibrary();
  const { settings } = useSettings();
  const done = useDoneToday();
  const { variants, theme } = d.series;
  const first = variants[0]!;
  // The door opens on the newest ride of its world that is not completed yet.
  const url = experienceUrl((featuredExperience(variants, completed ?? new Set()) ?? first).id);
  const opening = useViewTransitionState(url);
  const looks = doorOf(first).front;
  const [look, setLook] = useState(looks[0]);
  // The fullest variant has every scene of the world.
  const source = variants.at(-1)!;
  const workout = workouts.find((w) => w.id === source.workoutRef.id);
  // A phone would feel the world engine start under the swiping finger: there the picture only
  // drifts (CSS), and the live clip waits for the full screen.
  const touch = useMediaQuery('(pointer: coarse)');
  const playing = live && policy.clips && !touch;
  const feed = useMemo(
    () => (playing && workout ? clipFeed(source, workout, settings.effortTable) : undefined),
    [playing, workout, source, settings.effortTable],
  );
  const shots = useMemo(() => (feed ? lookShots(feed, looks, SHOT_SEC) : []), [feed, looks]);

  const peak = Math.max(
    0,
    ...variants.map((v) => {
      const w = workouts.find((x) => x.id === v.workoutRef.id);
      return (w && effortRange(w, settings.effortTable)?.max) ?? 0;
    }),
  );
  const lengths = [...new Set(variants.map((v) => v.lengthMin))].map(String);
  const facts = [
    `${new Intl.ListFormat(lang, { type: 'disjunction' }).format(lengths)} ${t('common.min')}`,
    peak > 0 ? t('experience.upTo', { n: peak }) : undefined,
  ];
  return (
    <Link
      to={url}
      state={PAGE_BEHIND}
      viewTransition={policy.motion}
      className={styles.door}
      style={{ '--glow': d.glow } as CSSProperties}
      data-testid="experience-card"
      data-experience={d.id}
    >
      <span
        className={styles.leaf}
        style={opening ? { viewTransitionName: 'experience-door' } : undefined}
      >
        <DoorFrame shape={d.shape} />
        <span className={styles.scene} style={{ clipPath: doorClip(d.shape) }}>
          <span className={styles.drift} data-drifting={live && policy.motion && !playing}>
            <SceneStill look={look} />
          </span>
          {feed && shots.length > 0 && (
            <LiveClip
              key={source.id}
              feed={feed}
              shots={shots}
              onLook={setLook}
              delayMs={CLIP_DELAY_MS}
            />
          )}
        </span>
      </span>
      <span className={styles.spill} aria-hidden="true" />
      <span className={styles.caption}>
        <b>
          {theme && theme !== 'abstract'
            ? t(`experience.theme.${theme}` as MessageKey)
            : experienceText(first, lang).title}
        </b>
        <span>{facts.filter(Boolean).join(', ')}</span>
        {variants.some((v) => done.has(v.workoutRef.id)) && (
          <span className={styles.done} data-testid="done-today">
            ✓ {t('home.doneToday')}
          </span>
        )}
      </span>
    </Link>
  );
}

function SoonDoor({ d, motion }: { d: Extract<Door, { kind: 'soon' }>; motion: boolean }) {
  const t = useT();
  const url = experienceUrl(d.id);
  const opening = useViewTransitionState(url);
  return (
    <Link
      to={url}
      state={PAGE_BEHIND}
      viewTransition={motion}
      className={styles.door}
      data-testid="experience-card"
      data-experience={d.id}
      data-soon
    >
      <span
        className={styles.leaf}
        style={opening ? { viewTransitionName: 'experience-door' } : undefined}
      >
        <DoorFrame shape={d.shape} />
        <span className={styles.scene} style={{ clipPath: doorClip(d.shape) }}>
          <SceneStill art={d.scenario.art} />
        </span>
      </span>
      <span className={styles.spill} aria-hidden="true" />
      <span className={styles.caption}>
        <b>{t(`experience.soon.${d.scenario.id}.title` as MessageKey)}</b>
        <span>{t('experience.soonTag')}</span>
      </span>
    </Link>
  );
}
