import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { experienceText, type Experience } from '../../domain/experience';
import { flattenWorkout } from '../../domain/segments';
import type { Workout } from '../../domain/workout';
import { builtinExperiences } from '../data/builtin';
import { useLibrary } from '../data/useLibrary';
import { useSettings } from '../data/useSettings';
import { useLang, useT, type MessageKey } from '../i18n';
import { translateContentText } from '../training/content-text';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { ProfileChart } from '../ui/ProfileChart';
import { COMING_SOON } from './coming-soon';
import {
  catalogFilters,
  catalogItems,
  effortRange,
  featuredExperience,
  itemId,
  matchesFilter,
  scenarioRows,
  type CatalogFilter,
  type CatalogItem,
  type SoonScenario,
} from './model';
import { useSongsLabel } from './useSongsLabel';
import { useDoneToday } from '../select/done-today';
import styles from './ExperiencePicker.module.css';

export function experienceSetupUrl(e: Experience): string {
  return `/setup/${encodeURIComponent(e.workoutRef.id)}?exp=${encodeURIComponent(e.id)}`;
}

type Art = 'grid' | 'abstract' | SoonScenario['art'];

function artOf(item: CatalogItem): Art {
  if (item.kind === 'soon') return item.scenario.art;
  return item.experience.worldTheme.theme === 'neon-grid' ? 'grid' : 'abstract';
}

/** Card art: CSS only (a sun over a lit grid for Neon Grid, a gradient for the others). */
function ExperienceArt({ art, big = false }: { art: Art; big?: boolean }) {
  return (
    <div className={`${styles.art} ${big ? styles.artBig : ''}`} data-art={art} aria-hidden="true">
      {art === 'grid' && (
        <>
          <span className={styles.sun} />
          <span className={styles.floor} />
        </>
      )}
    </div>
  );
}

function filterLabel(f: CatalogFilter, t: ReturnType<typeof useT>): string {
  if (f.startsWith('theme:')) return t(`experience.theme.${f.slice(6)}` as MessageKey);
  return t(`experience.filters.${f}` as MessageKey);
}

/**
 * Experience tab: one promoted ride on top, a grid of every scenario under filter chips (ones
 * coming soon dimmed), and the chosen scenario's details in a collapsible section with Start.
 */
export function ExperiencePicker() {
  const t = useT();
  const items = useMemo(() => catalogItems(builtinExperiences, COMING_SOON), []);
  const filters = useMemo(() => catalogFilters(items), [items]);
  const featured = useMemo(() => featuredExperience(builtinExperiences), []);
  const [filter, setFilter] = useState<CatalogFilter>('all');
  // A link or shortcut to a scenario (`/experiences?e=<id>`) opens its details; nothing starts.
  const [params] = useSearchParams();
  const linkedId = params.get('e');
  const [selectedId, setSelectedId] = useState<string | undefined>(() => linkedId ?? featured?.id);
  // A new link while the tab is open selects that scenario too.
  const [seenLink, setSeenLink] = useState(linkedId);
  if (linkedId !== seenLink) {
    setSeenLink(linkedId);
    if (linkedId !== null) setSelectedId(linkedId);
  }
  const detailsRef = useRef<HTMLElement>(null);
  // A linked scenario: its details are what the rider came for.
  useEffect(() => {
    if (linkedId !== null) detailsRef.current?.scrollIntoView?.({ block: 'start' });
  }, [linkedId]);

  const visible = items.filter((i) => matchesFilter(i, filter));
  const selected = items.find((i) => itemId(i) === selectedId) ?? items[0];

  return (
    <div className={styles.page} data-testid="experience-picker">
      <h1 className={styles.title}>{t('experience.title')}</h1>
      <p className={styles.intro}>{t('experience.intro')}</p>

      {featured && <FeaturedCard e={featured} />}

      <section className={styles.catalog} aria-labelledby="experience-all">
        <div className={styles.catalogHead}>
          <h2 id="experience-all" className={styles.eyebrow}>
            {t('experience.all', { n: items.length })}
          </h2>
        </div>
        <div role="group" aria-label={t('experience.filterLabel')} className={styles.chips}>
          {filters.map((f) => (
            <Chip key={f} on={f === filter} onClick={() => setFilter(f)} data-filter={f}>
              {filterLabel(f, t)}
            </Chip>
          ))}
        </div>
        <div className={styles.grid} data-testid="experience-grid">
          {visible.map((item) => (
            <Tile
              key={itemId(item)}
              item={item}
              on={selected !== undefined && itemId(item) === itemId(selected)}
              onPick={() => {
                setSelectedId(itemId(item));
                detailsRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
              }}
            />
          ))}
        </div>
      </section>

      {selected && (
        <section
          ref={detailsRef}
          className={styles.selected}
          data-testid="experience-selected"
          data-experience={itemId(selected)}
        >
          {selected.kind === 'ride' ? (
            <RideDetails key={selected.experience.id} e={selected.experience} />
          ) : (
            <SoonDetails s={selected.scenario} />
          )}
        </section>
      )}
    </div>
  );
}

