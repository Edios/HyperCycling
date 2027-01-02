import { describe, expect, it } from 'vitest';
import { blockRole } from '../../domain/block-role';
import { DEFAULT_EFFORT_TABLE } from '../../domain/effort';
import { workoutSchema, type Block, type Workout } from '../../domain/workout';
import { createEditorState, editorReducer, type EditorAction } from './editor-state';
import {
  insertPlace,
  parseDuration,
  removeAction,
  hardMinutes,
  isSaveable,
  newWorkoutDraft,
  rpmOutsideUsual,
  selectionOrder,
  shortcutToAction,
} from './model';

const T = DEFAULT_EFFORT_TABLE;

function stateWith(actions: EditorAction[]) {
  let s = createEditorState(newWorkoutDraft('x'));
  for (const a of actions) s = editorReducer(s, a);
  return s;
}

describe('newWorkoutDraft', () => {
  it('is a valid warm-up + steady + cool-down user workout', () => {
    const w = newWorkoutDraft('Draft');
    expect(workoutSchema.safeParse(w).success).toBe(true);
    expect(w.blocks.map((b) => b.kind)).toEqual(['ramp', 'steady', 'ramp']);
    expect(w.source.kind).toBe('user');
    expect(isSaveable(w)).toBe(true);
  });
  it('an empty or unnamed workout is not saveable', () => {
    expect(isSaveable({ ...newWorkoutDraft('a'), blocks: [] })).toBe(false);
    expect(isSaveable({ ...newWorkoutDraft('a'), name: '' })).toBe(false);
  });
});

describe('selectionOrder', () => {
  it('lists a repeat before its children', () => {
    const s = stateWith([{ type: 'addBlock', kind: 'interval' }]);
    const rep = s.workout.blocks[3];
    if (rep?.kind !== 'repeat') throw new Error('expected repeat');
    expect(selectionOrder(s.workout).slice(3)).toEqual([rep.id, ...rep.blocks.map((c) => c.id)]);
  });
});

describe('shortcutToAction', () => {
  const sel = (i: number) => {
    const s = createEditorState(newWorkoutDraft('x'));
    return editorReducer(s, { type: 'select', id: s.workout.blocks[i]?.id });
  };

  it('arrows move the selection', () => {
    const s = sel(1);
    const id = (i: number) => s.workout.blocks[i]?.id;
    expect(shortcutToAction(s, { key: 'ArrowRight' }, T)).toEqual({ type: 'select', id: id(2) });
    expect(shortcutToAction(s, { key: 'ArrowLeft' }, T)).toEqual({ type: 'select', id: id(0) });
  });
  it('+/- resize by 15 s, Shift by 5 s', () => {
    const s = sel(1);
    const id = s.selectedId as string;
    expect(shortcutToAction(s, { key: '+' }, T)).toMatchObject({ id, durationSec: 615 });
    expect(shortcutToAction(s, { key: '-', shiftKey: true }, T)).toMatchObject({
      durationSec: 595,
    });
  });
  it('up/down change effort and clamp', () => {
    const s = sel(1);
    expect(shortcutToAction(s, { key: 'ArrowUp' }, T)).toMatchObject({
      type: 'setIntensity',
      effort: 6,
    });
    expect(shortcutToAction(s, { key: 'ArrowDown' }, T)).toMatchObject({ effort: 4 });
  });
  it('ramps change the end, Shift changes the start', () => {
    const s = sel(0);
    expect(shortcutToAction(s, { key: 'ArrowUp' }, T)).toMatchObject({ which: 'to', effort: 5 });
    expect(shortcutToAction(s, { key: 'ArrowUp', shiftKey: true }, T)).toMatchObject({
      which: 'from',
    });
  });
  it('Delete, Ctrl+D, Ctrl+Z, Ctrl+Y', () => {
    const s = sel(1);
    const id = s.selectedId as string;
    expect(shortcutToAction(s, { key: 'Delete' }, T)).toEqual({ type: 'removeBlock', id });
    expect(shortcutToAction(s, { key: 'd', ctrlKey: true }, T)).toEqual({
      type: 'duplicateBlock',
      id,
    });
    expect(shortcutToAction(s, { key: 'z', ctrlKey: true }, T)).toEqual({ type: 'undo' });
    expect(shortcutToAction(s, { key: 'y', ctrlKey: true }, T)).toEqual({ type: 'redo' });
  });
  it('without a selection block keys do nothing', () => {
    const s = createEditorState(newWorkoutDraft('x'));
    expect(shortcutToAction(s, { key: 'Delete' }, T)).toBeUndefined();
    expect(shortcutToAction(s, { key: 'ArrowUp' }, T)).toBeUndefined();
  });
  it('a child of a repeat is removed with removeChild', () => {
    let s = stateWith([{ type: 'addBlock', kind: 'interval' }]);
    const rep = s.workout.blocks[3];
    if (rep?.kind !== 'repeat') throw new Error('expected repeat');
    const child = rep.blocks[0]?.id;
    s = editorReducer(s, { type: 'select', id: child });
    expect(shortcutToAction(s, { key: 'Delete' }, T)).toEqual({
      type: 'removeChild',
      repeatId: rep.id,
      childId: child,
    });
  });
});

