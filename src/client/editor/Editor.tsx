import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { Link, useBlocker, useNavigate } from 'react-router-dom';
import { DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { flattenWorkout } from '../../domain/segments';
import { trainingLoad } from '../../domain/training-load';
import { totalDurationSec, type Workout } from '../../domain/workout';
import { getRepositories } from '../data/repositories';
import { holdUnsavedWork } from '../pwa/unsaved-work';
import { useSettings } from '../data/useSettings';
import { localizedText } from '../data/localized';
import { useLang, useT, type MessageKey } from '../i18n';
import { formatClock } from '../training/format';
import { useMediaQuery } from '../training/useMediaQuery';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Disclosure } from '../ui/Disclosure';
import { Segmented } from '../ui/Segmented';
import { Toast } from '../ui/Toast';
import { ClassCard } from '../class/ClassCard';
import { DoseWarnings } from '../class/DoseWarnings';
import { duplicateAndSave } from './duplicate';
import {
  createEditorState,
  editorReducer,
  type EditorState,
  type NewBlockKind,
} from './editor-state';
import { EDITOR_TOUR_KEY, EDITOR_TOUR_STEPS, EDITOR_TOUR_STEPS_PHONE } from './editor-tour';
import { BlockList } from './BlockList';
import { BlockTable } from './BlockTable';
import { blockTitle } from './block-text';
import { readEditorView, writeEditorView, type EditorView } from './editor-view';
import { FallbackPlaylist } from './FallbackPlaylist';
import { Inspector, type TrackDrafts } from './Inspector';
import { MetaBar } from './MetaBar';
import { MoreMenu, type MoreMenuItem } from './MoreMenu';
import { findBlock, hardMinutes, insertPlace, saveIssue, shortcutToAction } from './model';
import { MusicLane } from './MusicLane';
import { Palette, PALETTE_PREFIX } from './Palette';
import { RecipeModal } from './RecipeModal';
import { SongModal } from './SongModal';
import { SongSection } from './SongSection';
import { Timeline, TIMELINE_DROP_ID } from './Timeline';
import type { TrackDraft, TrackFocus } from './TrackField';
import { CoachMarks } from '../tour/CoachMarks';
import { shouldAutoStart } from '../tour/tour-state';
import { useTour } from '../tour/useTour';
import styles from './Editor.module.css';
import { Icon } from '../ui/Icon';

/** A phone: one column, the block panel is a sheet, no table. */
const PHONE = '(max-width: 760px)';
/** A phone or a low window: the music lane shows only when there is music. */
const COMPACT = '(max-width: 760px), (max-height: 599px)';

export interface EditorProps {
  initial: Workout;
  /** Built-in workouts cannot be edited; the user duplicates them instead. */
  readOnly: boolean;
  /** Not stored yet: Save is available straight away and navigates to the stored id. */
  isNew: boolean;
  /** An imported draft starts with unsaved changes; an untouched blank draft does not. */
  startDirty?: boolean;
  /** Opens the tutorial by itself on the first visit (the route does; plain test renders do not). */
  tourAuto?: boolean;
}

function initState(initial: Workout, startDirty: boolean): EditorState {
  const base = createEditorState(initial);
  // A different reference makes undo-to-start stay dirty for an imported draft.
  return startDirty ? { ...base, saved: { ...initial }, dirty: true } : base;
}