function useWorkoutOf(e: Experience): Workout | undefined {
  const { workouts } = useLibrary();
  return workouts.find((w) => w.id === e.workoutRef.id);
}

function FeaturedCard({ e }: { e: Experience }) {
  const t = useT();
  const [lang] = useLang();
  const navigate = useNavigate();
  const songsLabel = useSongsLabel();
  const { settings } = useSettings();
  const workout = useWorkoutOf(e);
  const text = experienceText(e, lang);
  const segments = useMemo(
    () => (workout ? flattenWorkout(workout, settings.effortTable) : []),
    [workout, settings.effortTable],
  );
  const range = workout ? effortRange(workout, settings.effortTable) : undefined;
  const songs = workout?.songs?.length ?? 0;
  const theme = e.worldTheme.theme;
  return (
    <Card className={styles.featured} data-testid="experience-featured" data-experience={e.id}>
      <div className={styles.featuredArt}>
        <ExperienceArt art={theme === 'neon-grid' ? 'grid' : 'abstract'} big />
        <span className={styles.badge}>{t('experience.featured')}</span>
      </div>
      <div className={styles.featuredBody}>
        <p className={styles.kicker}>
          {theme === 'abstract'
            ? t('experience.kicker')
            : t('experience.seriesKicker', {
                title: t(`experience.theme.${theme}` as MessageKey),
              })}
        </p>
        <h2 className={styles.name}>{text.title}</h2>
        <p className={styles.desc}>{text.description}</p>
        {segments.length > 0 && (
          <div className={styles.chart}>
            <ProfileChart segments={segments} height="3.25rem" />
          </div>
        )}
        <p className={styles.facts} data-testid="experience-featured-facts">
          {[
            range ? t('experience.upTo', { n: range.max }) : undefined,
            songsLabel(songs),
            `${e.lengthMin} ${t('common.min')}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <Button
          variant="primary"
          className={styles.startBtn}
          data-testid="experience-featured-start"
          disabled={!workout}
          onClick={() => navigate(experienceSetupUrl(e))}
        >
          <Icon name="play" size={18} />
          {t('experience.start')}
        </Button>
      </div>
    </Card>
  );
}

function Tile({ item, on, onPick }: { item: CatalogItem; on: boolean; onPick: () => void }) {
  const t = useT();
  const [lang] = useLang();
  const { workouts } = useLibrary();
  const { settings } = useSettings();
  let title: string;
  let meta: string;
  if (item.kind === 'ride') {
    const e = item.experience;
    const w = workouts.find((x) => x.id === e.workoutRef.id);
    const range = w ? effortRange(w, settings.effortTable) : undefined;
    title = experienceText(e, lang).title;
    meta = [`${e.lengthMin} ${t('common.min')}`, range && t('experience.upTo', { n: range.max })]
      .filter(Boolean)
      .join(' · ');
  } else {
    const s = item.scenario;
    title = t(`experience.soon.${s.id}.title` as MessageKey);
    meta = [
      t('experience.soonTag'),
      `${s.lengthMin} ${t('common.min')}`,
      t('experience.upTo', { n: s.peak }),
    ].join(' · ');
  }
  return (
    <button
      type="button"
      className={`${styles.tile} ${item.kind === 'soon' ? styles.soon : ''}`}
      aria-pressed={on}
      onClick={onPick}
      data-testid="experience-card"
      data-experience={itemId(item)}
      data-soon={item.kind === 'soon' || undefined}
    >
      <ExperienceArt art={artOf(item)} />
      <span className={styles.tileText}>
        <b>{title}</b>
        <span>{meta}</span>
      </span>
    </button>
  );
}

function RideDetails({ e }: { e: Experience }) {
  const t = useT();
  const [lang] = useLang();
  const navigate = useNavigate();
  const songsLabel = useSongsLabel();
  const { settings } = useSettings();
  const workout = useWorkoutOf(e);
  const rows = workout ? scenarioRows(workout, e, settings.effortTable) : [];
  const range = workout ? effortRange(workout, settings.effortTable) : undefined;
  const title = experienceText(e, lang).title;
  const doneToday = useDoneToday().has(e.workoutRef.id);
  const summary = `${e.lengthMin} ${t('common.min')}${range ? ` · ${songsLabel(rows.length)} · ${t('experience.peak', { n: range.max })}` : ''}`;

  return (
    <>
      <p className={styles.eyebrow}>
        {t('experience.selected', { title })}
        {doneToday && (
          <span className={styles.done} data-testid="done-today">
            {' '}
            ✓ {t('home.doneToday')}
          </span>
        )}
      </p>
      <details className={styles.acc} data-testid="experience-details">
        <summary>
          <span className={styles.accMain}>
            <span className={styles.accTitle} data-testid="experience-scenario-summary">
              {summary}
            </span>
            <span className={styles.accSub}>{t('experience.inside')}</span>
          </span>
          <span className={styles.chev}>
            <Icon name="chevron" size={22} />
          </span>
        </summary>
        <ol className={styles.scenario} data-testid="experience-scenario">
          {rows.map((r, i) => {
            const song = r.title ? (r.artist ? `${r.artist} – ${r.title}` : r.title) : undefined;
            const effort =
              r.minEffort === r.maxEffort ? String(r.maxEffort) : `${r.minEffort}–${r.maxEffort}`;
            return (
              <li key={r.id} className={styles.slot}>
                <span className={styles.slotNum}>{i + 1}</span>
                <span className={styles.slotMain}>
                  <span className={styles.slotTitle}>
                    {r.look
                      ? t(`experience.looks.${r.look}` as MessageKey)
                      : t('experience.slotUnnamed', { n: i + 1 })}
                  </span>
                  <span className={styles.slotSub}>
                    <Icon name="music" size={13} />
                    <span className={styles.slotSong} title={song}>
                      {song ?? t('experience.noSong')}
                    </span>
                  </span>
                  {r.cue && (
                    <span className={styles.slotCue} data-testid="scenario-cue">
                      {translateContentText(r.cue, 'cue')}
                    </span>
                  )}
                </span>
                <span className={styles.slotEffort}>{effort}/10</span>
                <span className={styles.slotTime} data-testid="scenario-time">
                  {r.time}
                </span>
              </li>
            );
          })}
        </ol>
      </details>
      <Button
        variant="primary"
        className={styles.startBtn}
        data-testid="experience-start"
        onClick={() => navigate(experienceSetupUrl(e))}
        disabled={!workout}
      >
        <Icon name="play" size={18} />
        {t('experience.startNamed', { title })}
      </Button>
    </>
  );
}

function SoonDetails({ s }: { s: SoonScenario }) {
  const t = useT();
  return (
    <>
      <p className={styles.eyebrow}>
        {t('experience.selected', { title: t(`experience.soon.${s.id}.title` as MessageKey) })}
      </p>
      <Card className={styles.soonCard}>
        <p className={styles.desc}>{t(`experience.soon.${s.id}.description` as MessageKey)}</p>
        <p className={styles.soonNote} data-testid="experience-soon-note">
          {t('experience.soonNote')}
        </p>
      </Card>
    </>
  );
}
