import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { Workout } from '../../domain/workout';
import { ImportModal } from '../editor/ImportModal';
import { useLibrary } from '../data/useLibrary';
import { useLang, useT } from '../i18n';
import { useRideNow } from '../training/useRideNow';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import {
  countsAsRide,
  filterLibrary,
  FILTER_IDS,
  GROUP_LIMIT,
  groupLibrary,
  type GroupId,
  rotationHint,
  tagKey,
  type FilterId,
} from './model';
import { useLastSession } from './useActivePlan';
import { WorkoutList } from './WorkoutList';
import { WorkoutPreview } from './WorkoutPreview';
import styles from './FreestyleTab.module.css';

const NARROW_QUERY = '(max-width: 759.98px)';

/** True below the 760px breakpoint, where the preview becomes a bottom sheet. */
function useNarrow(): boolean {
  const get = (): boolean =>
    typeof window.matchMedia === 'function' && window.matchMedia(NARROW_QUERY).matches;
  const [narrow, setNarrow] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(NARROW_QUERY);
    const on = (): void => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return narrow;
}

/**
 * Freestyle tab (redesign v3): search box, filter chips, rows with an effort ring and a profile
 * strip; the preview is a card on the right on wide screens and a bottom sheet on phones.
 */
export function FreestyleTab() {
  const t = useT();
  const [lang] = useLang();
  const { workouts, loaded } = useLibrary();
  const navigate = useNavigate();
  const rideNow = useRideNow();
  const narrow = useNarrow();
  const [importing, setImporting] = useState(false);
  const [filter, setFilter] = useState<FilterId>('all');
  const [query, setQuery] = useState('');
  // A link or shortcut to a workout (`/freestyle?w=<id>`) opens its preview; nothing starts.
  // A new link while the tab is open (a shortcut tapped again) selects that workout too.
  const [params] = useSearchParams();
  const linkedId = params.get('w');
  const [selectedId, setSelectedId] = useState<string | null>(linkedId);
  const [sheetOpen, setSheetOpen] = useState(linkedId !== null);
  const [seenLink, setSeenLink] = useState(linkedId);
  if (linkedId !== seenLink) {
    setSeenLink(linkedId);
    if (linkedId !== null) {
      setSelectedId(linkedId);
      setSheetOpen(true);
    }
  }
  const lastRide = useLastSession();
  const [now] = useState(() => Date.now());
  const hint = useMemo(() => {
    const w = workouts.find((x) => x.id === lastRide?.workoutId);
    return rotationHint(w, lastRide && countsAsRide(lastRide) ? lastRide.endedAt : undefined, now);
  }, [workouts, lastRide, now]);
  const shown = useMemo(
    () => filterLibrary(workouts, filter, query, lang),
    [workouts, filter, query, lang],
  );
  // The whole library (no chip, no search) comes in groups of a few rows each (audit N-09).
  const groups = useMemo(
    () => (filter === 'all' && query.trim() === '' ? groupLibrary(shown) : null),
    [shown, filter, query],
  );
  const [expanded, setExpanded] = useState<ReadonlySet<GroupId>>(() => new Set());
  const groupRows = (id: GroupId, list: Workout[]): Workout[] =>
    expanded.has(id) ? list : list.slice(0, GROUP_LIMIT);
  // The rows on screen, top to bottom: what the arrow keys walk through.
  const visible = groups ? groups.flatMap((g) => groupRows(g.id, g.workouts)) : shown;
  // The pane always shows something on wide screens; on phones only a tapped row is selected.
  // The linked workout stays selected even when its group shows only its first rows.
  const activeId =
    selectedId !== null &&
    (visible.some((w) => w.id === selectedId) ||
      (selectedId === linkedId && shown.some((w) => w.id === selectedId)))
      ? selectedId
      : narrow
        ? null
        : (visible[0]?.id ?? null);
  const active = visible.find((w) => w.id === activeId) ?? shown.find((w) => w.id === activeId);
  const sheetShown = narrow && sheetOpen && active !== undefined;

  useEffect(() => {
    if (!sheetShown) return;
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === 'Escape') setSheetOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheetShown]);

  const select = (id: string): void => {
    setSelectedId(id);
    setSheetOpen(true);
  };

  const onListKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (visible.length === 0) return;
    const idx = visible.findIndex((w) => w.id === activeId);
    let next = -1;
    if (e.key === 'ArrowDown') next = Math.min(visible.length - 1, idx + 1);
    else if (e.key === 'ArrowUp') next = Math.max(0, idx < 0 ? 0 : idx - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = visible.length - 1;
    else if (e.key === 'Enter' && active) {
      e.preventDefault();
      if (!e.repeat) rideNow(`/setup/${encodeURIComponent(active.id)}`, active.id);
      return;
    } else return;
    e.preventDefault();
    const w = visible[next] as Workout;
    setSelectedId(w.id);
    const row = document.getElementById(`wk-${w.id}`);
    row?.scrollIntoView?.({ block: 'nearest' });
    // Into the next or previous group: its list takes the focus.
    const list = row?.closest<HTMLElement>('[role="listbox"]');
    if (list && list !== e.currentTarget) list.focus();
  };
  const toggleGroup = (id: GroupId): void =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const actions = (
    <div className={styles.actions}>
      <Button variant="text" className={styles.link} onClick={() => setImporting(true)}>
        {t('free.importFile')}
      </Button>
      <Button variant="primary" onClick={() => void navigate('/editor/new')}>
        {t('free.newWorkout')}
      </Button>
    </div>
  );
  // Wide screens: the preview is a column of its own from the top of the page, so its Ride button
  // is on screen without scrolling (a tablet on its side); Import and New move next to the search.
  const pane = active && !narrow;

  return (
    <div className={`${styles.page} ${pane ? styles.withPane : ''}`}>
      <div className={styles.main}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{t('nav.trainings')}</h1>
          <span className={styles.count} aria-live="polite">
            {loaded ? t('free.count', { n: shown.length }) : ''}
          </span>
          {narrow && actions}
        </div>
        <div className={styles.searchRow}>
          <label className={styles.searchBox}>
            <svg
              className={styles.searchIcon}
              viewBox="0 0 24 24"
              width="20"
              height="20"
              aria-hidden="true"
              focusable="false"
            >
              <circle cx="11" cy="11" r="6" fill="none" stroke="currentColor" strokeWidth="1.9" />
              <path d="M20 20l-4-4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              className={styles.search}
              aria-label={t('free.searchLabel')}
              placeholder={t('free.searchPlaceholder')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {!narrow && actions}
        </div>
        <div className={styles.chips} role="group" aria-label={t('free.filterLabel')}>
          {FILTER_IDS.map((id) => (
            <Chip key={id} on={filter === id} onClick={() => setFilter(id)}>
              {t(`free.filters.${id}`)}
            </Chip>
          ))}
        </div>
        {hint && filter === 'all' && query.trim() === '' && (
          <p className={styles.hint} data-testid="rotation-hint">
            {t(hint.filter === 'zone2' ? 'free.hintAfterHard' : 'free.hintAfterEasy', {
              kind: t(tagKey(hint.last)),
            })}
            <Button variant="text" className={styles.link} onClick={() => setFilter(hint.filter)}>
              {t('free.hintShow')}
            </Button>
          </p>
        )}
        {!loaded ? (
          <div className={styles.ghosts} aria-busy="true" data-testid="freestyle-loading">
            <p className={styles.loading} role="status">
              {t('free.loading')}
            </p>
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className={styles.ghost} aria-hidden="true">
                <i />
                <i />
              </div>
            ))}
          </div>
        ) : shown.length === 0 ? (
          <div className={styles.empty} data-testid="freestyle-empty">
            <div className={styles.zones} aria-hidden="true" />
            <h2 className={styles.emptyTitle}>
              {query.trim() !== '' ? t('free.emptyFor', { q: query.trim() }) : t('free.empty')}
            </h2>
            {query.trim() !== '' && <p>{t('free.emptyHint')}</p>}
            {query.trim() !== '' && (
              <Button onClick={() => setQuery('')}>{t('free.clearSearch')}</Button>
            )}
          </div>
        ) : (
          <div className={styles.layout}>
            {groups ? (
              <div className={styles.groups}>
                {groups.map((g) => {
                  const title = t(`free.groups.${g.id}`);
                  const more = g.workouts.length - GROUP_LIMIT;
                  // HIIT and Short leave the music classes to Recommended: the chip has them all.
                  const chip = g.id === 'hiit' || g.id === 'short' ? g.id : undefined;
                  const total = chip ? filterLibrary(shown, chip, '', lang).length : 0;
                  return (
                    <section
                      key={g.id}
                      className={styles.group}
                      aria-labelledby={`grp-${g.id}`}
                      data-testid={`group-${g.id}`}
                    >
                      <div className={styles.groupHead}>
                        <h2 id={`grp-${g.id}`} className={styles.groupTitle}>
                          {title} <span className={styles.groupCount}>{g.workouts.length}</span>
                        </h2>
                        {chip && total > g.workouts.length && (
                          <Button
                            variant="text"
                            className={styles.more}
                            data-testid={`group-all-${g.id}`}
                            // Starts with the visible text (axe label-content-name-mismatch).
                            aria-label={t(`free.groupAllLabel.${chip}`, { n: total })}
                            title={t('free.groupAllHint', {
                              n: total - g.workouts.length,
                            })}
                            onClick={() => setFilter(chip)}
                          >
                            {t('free.groupAll', { n: total })}
                          </Button>
                        )}
                      </div>
                      <WorkoutList
                        workouts={groupRows(g.id, g.workouts)}
                        activeId={activeId}
                        onSelect={select}
                        onKeyDown={onListKey}
                        label={title}
                      />
                      {more > 0 && (
                        <Button
                          variant="text"
                          className={styles.more}
                          aria-expanded={expanded.has(g.id)}
                          data-testid={`group-more-${g.id}`}
                          onClick={() => toggleGroup(g.id)}
                        >
                          {expanded.has(g.id)
                            ? t('free.showLess')
                            : t('free.showMore', { n: more })}
                        </Button>
                      )}
                    </section>
                  );
                })}
              </div>
            ) : (
              <WorkoutList
                workouts={shown}
                activeId={activeId}
                onSelect={select}
                onKeyDown={onListKey}
              />
            )}
          </div>
        )}
      </div>
      {pane && (
        <aside
          className={styles.pane}
          aria-label={t('free.previewLabel')}
          data-testid="preview-pane"
        >
          <WorkoutPreview key={active.id} workout={active} />
        </aside>
      )}
      {sheetShown && active && (
        <>
          <div
            className={styles.dim}
            data-testid="sheet-dim"
            onClick={() => setSheetOpen(false)}
            aria-hidden="true"
          />
          <div
            className={styles.sheet}
            role="dialog"
            aria-modal="true"
            aria-label={t('free.previewLabel')}
            data-testid="preview-sheet"
          >
            <WorkoutPreview key={active.id} workout={active} onClose={() => setSheetOpen(false)} />
          </div>
        </>
      )}
      {importing && (
        <ImportModal
          onClose={() => setImporting(false)}
          onOpen={(w: Workout) => {
            setImporting(false);
            void navigate('/editor/new', { state: { imported: w } });
          }}
        />
      )}
    </div>
  );
}
