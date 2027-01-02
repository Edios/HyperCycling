import { useId, useRef, useState, type Dispatch, type KeyboardEvent } from 'react';
import { effortRow, effortToFtpPct, type EffortLevel, type EffortTable } from '../../domain/effort';
import { suggestedHands } from '../../domain/segments';
import {
  HANDS,
  type Block,
  type Hands,
  type Intensity,
  type Position,
  type RepeatBlock,
  type Workout,
} from '../../domain/workout';
import { useT } from '../i18n';
import { translateContentText } from '../training/content-text';
import { formatClock } from '../training/format';
import { Icon } from '../ui/Icon';
import { blockTitle } from './block-text';
import type { EditorAction } from './editor-state';
import { withExact } from './Inspector';
import {
  blockTotalSec,
  canMove,
  intensityEffort,
  parseDuration,
  removeAction,
  toRpmStep,
  type Leaf,
} from './model';
import styles from './BlockTable.module.css';

export interface BlockTableProps {
  workout: Workout;
  selectedId: string | undefined;
  readOnly: boolean;
  table: EffortTable;
  dispatch: Dispatch<EditorAction>;
  /** Opens the song of a block. */
  onSong: (blockId: string) => void;
}

/** A ramp's second value shares the column of the first: ↑ and ↓ fall back to it. */
const baseColumn = (col: string): string => col.replace(/2$/, '');

/** The cell of the same column in the next row that has one. */
function neighbourCell(from: HTMLElement, dir: 1 | -1): HTMLElement | undefined {
  const col = from.dataset.col;
  const rows = [...(from.closest('tbody')?.querySelectorAll<HTMLElement>('tr') ?? [])];
  const at = rows.findIndex((r) => r.contains(from));
  for (let i = at + dir; col && i >= 0 && i < rows.length; i += dir) {
    const cell =
      rows[i]?.querySelector<HTMLElement>(`[data-col="${col}"]`) ??
      rows[i]?.querySelector<HTMLElement>(`[data-col="${baseColumn(col)}"]`);
    if (cell) return cell;
  }
  return undefined;
}

/** ← and → leave a field only from its edge (or when all of it is selected). */
function atEdge(el: HTMLElement, dir: 1 | -1): boolean {
  if (!(el instanceof HTMLInputElement)) return true;
  const { selectionStart: a, selectionEnd: z, value } = el;
  if (a === 0 && z === value.length) return true;
  return a === z && a === (dir > 0 ? value.length : 0);
}

function sideCell(from: HTMLElement, dir: 1 | -1): HTMLElement | undefined {
  const cells = [...(from.closest('tr')?.querySelectorAll<HTMLElement>('[data-col]') ?? [])];
  return cells[cells.indexOf(from) + dir];
}

interface CellProps {
  col: string;
  label: string;
  value: string;
  /** Calculated from the other unit, not typed: shown quietly with "≈". */
  derived?: boolean;
  big?: boolean;
  readOnly: boolean;
  /** An error text, or undefined when the text can be stored. */
  validate?: (text: string) => string | undefined;
  onCommit: (text: string) => void;
  /** Ctrl+Z / Ctrl+Y / Ctrl+D with nothing half-typed act on the workout. */
  onKey: (e: KeyboardEvent) => void;
}

/** A field that stores its text on Enter, on an arrow up or down, or when it is left. */
function Cell({ col, label, value, derived, big, readOnly, validate, onCommit, onKey }: CellProps) {
  const errorId = useId();
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  /** Typed since the last store: the same text over a calculated value is a choice too. */
  const [edited, setEdited] = useState(false);
  if (seen !== value) {
    setSeen(value);
    setDraft(value);
    setEdited(false);
  }
  const error = draft === value ? undefined : validate?.(draft);
  return (
    <span className={styles.cellWrap}>
      <span className={styles.cellRow}>
        {derived && (
          <span className={styles.approx} aria-hidden="true">
            ≈
          </span>
        )}
        <input
          className={`${styles.cell} ${big ? styles.big : ''} ${derived ? styles.derived : ''}`}
          data-col={col}
          aria-label={label}
          value={draft}
          readOnly={readOnly}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            setEdited(true);
          }}
          onFocus={(e) => e.target.select()}
          onBlur={() => {
            if (!edited || error) return;
            setEdited(false);
            // What is stored is shown: a cadence of 92 goes to 90, also when it was 90 before.
            setDraft(value);
            if (draft !== value || derived) onCommit(draft);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && edited) {
              e.stopPropagation();
              setDraft(value);
              setEdited(false);
            } else if (draft === value) {
              // Undo in the cell also takes back what was typed over a calculated number.
              if (e.ctrlKey || e.metaKey) setEdited(false);
              onKey(e);
            }
          }}
        />
      </span>
      {error && (
        <small role="alert" id={errorId} className={styles.error}>
          {error}
        </small>
      )}
    </span>
  );
}

