import { useMemo, type Dispatch, type SetStateAction } from 'react';
import { preferredKindAt } from '../../domain/soundtrack-plan';
import { effortRow, effortToFtpPct, type EffortLevel, type EffortTable } from '../../domain/effort';
import { suggestedHands } from '../../domain/segments';
import {
  HANDS,
  type Block,
  type Intensity,
  type Position,
  type Workout,
} from '../../domain/workout';
import { useT } from '../i18n';
import { translateContentText } from '../training/content-text';
import { formatClock } from '../training/format';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Segmented } from '../ui/Segmented';
import { blockTitle } from './block-text';
import { CommitField } from './CommitField';
import type { EditorAction } from './editor-state';
import {
  canMove,
  findBlock,
  intensityEffort,
  MAX_BLOCK_SEC,
  MIN_BLOCK_SEC,
  parentRepeat,
  parseDuration,
  removeAction,
  rpmOutsideUsual,
  selectionOrder,
  toRpmStep,
  type Leaf,
} from './model';
import { TrackField, type TrackDraft, type TrackFocus } from './TrackField';
import styles from './Inspector.module.css';

const LEVELS: EffortLevel[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
/** Lengths one tap away: the ones trainers use most. */
const QUICK_SEC = [30, 60, 120, 240, 300, 480, 600] as const;

export interface InspectorProps {
  workout: Workout;
  selectedId: string | undefined;
  readOnly: boolean;
  table: EffortTable;
  dispatch: Dispatch<EditorAction>;
  /** Position, exact %FTP, cue and song are tucked away until asked for; the choice stays. */
  more: boolean;
  onMore: (open: boolean) => void;
  /**
   * Set when the music lane asked for a field: 'track' (a pill or the pin placeholder) or 'next'
   * (the free time after a track). Focus moves there, then onTrackFocused is called.
   */
  focusTrack: TrackFocus;
  onTrackFocused: () => void;
  /** Unpinned track fields by block; kept by the editor, so closing the panel does not lose them. */
  drafts: TrackDrafts;
  onDrafts: Dispatch<SetStateAction<TrackDrafts>>;
  /** The workout as it is now, also after this panel is gone (a song's title may come later). */
  getWorkout: () => Workout;
}
export type TrackDrafts = Record<string, TrackDraft>;

/** An intensity set by its exact %FTP; clearing it falls back to the nearest effort level. */
export function withExact(i: Intensity, table: EffortTable, ftpPct: number | undefined): Intensity {
  return ftpPct === undefined ? { effort: intensityEffort(i, table) } : { ftpPct };
}

/** Panel of the selected block: beside the list on a wide screen, a bottom sheet on a phone. */
export function Inspector({
  workout,
  selectedId,
  readOnly,
  table,
  dispatch,
  more,
  onMore,
  focusTrack,
  onTrackFocused,
  drafts,
  onDrafts,
  getWorkout,
}: InspectorProps) {
  const t = useT();
  const setDraft = (blockId: string, d: TrackDraft | undefined): void =>
    onDrafts((prev) => {
      const { [blockId]: _old, ...rest } = prev;
      void _old;
      return d ? { ...rest, [blockId]: d } : rest;
    });
  const block = findBlock(workout, selectedId);
  if (!block) {
    return (
      <aside className={`${styles.panel} ${styles.idle}`} data-testid="inspector">
        <p className={styles.empty}>{t('editor.inspector.empty')}</p>
      </aside>
    );
  }
  const order = selectionOrder(workout);
  const at = order.indexOf(block.id);
  const go = (to: number): void => dispatch({ type: 'select', id: order[to] });
  const title = blockTitle(t, workout, block, table);

  return (
    <aside className={styles.panel} data-testid="inspector" aria-label={t('editor.blockPanel')}>
      <div className={styles.head}>
        <button
          type="button"
          className={styles.ico}
          aria-label={t('editor.prevBlock')}
          disabled={at <= 0}
          onClick={() => go(at - 1)}
        >
          <Icon name="back" size={20} />
        </button>
        <h2 className={styles.title}>{title}</h2>
        <button
          type="button"
          className={`${styles.ico} ${styles.flip}`}
          aria-label={t('editor.nextBlock')}
          disabled={at >= order.length - 1}
          onClick={() => go(at + 1)}
        >
          <Icon name="back" size={20} />
        </button>
        <button
          type="button"
          className={styles.ico}
          aria-label={t('editor.closePanel')}
          data-testid="close-panel"
          onClick={() => dispatch({ type: 'select', id: undefined })}
        >
          <Icon name="close" size={20} />
        </button>
      </div>
      <fieldset disabled={readOnly} className={styles.set}>
        {block.kind === 'repeat' ? (
          <RepeatFields repeat={block} workout={workout} table={table} dispatch={dispatch} />
        ) : (
          <LeafFields leaf={block} table={table} dispatch={dispatch} readOnly={readOnly} />
        )}
        {!readOnly && <BlockActions workout={workout} block={block} dispatch={dispatch} />}
      </fieldset>
      {block.kind !== 'repeat' && (
        <>
          <button
            type="button"
            className={styles.more}
            aria-expanded={more}
            data-testid="block-more"
            onClick={() => onMore(!more)}
          >
            {t(more ? 'editor.less' : 'editor.moreFields')}
            <span className={more ? styles.chevUp : ''}>
              <Icon name="chevron" size={18} />
            </span>
          </button>
          {more && (
            <fieldset disabled={readOnly} className={styles.set}>
              <LeafMore
                leaf={block}
                workout={workout}
                table={table}
                dispatch={dispatch}
                focusTrack={focusTrack}
                onTrackFocused={onTrackFocused}
                draft={drafts[block.id]}
                onDraft={(d) => setDraft(block.id, d)}
                getWorkout={getWorkout}
              />
            </fieldset>
          )}
        </>
      )}
    </aside>
  );
}

/** Copy, move and delete: the same four for a block, a series and a block inside a series. */
function BlockActions({
  workout,
  block,
  dispatch,
}: {
  workout: Workout;
  block: Block;
  dispatch: Dispatch<EditorAction>;
}) {
  const t = useT();
  const { id } = block;
  return (
    <div className={styles.acts}>
      <button
        type="button"
        className={styles.act}
        data-testid="block-copy"
        onClick={() => dispatch({ type: 'duplicateBlock', id })}
      >
        <Icon name="copy" size={18} /> {t('editor.copyBlock')}
      </button>
      <button
        type="button"
        className={styles.act}
        data-testid="block-up"
        disabled={!canMove(workout, id, -1)}
        onClick={() => dispatch({ type: 'moveBy', id, dir: -1 })}
      >
        <Icon name="up" size={18} /> {t('editor.moveUp')}
      </button>
      <button
        type="button"
        className={styles.act}
        data-testid="block-down"
        disabled={!canMove(workout, id, 1)}
        onClick={() => dispatch({ type: 'moveBy', id, dir: 1 })}
      >
        <Icon name="down" size={18} /> {t('editor.moveDown')}
      </button>
      <button
        type="button"
        className={styles.act}
        aria-label={t('editor.deleteBlock')}
        onClick={() => dispatch(removeAction(workout, id))}
      >
        <Icon name="trash" size={18} /> {t('editor.delete')}
      </button>
    </div>
  );
}

function EffortPicker({
  label,
  intensity,
  table,
  onPick,
}: {
  label: string;
  intensity: Intensity;
  table: EffortTable;
  onPick: (level: EffortLevel) => void;
}) {
  const t = useT();
  const level = intensityEffort(intensity, table);
  const row = effortRow(level, table);
  return (
    <div className={styles.group}>
      <div className={styles.labelRow}>
        <span className={styles.groupLabel}>{label}</span>
        <small className={styles.caption} data-testid="effort-caption">
          {t(`editor.inspector.${intensity.ftpPct === undefined ? 'approxFtp' : 'typedFtp'}`, {
            label: t(`effort.${row.labelKey}`),
            pct: intensity.ftpPct ?? effortToFtpPct(level, table),
          })}
        </small>
      </div>
      <div role="group" aria-label={label} className={styles.levels}>
        {LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={l === level}
            data-level={l}
            className={`${styles.level} ${l === level ? styles.levelOn : ''}`}
            style={{ ['--c' as string]: effortRow(l, table).color }}
            onClick={() => onPick(l)}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}

function RepeatFields({
  repeat,
  workout,
  table,
  dispatch,
}: {
  repeat: Extract<Block, { kind: 'repeat' }>;
  workout: Workout;
  table: EffortTable;
  dispatch: Dispatch<EditorAction>;
}) {
  const t = useT();
  const hint = workout.musicHints?.[repeat.id];
  const setTimes = (times: number): void =>
    dispatch({ type: 'updateBlock', id: repeat.id, patch: { times } });
  const label = t('editor.inspector.times');
  return (
    <>
      <CommitField
        label={label}
        value={String(repeat.times)}
        inputMode="numeric"
        testId="repeat-times"
        validate={(s) => {
          const v = Number(s);
          return Number.isInteger(v) && v >= 2 && v <= 50
            ? undefined
            : t('editor.inspector.timesError');
        }}
        onCommit={(s) => setTimes(Number(s))}
        stepper={{
          less: t('editor.stepLess', { what: label }),
          more: t('editor.stepMore', { what: label }),
          atMin: repeat.times <= 2,
          atMax: repeat.times >= 50,
          onStep: (dir) => setTimes(repeat.times + dir),
        }}
      />
      <div className={styles.group}>
        <span className={styles.groupLabel}>{t('editor.inspector.children')}</span>
        <div className={styles.children}>
          {repeat.blocks.map((c, i) => (
            <div key={c.id} className={styles.child}>
              <button
                type="button"
                className={styles.childBtn}
                onClick={() => dispatch({ type: 'select', id: c.id })}
              >
                {i + 1}. {blockTitle(t, workout, c, table)} · {formatClock(c.durationSec)}
              </button>
              <button
                type="button"
                className={styles.childRm}
                aria-label={`${t('editor.inspector.removeChild')} ${i + 1}`}
                disabled={repeat.blocks.length <= 1}
                onClick={() =>
                  dispatch({ type: 'removeChild', repeatId: repeat.id, childId: c.id })
                }
              >
                <Icon name="close" size={16} />
              </button>
            </div>
          ))}
        </div>
        <div className={styles.row}>
          <Button
            onClick={() =>
              dispatch({ type: 'addRepeatChild', repeatId: repeat.id, kind: 'steady' })
            }
          >
            {t('editor.inspector.addChild')}
          </Button>
          <Button
            onClick={() => dispatch({ type: 'addRepeatChild', repeatId: repeat.id, kind: 'ramp' })}
          >
            {t('editor.inspector.addChildRamp')}
          </Button>
        </div>
      </div>
      {hint && <MusicHint text={hint} />}
    </>
  );
}

function MusicHint({ text }: { text: string }) {
  const t = useT();
  return (
    <div className={styles.group} data-testid="music-hint">
      <span className={styles.groupLabel}>{t('editor.inspector.musicHint')}</span>
      <p className={styles.hint}>{text}</p>
    </div>
  );
}

/** What is changed most: time, cadence and effort. */
function LeafFields({
  leaf,
  table,
  dispatch,
  readOnly,
}: {
  leaf: Leaf;
  table: EffortTable;
  dispatch: Dispatch<EditorAction>;
  readOnly: boolean;
}) {
  const t = useT();
  const { id, durationSec } = leaf;
  const patch = (p: { durationSec?: number; rpm?: number | undefined }): void =>
    dispatch({
      type: 'updateBlock',
      id,
      patch: p as Extract<EditorAction, { type: 'updateBlock' }>['patch'],
    });
  const time = t('editor.inspector.time');
  const cadence = t('editor.inspector.rpm');
  return (
    <>
      <div className={styles.two}>
        <CommitField
          label={time}
          value={formatClock(durationSec)}
          testId="block-time"
          validate={(s) =>
            parseDuration(s) === undefined ? t('editor.inspector.timeError') : undefined
          }
          onCommit={(s) => {
            const sec = parseDuration(s);
            if (sec !== undefined) patch({ durationSec: sec });
          }}
          stepper={{
            less: t('editor.stepLess', { what: time }),
            more: t('editor.stepMore', { what: time }),
            atMin: durationSec <= MIN_BLOCK_SEC,
            atMax: durationSec >= MAX_BLOCK_SEC,
            onStep: (dir) => {
              const step = durationSec + Math.min(0, dir) < 120 ? 5 : 30;
              patch({
                durationSec: Math.min(
                  MAX_BLOCK_SEC,
                  Math.max(MIN_BLOCK_SEC, durationSec + dir * step),
                ),
              });
            },
          }}
        />
        <CommitField
          label={cadence}
          value={leaf.rpm === undefined ? '' : String(leaf.rpm)}
          inputMode="numeric"
          placeholder="–"
          testId="block-rpm"
          validate={(s) => {
            if (s.trim() === '') return undefined;
            const v = Number(s);
            return Number.isFinite(v) && v >= 30 && v <= 150
              ? undefined
              : t('editor.inspector.rpmError');
          }}
          warn={(s) =>
            s.trim() !== '' && rpmOutsideUsual(Number(s))
              ? t('editor.inspector.rpmWarning')
              : undefined
          }
          onCommit={(s) => patch({ rpm: s.trim() === '' ? undefined : Number(s) })}
          normalize={toRpmStep}
          stepper={{
            less: t('editor.stepLess', { what: cadence }),
            more: t('editor.stepMore', { what: cadence }),
            atMin: (leaf.rpm ?? 90) <= 30,
            atMax: (leaf.rpm ?? 90) >= 150,
            // An empty cadence starts at the usual 90.
            onStep: (dir) =>
              patch({
                rpm:
                  leaf.rpm === undefined
                    ? 90
                    : Math.min(150, Math.max(30, Math.round(leaf.rpm / 5) * 5 + dir * 5)),
              }),
          }}
        />
      </div>
      {!readOnly && (
        <div className={styles.chips} role="group" aria-label={t('editor.quickTimes')}>
          {QUICK_SEC.map((sec) => (
            <button
              key={sec}
              type="button"
              aria-pressed={sec === durationSec}
              onClick={() => sec !== durationSec && patch({ durationSec: sec })}
            >
              {sec < 60
                ? t('editor.seconds', { n: sec })
                : t('editor.minutes', { n: Math.round(sec / 60) })}
            </button>
          ))}
        </div>
      )}
      {leaf.kind === 'steady' ? (
        <EffortPicker
          label={t('editor.inspector.effort')}
          intensity={leaf.intensity}
          table={table}
          onPick={(effort) => dispatch({ type: 'setIntensity', id, effort })}
        />
      ) : (
        <>
          <EffortPicker
            label={t('editor.inspector.effortFrom')}
            intensity={leaf.from}
            table={table}
            onPick={(effort) => dispatch({ type: 'setIntensity', id, effort, which: 'from' })}
          />
          <EffortPicker
            label={t('editor.inspector.effortTo')}
            intensity={leaf.to}
            table={table}
            onPick={(effort) => dispatch({ type: 'setIntensity', id, effort, which: 'to' })}
          />
        </>
      )}
    </>
  );
}

function ExactFtp({
  label,
  intensity,
  onExact,
}: {
  label: string;
  intensity: Intensity;
  onExact: (pct: number | undefined) => void;
}) {
  const t = useT();
  return (
    <CommitField
      label={label}
      value={intensity.ftpPct === undefined ? '' : String(intensity.ftpPct)}
      inputMode="numeric"
      suffix="%"
      testId="exact-ftp"
      validate={(s) => {
        if (s.trim() === '') return undefined;
        const n = Number(s);
        return Number.isFinite(n) && n >= 20 && n <= 200
          ? undefined
          : t('editor.inspector.exactFtpError');
      }}
      onCommit={(s) => onExact(s.trim() === '' ? undefined : Number(s))}
    />
  );
}

/** The rest: position, exact %FTP, ramp steps, the cue on the screen and the song. */
function LeafMore({
  leaf,
  workout,
  table,
  dispatch,
  focusTrack,
  onTrackFocused,
  draft,
  onDraft,
  getWorkout,
}: {
  leaf: Leaf;
  workout: Workout;
  table: EffortTable;
  dispatch: Dispatch<EditorAction>;
  focusTrack: TrackFocus;
  onTrackFocused: () => void;
  draft: TrackDraft | undefined;
  onDraft: (d: TrackDraft | undefined) => void;
  getWorkout: () => Workout;
}) {
  const t = useT();
  const id = leaf.id;
  // Songs are judged by the planner's rule for this part (2x in the warm-up and cool-down).
  const prefer = useMemo(() => preferredKindAt(workout, id), [workout, id]);
  const patch = (p: Record<string, unknown>): void =>
    dispatch({ type: 'updateBlock', id, patch: p });
  const suggested = suggestedHands(workout, leaf, table);
  const cue = workout.musicCues.find((c) => c.blockId === id && c.rep === 1);
  const hint = workout.musicHints?.[id];

  return (
    <>
      <div className={styles.group}>
        <span className={styles.groupLabel}>{t('editor.inspector.position')}</span>
        <Segmented<Position | ''>
          label={t('editor.inspector.position')}
          value={leaf.position ?? ''}
          options={[
            { value: '', label: t('editor.inspector.anyPosition') },
            { value: 'seated', label: t('editor.inspector.seated') },
            { value: 'standing', label: t('editor.inspector.standing') },
          ]}
          onChange={(v) => patch({ position: v === '' ? undefined : v })}
        />
      </div>

      <div className={styles.group} data-testid="block-hands">
        <span className={styles.groupLabel}>{t('editor.inspector.hands')}</span>
        <Segmented
          label={t('editor.inspector.hands')}
          value={leaf.hands === undefined ? '' : String(leaf.hands)}
          options={[
            { value: '', label: t('editor.inspector.handsAuto', { n: suggested }) },
            ...HANDS.map((n) => ({ value: String(n), label: String(n) })),
          ]}
          onChange={(v) => patch({ hands: v === '' ? undefined : Number(v) })}
        />
        <small className={styles.handsNote}>
          {t(`training.hands.place${leaf.hands ?? suggested}`)}
        </small>
      </div>

      {leaf.kind === 'steady' ? (
        <ExactFtp
          label={t('editor.inspector.exactFtp')}
          intensity={leaf.intensity}
          onExact={(pct) => patch({ intensity: withExact(leaf.intensity, table, pct) })}
        />
      ) : (
        <div className={styles.two}>
          <ExactFtp
            label={t('editor.inspector.exactFtpFrom')}
            intensity={leaf.from}
            onExact={(pct) => patch({ from: withExact(leaf.from, table, pct) })}
          />
          <ExactFtp
            label={t('editor.inspector.exactFtpTo')}
            intensity={leaf.to}
            onExact={(pct) => patch({ to: withExact(leaf.to, table, pct) })}
          />
        </div>
      )}

      {leaf.kind === 'ramp' && (
        <CommitField
          label={t('editor.inspector.steps')}
          value={leaf.steps === undefined || leaf.steps === 0 ? '' : String(leaf.steps)}
          inputMode="numeric"
          testId="block-steps"
          validate={(s) => {
            if (s.trim() === '') return undefined;
            const v = Number(s);
            return Number.isInteger(v) && v >= 0 && v <= 8
              ? undefined
              : t('editor.inspector.stepsError');
          }}
          onCommit={(s) =>
            patch({ steps: s.trim() === '' || Number(s) === 0 ? undefined : Number(s) })
          }
        />
      )}

      <CommitField
        label={t('editor.inspector.cue')}
        // Ready-made cues ("@standUp") show as words; only a changed text is stored.
        value={leaf.cue === undefined ? '' : translateContentText(leaf.cue, 'cue')}
        testId="block-cue"
        onCommit={(s) => patch({ cue: s.trim() === '' ? undefined : s })}
      />

      <TrackField
        key={`${id}:${cue ? `${cue.track.provider}:${cue.track.id}:${cue.track.startAtSec}:${cue.track.endAtSec ?? ''}` : ''}`}
        blockId={id}
        cue={cue?.track}
        queue={cue?.queue ?? []}
        rpm={leaf.rpm}
        prefer={prefer}
        getCue={() => getWorkout().musicCues.find((c) => c.blockId === id && c.rep === 1)?.track}
        dispatch={dispatch}
        focusRequested={focusTrack}
        onFocused={onTrackFocused}
        draft={draft}
        onDraft={onDraft}
        // Inside a series one song plays over many blocks: there is no single length to fit.
        blockSec={parentRepeat(workout, id) ? undefined : leaf.durationSec}
      />

      {hint && <MusicHint text={hint} />}
    </>
  );
}