describe('Alt+arrows reorder', () => {
  it('moves the selected top-level block, not beyond the ends', () => {
    let s = createEditorState(newWorkoutDraft('x'));
    s = editorReducer(s, { type: 'select', id: s.workout.blocks[1]?.id });
    expect(shortcutToAction(s, { key: 'ArrowRight', altKey: true }, T)).toEqual({
      type: 'moveBlock',
      from: 1,
      to: 2,
    });
    expect(shortcutToAction(s, { key: 'ArrowLeft', altKey: true }, T)).toEqual({
      type: 'moveBlock',
      from: 1,
      to: 0,
    });
    s = editorReducer(s, { type: 'select', id: s.workout.blocks[2]?.id });
    expect(shortcutToAction(s, { key: 'ArrowRight', altKey: true }, T)).toBeUndefined();
  });
});

describe('hardMinutes', () => {
  it('counts time at or above 85 % FTP, prorating ramps', () => {
    const w = newWorkoutDraft('x');
    w.blocks = [
      { kind: 'steady', id: 'a', durationSec: 600, intensity: { ftpPct: 90 } },
      { kind: 'steady', id: 'b', durationSec: 600, intensity: { ftpPct: 70 } },
      { kind: 'ramp', id: 'c', durationSec: 600, from: { ftpPct: 70 }, to: { ftpPct: 100 } },
    ];
    // 10 min steady + half of the ramp (85..100 of 70..100) = 10 + 5
    expect(hardMinutes(w, T)).toBe(15);
  });
});

describe('rpmOutsideUsual', () => {
  it('flags values outside 55..120', () => {
    expect(rpmOutsideUsual(undefined)).toBe(false);
    expect(rpmOutsideUsual(54)).toBe(true);
    expect(rpmOutsideUsual(55)).toBe(false);
    expect(rpmOutsideUsual(120)).toBe(false);
    expect(rpmOutsideUsual(121)).toBe(true);
  });
});