const POSITIONS: (Position | undefined)[] = [undefined, 'seated', 'standing'];
const HAND_CHOICES: (Hands | undefined)[] = [undefined, ...HANDS];

/**
 * The workout as a sheet: one row per block, every value typed in place. It edits the same blocks
 * as the list, so switching views changes nothing; the value that was typed is the one stored and
 * the other unit is only shown.
 */
export function BlockTable({
  workout,
  selectedId,
  readOnly,
  table,
  dispatch,
  onSong,
}: BlockTableProps) {
  const t = useT();
  const root = useRef<HTMLTableElement>(null);
  const select = (id: string): void => {
    if (id !== selectedId) dispatch({ type: 'select', id });
  };

  /** Arrows and Enter walk the cells; leaving a cell stores it. */
  const onNavigate = (e: KeyboardEvent<HTMLTableElement>): void => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-col]');
    // Enter and the arrows first belong to an open input method (accents, other scripts).
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (!cell || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    let next: HTMLElement | undefined;
    if (e.key === 'ArrowDown') next = neighbourCell(cell, 1);
    else if (e.key === 'ArrowUp') next = neighbourCell(cell, -1);
    else if (e.key === 'Enter' && cell instanceof HTMLInputElement) {
      next = neighbourCell(cell, e.shiftKey ? -1 : 1);
      // The last row has nowhere to go, but Enter still stores what was typed.
      if (!next) {
        cell.blur();
        cell.focus();
      }
    } else if (e.key === 'ArrowRight' && !e.shiftKey && atEdge(cell, 1)) next = sideCell(cell, 1);
    else if (e.key === 'ArrowLeft' && !e.shiftKey && atEdge(cell, -1)) next = sideCell(cell, -1);
    else return;
    e.preventDefault();
    // The screen's own shortcuts use the arrows for selecting and effort: not from a cell.
    e.stopPropagation();
    next?.focus();
  };

  const keysOf = (id: string) => (e: KeyboardEvent) => {
    if (readOnly || !(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    const action: EditorAction | undefined =
      k === 'z'
        ? { type: e.shiftKey ? 'redo' : 'undo' }
        : k === 'y'
          ? { type: 'redo' }
          : k === 'd'
            ? { type: 'duplicateBlock', id }
            : undefined;
    if (!action) return;
    e.preventDefault();
    dispatch(action);
  };

  const buttons = (b: Block, name: string) => (
    <div className={styles.buttons}>
      {(
        [
          [
            'up',
            'editor.moveUp',
            { type: 'moveBy', id: b.id, dir: -1 },
            canMove(workout, b.id, -1),
          ],
          [
            'down',
            'editor.moveDown',
            { type: 'moveBy', id: b.id, dir: 1 },
            canMove(workout, b.id, 1),
          ],
          ['copy', 'editor.copyBlock', { type: 'duplicateBlock', id: b.id }, true],
          ['trash', 'editor.delete', removeAction(workout, b.id), true],
        ] as const
      ).map(([icon, label, action, enabled]) => (
        <button
          key={icon}
          type="button"
          className={styles.ico}
          aria-label={`${t(label)}: ${name}`}
          title={t(label)}
          disabled={readOnly || !enabled}
          onClick={() => dispatch(action)}
        >
          <Icon name={icon} size={17} />
        </button>
      ))}
    </div>
  );

  const leafRow = (b: Leaf, inSeries: boolean) => {
    const { id } = b;
    const keys = keysOf(id);
    const name = blockTitle(t, workout, b, table);
    const patch = (p: Record<string, unknown>): void =>
      dispatch({ type: 'updateBlock', id, patch: p });
    const ends: { key: 'intensity' | 'from' | 'to'; value: Intensity }[] =
      b.kind === 'steady'
        ? [{ key: 'intensity', value: b.intensity }]
        : [
            { key: 'from', value: b.from },
            { key: 'to', value: b.to },
          ];
    const top = Math.max(...ends.map((x) => intensityEffort(x.value, table))) as EffortLevel;
    const song = workout.musicCues.find((c) => c.blockId === id)?.track;
    const position = t(`editor.inspector.${b.position ?? 'anyPosition'}`);
    const hands = b.hands ?? suggestedHands(workout, b, table);
    return (
      <tr
        key={id}
        data-testid="table-row"
        data-row={id}
        data-selected={id === selectedId}
        className={`${id === selectedId ? styles.on : ''} ${inSeries ? styles.child : ''}`}
        onFocus={() => select(id)}
      >
        <td>
          <Cell
            col="time"
            label={`${t('editor.inspector.time')}: ${name}`}
            value={formatClock(b.durationSec)}
            big
            readOnly={readOnly}
            validate={(s) =>
              parseDuration(s) === undefined ? t('editor.inspector.timeError') : undefined
            }
            onCommit={(s) => patch({ durationSec: parseDuration(s) })}
            onKey={keys}
          />
        </td>
        <td>
          <button type="button" className={styles.name} onClick={() => select(id)}>
            {name}
          </button>
        </td>
        <td>
          <div className={styles.pair} style={{ ['--c' as string]: effortRow(top, table).color }}>
            <span className={styles.zone} aria-hidden="true" />
            {ends.map(({ key, value }, i) => (
              <span key={key} className={styles.end}>
                {i > 0 && <span aria-hidden="true">→</span>}
                <Cell
                  col={i > 0 ? 'effort2' : 'effort'}
                  label={`${t(
                    b.kind === 'steady'
                      ? 'editor.inspector.effort'
                      : i > 0
                        ? 'editor.inspector.effortTo'
                        : 'editor.inspector.effortFrom',
                  )}: ${name}`}
                  value={String(intensityEffort(value, table))}
                  derived={value.effort === undefined}
                  big
                  readOnly={readOnly}
                  validate={(s) => {
                    const n = Number(s);
                    return s.trim() !== '' && Number.isInteger(n) && n >= 1 && n <= 10
                      ? undefined
                      : t('editor.inspector.effortError');
                  }}
                  onCommit={(s) =>
                    dispatch({
                      type: 'setIntensity',
                      id,
                      effort: Number(s) as EffortLevel,
                      ...(key === 'intensity' ? {} : { which: key }),
                    })
                  }
                  onKey={keys}
                />
              </span>
            ))}
          </div>
        </td>
        <td>
          <div className={styles.pair}>
            {ends.map(({ key, value }, i) => (
              <span key={key} className={styles.end}>
                {i > 0 && <span aria-hidden="true">→</span>}
                <Cell
                  col={i > 0 ? 'ftp2' : 'ftp'}
                  label={`${t(
                    b.kind === 'steady'
                      ? 'editor.inspector.exactFtp'
                      : i > 0
                        ? 'editor.inspector.exactFtpTo'
                        : 'editor.inspector.exactFtpFrom',
                  )}: ${name}`}
                  value={String(
                    value.ftpPct ?? effortToFtpPct(intensityEffort(value, table), table),
                  )}
                  derived={value.ftpPct === undefined}
                  readOnly={readOnly}
                  validate={(s) => {
                    if (s.trim() === '') return undefined;
                    const n = Number(s.replace(',', '.'));
                    return Number.isFinite(n) && n >= 20 && n <= 200
                      ? undefined
                      : t('editor.inspector.exactFtpError');
                  }}
                  onCommit={(s) =>
                    patch({
                      [key]: withExact(
                        value,
                        table,
                        s.trim() === '' ? undefined : Number(s.replace(',', '.')),
                      ),
                    })
                  }
                  onKey={keys}
                />
              </span>
            ))}
          </div>
        </td>
        <td>
          <Cell
            col="rpm"
            label={`${t('editor.inspector.rpm')}: ${name}`}
            value={b.rpm === undefined ? '' : String(b.rpm)}
            readOnly={readOnly}
            validate={(s) => {
              if (s.trim() === '') return undefined;
              const n = Number(s);
              return Number.isFinite(n) && n >= 30 && n <= 150
                ? undefined
                : t('editor.inspector.rpmError');
            }}
            onCommit={(s) => {
              const text = toRpmStep(s);
              patch({ rpm: text === '' ? undefined : Number(text) });
            }}
            onKey={keys}
          />
        </td>
        <td>
          <button
            type="button"
            data-col="position"
            className={`${styles.pick} ${b.position ? '' : styles.derived}`}
            aria-label={`${t('editor.inspector.position')}: ${position}, ${name}`}
            disabled={readOnly}
            onClick={() =>
              patch({
                position: POSITIONS[(POSITIONS.indexOf(b.position) + 1) % POSITIONS.length],
              })
            }
          >
            {position}
          </button>
        </td>
        <td>
          <button
            type="button"
            data-col="hands"
            className={`${styles.pick} ${b.hands ? '' : styles.derived}`}
            aria-label={`${t('editor.inspector.hands')}: ${b.hands ?? t('editor.inspector.handsAuto', { n: hands })}, ${name}`}
            title={t(`training.hands.place${hands}`)}
            disabled={readOnly}
            onClick={() =>
              patch({
                hands: HAND_CHOICES[(HAND_CHOICES.indexOf(b.hands) + 1) % HAND_CHOICES.length],
              })
            }
          >
            {b.hands ? hands : `≈ ${hands}`}
          </button>
        </td>
        <td>
          <Cell
            col="cue"
            label={`${t('editor.inspector.cue')}: ${name}`}
            // Ready-made cues ("@standUp") show as words; only a changed text is stored.
            value={b.cue === undefined ? '' : translateContentText(b.cue, 'cue')}
            readOnly={readOnly}
            onCommit={(s) => patch({ cue: s.trim() === '' ? undefined : s })}
            onKey={keys}
          />
        </td>
        <td>
          <button
            type="button"
            data-col="song"
            className={`${styles.pick} ${styles.song} ${song ? '' : styles.derived}`}
            aria-label={`${t('editor.inspector.track')}: ${song ? song.title || song.provider : t('editor.addSong')}, ${name}`}
            onClick={() => onSong(id)}
          >
            {song ? (
              <>
                <Icon name="music" size={14} />{' '}
                {song.title || (song.provider === 'spotify' ? 'Spotify' : 'YouTube')}
              </>
            ) : (
              t('editor.addSong')
            )}
          </button>
        </td>
        <td>{buttons(b, name)}</td>
      </tr>
    );
  };

  const seriesRows = (b: RepeatBlock) => {
    const name = blockTitle(t, workout, b, table);
    return [
      <tr
        key={b.id}
        data-testid="table-series"
        data-row={b.id}
        data-selected={b.id === selectedId}
        className={`${styles.series} ${b.id === selectedId ? styles.on : ''}`}
        onFocus={() => select(b.id)}
      >
        <td>
          <Cell
            col="time"
            label={`${t('editor.inspector.times')}: ${name}`}
            value={`${b.times}×`}
            big
            readOnly={readOnly}
            validate={(s) => {
              const n = Number(s.replace(/[×x*]/i, '').trim());
              return Number.isInteger(n) && n >= 2 && n <= 50
                ? undefined
                : t('editor.inspector.timesError');
            }}
            onCommit={(s) => {
              const times = Number(s.replace(/[×x*]/i, '').trim());
              if (times !== b.times) dispatch({ type: 'updateBlock', id: b.id, patch: { times } });
            }}
            onKey={keysOf(b.id)}
          />
        </td>
        <td colSpan={8}>
          <button type="button" className={styles.name} onClick={() => select(b.id)}>
            {t('editor.seriesName')},{' '}
            {t('editor.seriesTotal', { time: formatClock(blockTotalSec(b)) })}
          </button>
          {!readOnly && (
            <button
              type="button"
              className={`${styles.name} ${styles.derived}`}
              onClick={() => dispatch({ type: 'addRepeatChild', repeatId: b.id, kind: 'steady' })}
            >
              + {t('editor.addInside')}
            </button>
          )}
        </td>
        <td>{buttons(b, name)}</td>
      </tr>,
      ...b.blocks.map((c) => leafRow(c, true)),
    ];
  };

  return (
    <table
      ref={root}
      className={styles.table}
      aria-label={t('editor.blocks')}
      data-testid="block-table"
      onKeyDown={onNavigate}
    >
      <thead>
        <tr>
          <th scope="col">{t('editor.inspector.time')}</th>
          <th scope="col">{t('editor.palette.steady')}</th>
          <th scope="col">{t('editor.inspector.effort')}</th>
          <th scope="col">{t('editor.ftpColumn')}</th>
          <th scope="col">{t('editor.inspector.rpm')}</th>
          <th scope="col">{t('editor.inspector.position')}</th>
          <th scope="col">{t('editor.inspector.hands')}</th>
          <th scope="col">{t('editor.inspector.cue')}</th>
          <th scope="col">{t('editor.inspector.track')}</th>
          <th scope="col">
            <span className={styles.srOnly}>{t('editor.rowActions')}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {workout.blocks.flatMap((b) => (b.kind === 'repeat' ? seriesRows(b) : [leafRow(b, false)]))}
      </tbody>
    </table>
  );
}