export function Editor({
  initial,
  readOnly,
  isNew,
  startDirty = false,
  tourAuto = false,
}: EditorProps) {
  const t = useT();
  const [lang] = useLang();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const table = settings.effortTable;
  const [state, dispatch] = useReducer(editorReducer, undefined, () =>
    initState(initial, startDirty),
  );
  const { workout } = state;
  const [toast, setToast] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [focusTrack, setFocusTrack] = useState<TrackFocus>(false);
  const [showCard, setShowCard] = useState(false);
  const [showRecipes, setShowRecipes] = useState(false);
  const [songOf, setSongOf] = useState<string | undefined>();
  const [more, setMore] = useState(false);
  const [drafts, setDrafts] = useState<TrackDrafts>({});
  const setDraft = (blockId: string, d: TrackDraft | undefined): void =>
    setDrafts((prev) => {
      const { [blockId]: _old, ...rest } = prev;
      void _old;
      return d ? { ...rest, [blockId]: d } : rest;
    });
  /** The last selected block: on a phone its panel must be closed before a block can be added. */
  const [lastId, setLastId] = useState<string | undefined>();
  if (state.selectedId !== undefined && state.selectedId !== lastId) setLastId(state.selectedId);
  const [storedView, setStoredView] = useState<EditorView>(readEditorView);
  const phone = useMediaQuery(PHONE);
  const compact = useMediaQuery(COMPACT);
  const touch = useMediaQuery('(pointer: coarse)');
  const view: EditorView = phone ? 'blocks' : storedView;
  // Built-ins are shown in the UI language, like the tiles; own workouts show their stored text.
  const shown = readOnly ? localizedText(workout, lang) : workout;
  const [nameDraft, setNameDraft] = useState(shown.name);
  const [nameSeen, setNameSeen] = useState(shown.name);
  if (nameSeen !== shown.name) {
    setNameSeen(shown.name);
    setNameDraft(shown.name);
  }

  const stateRef = useRef(state);
  const dirtyRef = useRef(state.dirty && !readOnly);
  // Layout effect: the ref must be current as soon as a commit lands (Ctrl+S right after a blur).
  useLayoutEffect(() => {
    stateRef.current = state;
    dirtyRef.current = state.dirty && !readOnly;
  });
  const getWorkout = useCallback(() => stateRef.current.workout, []);
  const issue = saveIssue(workout);
  const changed = state.dirty || isNew;
  const canSave = !readOnly && changed && !issue && !saving;
  const [hasActive, setHasActive] = useState(false);

  const tour = useTour(EDITOR_TOUR_KEY, EDITOR_TOUR_STEPS.length);
  const beginTour = tour.start;
  // On a phone the open panel would cover what the tour talks about; a wide screen has room for both.
  const startTour = useCallback(() => {
    if (phone) dispatch({ type: 'select', id: undefined });
    beginTour();
  }, [beginTour, phone]);
  const tourSteps = useMemo(
    () =>
      (phone ? EDITOR_TOUR_STEPS_PHONE : EDITOR_TOUR_STEPS).map((step) => ({
        id: step.id,
        targets: step.targets,
        title: t(step.title),
        body: t(step.body),
      })),
    [t, phone],
  );
  // First visit: open the tutorial once the layout has settled. Built-in (read-only) workouts skip it.
  useEffect(() => {
    if (!tourAuto || readOnly || !shouldAutoStart(EDITOR_TOUR_KEY)) return undefined;
    const timer = window.setTimeout(startTour, 600);
    return () => window.clearTimeout(timer);
  }, [tourAuto, readOnly, startTour]);

  // The app's self-update must never reload over unsaved changes.
  const unsaved = state.dirty && !readOnly;
  useEffect(() => (unsaved ? holdUnsavedWork() : undefined), [unsaved]);

  // Leaving with unsaved changes: in-app navigation via the router blocker, reload/close via beforeunload.
  const blocker = useBlocker(() => dirtyRef.current);
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent): void => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  const saveRef = useRef<() => Promise<boolean>>(() => Promise.resolve(false));
  const save = useCallback(async (): Promise<boolean> => {
    const current = stateRef.current;
    if (readOnly || !(current.dirty || isNew) || saveIssue(current.workout)) return false;
    setSaving(true);
    try {
      const repos = await getRepositories();
      await repos.workouts.put(current.workout);
      dirtyRef.current = false;
      dispatch({ type: 'markSaved' });
      setToast(t('editor.saved'));
      if (isNew) {
        void navigate(`/editor/${encodeURIComponent(current.workout.id)}`, { replace: true });
      }
      return true;
    } catch (err) {
      console.warn('Saving the workout failed', err);
      setToast(t('editor.saveFailed'));
      return false;
    } finally {
      setSaving(false);
    }
  }, [readOnly, isNew, navigate, t]);

  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  // Keyboard: arrows select, Delete removes, Ctrl+D/Z/Y, +/- and ↑/↓ edit. Ignored while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // Ctrl+S works everywhere, also while typing: blur first so a half-edited field is applied.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
        setTimeout(() => void saveRef.current(), 0);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === 'Escape') {
        // Esc puts the panel away; an open menu or the tour uses the key first.
        if (
          e.defaultPrevented ||
          document.querySelector('[role="menu"], [data-testid="tour-bubble"]')
        )
          return;
        dispatch({ type: 'select', id: undefined });
        return;
      }
      const action = shortcutToAction(stateRef.current, e, table);
      if (!action) return;
      if (readOnly && action.type !== 'select') return;
      e.preventDefault();
      dispatch(action);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [readOnly, table]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const onDragEnd = (e: DragEndEvent): void => {
    if (readOnly || !e.over) return;
    const activeId = String(e.active.id);
    const overId = String(e.over.id);
    const ids = workout.blocks.map((b) => b.id);
    if (activeId.startsWith(PALETTE_PREFIX)) {
      const kind = activeId.slice(PALETTE_PREFIX.length) as NewBlockKind;
      let atIndex = ids.length;
      const overIndex = overId === TIMELINE_DROP_ID ? -1 : ids.indexOf(overId);
      if (overIndex >= 0) {
        const moved = e.active.rect.current.translated;
        const centre = e.over.rect.left + e.over.rect.width / 2;
        const after = moved ? moved.left + moved.width / 2 > centre : false;
        atIndex = after ? overIndex + 1 : overIndex;
      }
      dispatch({ type: 'addBlock', kind, atIndex });
      return;
    }
    const from = ids.indexOf(activeId);
    const to = ids.indexOf(overId);
    if (from >= 0 && to >= 0 && from !== to) dispatch({ type: 'moveBlock', from, to });
  };

  const duplicate = async (): Promise<void> => {
    try {
      // Unsaved edits are saved first, so the copy (and the original) never lose them.
      if (!readOnly && stateRef.current.dirty && !(await save())) {
        setToast(t('editor.saveFailed'));
        return;
      }
      const copy = await duplicateAndSave(workout, lang, t('editor.copySuffix'));
      void navigate(`/editor/${encodeURIComponent(copy.id)}`);
    } catch (err) {
      console.warn('Duplicating failed', err);
      setToast(t('editor.saveFailed'));
    }
  };

  const askDelete = async (): Promise<void> => {
    try {
      const repos = await getRepositories();
      const active = await repos.activeSession.get();
      setHasActive(active?.workoutId === workout.id);
    } catch {
      setHasActive(false);
    }
    setConfirmDelete(true);
  };

  const remove = async (): Promise<void> => {
    try {
      const repos = await getRepositories();
      await repos.workouts.remove(workout.id);
      dirtyRef.current = false;
      void navigate('/freestyle');
    } catch (err) {
      console.warn('Deleting the workout failed', err);
      setConfirmDelete(false);
      setToast(t('editor.saveFailed'));
    }
  };

  const selectedBlock = findBlock(workout, state.selectedId);
  const place = insertPlace(workout, state.selectedId ?? (phone ? lastId : undefined), table);
  const placeText = place.after
    ? t('editor.placeAfter', { block: blockTitle(t, workout, place.after, table) })
    : t(place.beforeCooldown ? 'editor.placeBeforeCooldown' : 'editor.placeEnd');
  const load = useMemo(() => trainingLoad(flattenWorkout(workout, table)), [workout, table]);
  const loadText = load
    ? t(load.complete ? 'free.load' : 'free.loadWithTest', { n: load.value })
    : '';
  const errorKey = state.errors[0];
  /** The music lane asked for a block's song: in its panel, or in a dialog over the table. */
  const openSong = (blockId: string, field: Exclude<TrackFocus, false>): void => {
    dispatch({ type: 'select', id: blockId });
    if (view === 'table') {
      setSongOf(blockId);
      return;
    }
    setMore(true);
    setFocusTrack(field);
  };
  const onTrackFocused = useCallback(() => setFocusTrack(false), []);

  const menuItems: MoreMenuItem[] = [
    {
      key: 'redo',
      label: t('editor.redo'),
      narrowOnly: true,
      disabled: readOnly || state.future.length === 0,
      onSelect: () => dispatch({ type: 'redo' }),
    },
    {
      key: 'help',
      label: t('editor.help'),
      narrowOnly: true,
      onSelect: startTour,
    },
    { key: 'settings', label: t('nav.settings'), to: '/settings', icon: <Icon name="settings" /> },
    ...(!isNew && !readOnly
      ? [
          { key: 'duplicate', label: t('editor.duplicate'), onSelect: () => void duplicate() },
          { key: 'delete', label: t('editor.delete'), onSelect: () => void askDelete() },
        ]
      : []),
  ];
  const detailsSummary = t('editor.detailsSummary', {
    category: t(
      workout.category === 'progres' ? 'editor.categoryProgres' : 'editor.categoryFreestyle',
    ),
    n: workout.tags.length,
  });
  const hasMusic = (workout.songs?.length ?? 0) > 0 || workout.cooldownTrack !== undefined;
  const showLane = !compact || workout.musicCues.length > 0;

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      {/* The whole editor is the main content, so its toolbar is not a second page banner. */}
      <main className={styles.screen} data-testid="editor-screen" data-readonly={readOnly}>
        <h1 className={styles.srOnly}>
          {t('nav.editor')}: {shown.name}
        </h1>
        <header className={styles.bar}>
          <Link to="/freestyle" className={styles.back}>
            <span className={styles.backIcon}>
              <Icon name="back" size={24} />
            </span>
            <span className={styles.lbl}>{t('editor.back')}</span>
          </Link>
          <input
            className={`${styles.name} ${nameDraft.trim() === '' ? styles.bad : ''}`}
            aria-label={t('editor.nameLabel')}
            value={nameDraft}
            maxLength={80}
            readOnly={readOnly}
            onChange={(e) => {
              setNameDraft(e.target.value);
              if (e.target.value.trim() !== '') {
                dispatch({ type: 'updateMeta', patch: { name: e.target.value } });
              }
            }}
            onBlur={() => setNameDraft(shown.name)}
          />
          <div className={styles.sums}>
            <div
              className={styles.total}
              role="group"
              aria-label={t('editor.total')}
              data-testid="editor-total"
            >
              {formatClock(totalDurationSec(workout))}
            </div>
            {load && (
              <div
                className={styles.load}
                data-testid="editor-training-load"
                title={t(load.complete ? 'free.loadHint' : 'free.loadHintTest')}
              >
                {loadText}
              </div>
            )}
            <div className={`${styles.load} ${styles.hard}`} data-testid="editor-load">
              {t('editor.hardMinutes', { n: hardMinutes(workout, table) })}
            </div>
          </div>
          <div className={styles.sp} />
          <button
            type="button"
            className={styles.icoBtn}
            aria-label={t('editor.undo')}
            title={`${t('editor.undo')} (Ctrl+Z)`}
            disabled={readOnly || state.past.length === 0}
            onClick={() => dispatch({ type: 'undo' })}
          >
            <Icon name="undo" />
          </button>
          <button
            type="button"
            className={`${styles.icoBtn} ${styles.wideOnly}`}
            aria-label={t('editor.redo')}
            title={`${t('editor.redo')} (Ctrl+Y)`}
            disabled={readOnly || state.future.length === 0}
            onClick={() => dispatch({ type: 'redo' })}
          >
            <Icon name="redo" />
          </button>
          <button
            type="button"
            className={`${styles.icoBtn} ${styles.wideOnly}`}
            aria-label={t('editor.help')}
            title={t('editor.help')}
            data-testid="editor-help"
            onClick={startTour}
          >
            <span aria-hidden="true">?</span>
          </button>
          <MoreMenu items={menuItems} />
          {readOnly ? (
            <Button
              variant="primary"
              aria-label={t('editor.duplicateToEdit')}
              onClick={() => void duplicate()}
            >
              {t(phone ? 'editor.duplicate' : 'editor.duplicateToEdit')}
            </Button>
          ) : (
            <span className={styles.saveWrap} data-tour="save">
              <Button variant="primary" disabled={!canSave} onClick={() => void save()}>
                {t('editor.save')}
              </Button>
            </span>
          )}
        </header>

        {readOnly && (
          <p className={styles.banner} role="status">
            {t('editor.readOnly')}
          </p>
        )}
        {!readOnly && changed && issue && (
          <p className={styles.banner} role="status" data-testid="save-blocked">
            {'empty' in issue
              ? t('editor.saveBlockedEmpty')
              : t('editor.saveBlockedInvalid', { issue: issue.issue })}
          </p>
        )}
        {errorKey && (
          <p className={styles.alert} role="alert" data-testid="editor-error">
            {t(errorKey as MessageKey)}
          </p>
        )}

        <div className={styles.profile} data-testid="editor-center">
          {showLane && (
            <MusicLane
              workout={workout}
              selectedId={state.selectedId}
              table={table}
              readOnly={readOnly}
              onPick={(blockId) => openSong(blockId, 'track')}
              onAddNext={(blockId) => openSong(blockId, 'next')}
              dispatch={dispatch}
            />
          )}
          <div className={styles.timeline} data-tour="timeline">
            <Timeline
              workout={workout}
              selectedId={state.selectedId}
              readOnly={readOnly}
              table={table}
              dispatch={dispatch}
              draggable={!phone && !touch}
            />
          </div>
        </div>

        {!phone && (
          <div className={styles.tools}>
            <div className={styles.views} data-tour="views">
              <Segmented<EditorView>
                label={t('editor.view')}
                value={view}
                options={[
                  { value: 'blocks', label: t('editor.blocks') },
                  { value: 'table', label: t('editor.viewTable') },
                ]}
                onChange={(v) => {
                  setStoredView(v);
                  writeEditorView(v);
                }}
              />
            </div>
            {!readOnly && !touch && <p className={styles.hint}>{t('editor.timelineHint')}</p>}
          </div>
        )}

        <div
          className={styles.body}
          data-view={view}
          data-testid="editor-body"
          data-selected={selectedBlock !== undefined}
        >
          <div className={styles.scroll}>
            <DoseWarnings
              workout={workout}
              table={table}
              onPick={(blockId) => dispatch({ type: 'select', id: blockId })}
            />
            {view === 'table' ? (
              <div className={styles.tableWrap}>
                <BlockTable
                  workout={workout}
                  selectedId={state.selectedId}
                  readOnly={readOnly}
                  table={table}
                  dispatch={dispatch}
                  onSong={setSongOf}
                />
              </div>
            ) : (
              <BlockList
                workout={workout}
                selectedId={state.selectedId}
                readOnly={readOnly}
                table={table}
                dispatch={dispatch}
              />
            )}
            <div className={styles.extras}>
              <Disclosure
                title={t('editor.musicSection')}
                defaultOpen={hasMusic}
                tourId="music"
                testId="music-disclosure"
              >
                <SongSection
                  workout={workout}
                  selectedId={state.selectedId}
                  readOnly={readOnly}
                  lang={lang}
                  dispatch={dispatch}
                />
                {(workout.songs?.length ?? 0) > 0 && (
                  <Button onClick={() => setShowCard(true)}>{t('editor.cardButton')}</Button>
                )}
                <FallbackPlaylist workout={workout} dispatch={dispatch} readOnly={readOnly} />
              </Disclosure>
              <Disclosure title={t('editor.details')} summary={detailsSummary} tourId="details">
                <div className={styles.detailsBody}>
                  <div className={styles.category}>
                    <Segmented
                      label={t('editor.category')}
                      value={workout.category}
                      options={[
                        {
                          value: 'progres',
                          label: t('editor.categoryProgres'),
                          disabled: readOnly,
                        },
                        {
                          value: 'freestyle',
                          label: t('editor.categoryFreestyle'),
                          disabled: readOnly,
                        },
                      ]}
                      onChange={(category) => dispatch({ type: 'updateMeta', patch: { category } })}
                    />
                  </div>
                  <MetaBar
                    workout={workout}
                    description={shown.description}
                    readOnly={readOnly}
                    dispatch={dispatch}
                  />
                </div>
              </Disclosure>
            </div>
          </div>
          {view === 'blocks' && (!phone || selectedBlock) && (
            <Inspector
              workout={workout}
              selectedId={state.selectedId}
              readOnly={readOnly}
              table={table}
              dispatch={dispatch}
              more={more}
              onMore={setMore}
              focusTrack={focusTrack}
              onTrackFocused={onTrackFocused}
              drafts={drafts}
              onDraft={setDraft}
              getWorkout={getWorkout}
            />
          )}
        </div>
        {(!phone || !selectedBlock) && (
          <Palette
            readOnly={readOnly}
            place={placeText}
            keys={t(view === 'table' ? 'editor.keysTable' : 'editor.keysBlocks')}
            onAdd={(kind) => dispatch({ type: 'addBlock', kind, atIndex: place.index })}
            onRecipes={() => setShowRecipes(true)}
          />
        )}

        {blocker.state === 'blocked' && (
          <Modal title={t('editor.leaveTitle')} onClose={() => blocker.reset()}>
            <p>{t('editor.leaveBody')}</p>
            <div className={styles.actions}>
              <Button onClick={() => blocker.reset()}>{t('editor.leaveStay')}</Button>
              <Button variant="primary" onClick={() => blocker.proceed()}>
                {t('editor.leaveGo')}
              </Button>
            </div>
          </Modal>
        )}
        {confirmDelete && (
          <Modal title={t('editor.deleteTitle')} onClose={() => setConfirmDelete(false)}>
            <p>{t('editor.deleteBody', { name: workout.name })}</p>
            {hasActive && (
              <p role="alert" data-testid="delete-active-warning">
                {t('editor.deleteActive')}
              </p>
            )}
            <div className={styles.actions}>
              <Button onClick={() => setConfirmDelete(false)}>{t('editor.cancel')}</Button>
              <Button variant="primary" onClick={() => void remove()}>
                {t('editor.delete')}
              </Button>
            </div>
          </Modal>
        )}
        {showRecipes && (
          <RecipeModal
            workout={workout}
            table={table}
            onClose={() => setShowRecipes(false)}
            onAdd={(blocks, where) => {
              const atIndex =
                where === 'start' ? 0 : where === 'end' ? workout.blocks.length : place.index;
              dispatch({ type: 'insertBlocks', blocks, atIndex });
              setShowRecipes(false);
            }}
            onWhole={(blocks, name) => {
              // A workout that still has its first name takes the name of the recipe.
              const unnamed = workout.name === t('editor.newName');
              dispatch({ type: 'replaceBlocks', blocks, ...(unnamed ? { name } : {}) });
              setShowRecipes(false);
            }}
          />
        )}
        {songOf !== undefined && (
          <SongModal
            draft={drafts[songOf]}
            onDraft={(d) => setDraft(songOf, d)}
            getWorkout={getWorkout}
            workout={workout}
            blockId={songOf}
            readOnly={readOnly}
            table={table}
            dispatch={dispatch}
            onClose={() => setSongOf(undefined)}
          />
        )}
        {showCard && (
          <Modal title={t('card.title')} onClose={() => setShowCard(false)}>
            <ClassCard workout={workout} lang={lang} table={table} name={shown.name} />
            <div className={styles.actions}>
              <Button onClick={() => window.print()}>{t('card.print')}</Button>
              <Button variant="primary" onClick={() => setShowCard(false)}>
                {t('editor.cardClose')}
              </Button>
            </div>
          </Modal>
        )}
        {toast && <Toast message={toast} onClose={() => setToast(undefined)} />}
        <CoachMarks steps={tourSteps} tour={tour} />
      </main>
    </DndContext>
  );
}