describe('insertPlace', () => {
  const draft = newWorkoutDraft('x');
  const [warm, steady, cool] = draft.blocks.map((b) => b.id);

  it('goes before the cool-down when nothing, or the cool-down itself, is selected', () => {
    expect(insertPlace(draft, undefined)).toEqual({ index: 2, beforeCooldown: true });
    expect(insertPlace(draft, cool)).toEqual({ index: 2, beforeCooldown: true });
  });
  it('goes right after the selected block', () => {
    expect(insertPlace(draft, warm)).toMatchObject({ index: 1, after: { id: warm } });
    expect(insertPlace(draft, steady)).toMatchObject({ index: 2, after: { id: steady } });
  });
  it('goes after the whole series when a block inside it is selected', () => {
    const s = editorReducer(createEditorState(draft), {
      type: 'addBlock',
      kind: 'interval',
      atIndex: 1,
    });
    const rep = s.workout.blocks[1];
    if (rep?.kind !== 'repeat') throw new Error('expected repeat');
    expect(insertPlace(s.workout, rep.blocks[0]?.id)).toMatchObject({
      index: 2,
      after: { id: rep.id },
    });
  });
  it('goes to the end without a cool-down', () => {
    const w = { ...draft, blocks: draft.blocks.slice(0, 2) };
    expect(insertPlace(w, undefined)).toEqual({ index: 2, beforeCooldown: false });
    expect(insertPlace({ ...draft, blocks: [] }, undefined).index).toBe(0);
  });
});

describe('blockRole', () => {
  it('reads warm-up and cool-down from the shape and the place', () => {
    const w = newWorkoutDraft('x');
    expect(w.blocks.map((b) => blockRole(w, b))).toEqual(['warmup', undefined, 'cooldown']);
  });
  it('a falling ramp is a cool-down also alone; one easy block alone is a ride', () => {
    const alone = (b: Block): Workout => ({ ...newWorkoutDraft('x'), blocks: [b] });
    const down = alone({
      kind: 'ramp',
      id: 'd',
      durationSec: 300,
      from: { effort: 4 },
      to: { effort: 1 },
    });
    expect(insertPlace(down, undefined)).toEqual({ index: 0, beforeCooldown: true });
    const easy = alone({ kind: 'steady', id: 'e', durationSec: 300, intensity: { effort: 2 } });
    expect(blockRole(easy, easy.blocks[0]!)).toBeUndefined();
  });
  it("reads effort by the rider's own table", () => {
    const table = DEFAULT_EFFORT_TABLE.map((r) => (r.level === 4 ? { ...r, ftpPct: 76 } : r));
    const w = newWorkoutDraft('x');
    w.blocks[2] = {
      kind: 'ramp',
      id: 'd',
      durationSec: 300,
      from: { effort: 4 },
      to: { ftpPct: 75 },
    };
    expect(blockRole(w, w.blocks[2])).toBeUndefined();
    expect(blockRole(w, w.blocks[2], table)).toBe('cooldown');
  });
});

describe('parseDuration', () => {
  it.each([
    ['8:00', 480],
    ['8', 480],
    ['8 min', 480],
    ['1,5', 90],
    ['30 s', 30],
    ['30sek', 30],
    ['0:30', 30],
    ['1:10:00', 4200],
  ])('%s', (text, sec) => expect(parseDuration(text)).toBe(sec));
  it.each(['', 'abc', '0:02', '4 s', '8:75', '300'])('rejects "%s"', (text) =>
    expect(parseDuration(text)).toBeUndefined(),
  );
});

describe('blocks inside a series', () => {
  function series() {
    const s = stateWith([{ type: 'addBlock', kind: 'interval' }]);
    const rep = s.workout.blocks[3];
    if (rep?.kind !== 'repeat') throw new Error('expected repeat');
    return { s, rep, first: rep.blocks[0]?.id ?? '', second: rep.blocks[1]?.id ?? '' };
  }
  it('Alt+arrows move a block inside its series, not out of it', () => {
    const { s, first } = series();
    const at = editorReducer(s, { type: 'select', id: first });
    expect(shortcutToAction(at, { key: 'ArrowRight', altKey: true }, T)).toEqual({
      type: 'moveBy',
      id: first,
      dir: 1,
    });
    expect(shortcutToAction(at, { key: 'ArrowLeft', altKey: true }, T)).toBeUndefined();
  });
  it('removing the last block of a series removes the series', () => {
    const { s, rep, first, second } = series();
    const one = editorReducer(s, removeAction(s.workout, first));
    expect(removeAction(one.workout, second)).toEqual({ type: 'removeBlock', id: rep.id });
  });
});
