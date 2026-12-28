import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Workout } from '../../domain/workout';

const repo = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  put: vi.fn(),
  remove: vi.fn(),
  active: undefined as { workoutId: string } | undefined,
}));

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      workouts: {
        get: (id: string) => Promise.resolve(repo.store.get(id)),
        put: (w: { id: string }) => {
          repo.put(w);
          repo.store.set(w.id, w);
          return Promise.resolve();
        },
        remove: (id: string) => {
          repo.remove(id);
          repo.store.delete(id);
          return Promise.resolve();
        },
        list: () => Promise.resolve([...repo.store.values()]),
      },
      settings: { get: () => Promise.resolve(undefined) },
      activeSession: { get: () => Promise.resolve(repo.active) },
    }),
}));

vi.setConfig({ testTimeout: 20_000 });

vi.mock('../music/youtube-check', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../music/youtube-check')>()),
  checkYoutubeEmbeddable: () => Promise.resolve({ status: 'unknown' }),
}));

import { builtinWorkouts } from '../data/builtin';
import { setLang } from '../i18n';
import { EditorScreen } from './EditorScreen';

/** Rarely used actions (Duplicate, Delete, Settings) live in the "more" menu of the bar. */
function pickMenu(name: string): void {
  fireEvent.click(screen.getByTestId('editor-more'));
  fireEvent.click(screen.getByRole('menuitem', { name }));
}

function renderAt(path: string, state?: unknown) {
  const router = createMemoryRouter(
    [
      { path: '/editor/:workoutId', element: <EditorScreen /> },
      { path: '/freestyle', element: <div data-testid="freestyle-page" /> },
    ],
    { initialEntries: [state === undefined ? path : { pathname: path, state }] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const blocks = () => screen.getAllByTestId('editor-block');
const block = (i: number) => blocks()[i] as HTMLElement;
const press = (key: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.body, { key, ...init });

async function openNew() {
  const router = renderAt('/editor/new');
  await screen.findByTestId('editor-screen');
  return router;
}

function userWorkout(over: Partial<Workout> = {}): Workout {
  return {
    id: 'user-1',
    name: 'My ride',
    description: '',
    category: 'freestyle',
    tags: [],
    source: { kind: 'user' },
    blocks: [
      { kind: 'steady', id: 'a', durationSec: 300, intensity: { effort: 5 }, rpm: 90 },
      { kind: 'steady', id: 'b', durationSec: 120, intensity: { effort: 8 } },
    ],
    musicCues: [],
    fallbackPlaylist: [],
    schemaVersion: 1,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

beforeEach(() => {
  repo.store.clear();
  repo.put.mockClear();
  repo.remove.mockClear();
  repo.active = undefined;
});

describe('new workout', () => {
  it('shows one editable pattern for each repeat group in a dense workout', () => {
    const base = builtinWorkouts[0];
    if (!base) throw new Error('no built-in workout');
    const workout: Workout = {
      ...base,
      id: 'dense',
      musicCues: [],
      blocks: Array.from({ length: 3 }, (_, i) => ({
        kind: 'repeat',
        id: `repeat-${i}`,
        times: 50,
        blocks: [
          { kind: 'steady', id: `hard-${i}`, durationSec: 5, intensity: { effort: 8 } },
          { kind: 'steady', id: `easy-${i}`, durationSec: 5, intensity: { effort: 3 } },
        ],
      })),
    };
    delete workout.scaling;
    delete workout.songs;
    renderAt('/editor/new', { imported: workout });
    expect(screen.getAllByTestId('editor-repeat')).toHaveLength(3);
    expect(blocks()).toHaveLength(6);
    fireEvent.click(block(1));
    expect(block(1)).toHaveAttribute('data-selected', 'true');
  });

  it('starts as warm-up + steady + cool-down with a live total, and is saveable', async () => {
    await openNew();
    expect(blocks()).toHaveLength(3);
    expect(screen.getByTestId('editor-total')).toHaveTextContent('20:00');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('Save stores a user workout and moves to its own route', async () => {
    const router = await openNew();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(repo.put).toHaveBeenCalledTimes(1));
    const saved = repo.put.mock.calls[0]?.[0] as Workout;
    expect(saved.source.kind).toBe('user');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/editor/${saved.id}`));
    // The button turns disabled after the save settles; wait for it instead of checking once.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled());
  });

  it('opens an imported workout as an unsaved draft', async () => {
    const imported = userWorkout({ source: { kind: 'import', file: 'x.zwo' }, name: 'Imported' });
    renderAt('/editor/new', { imported });
    await screen.findByTestId('editor-screen');
    expect(screen.getByLabelText('Workout name')).toHaveValue('Imported');
    expect(blocks()).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });
});

describe('palette', () => {
  it('click adds a block at the end and selects it; undo removes it', async () => {
    await openNew();
    fireEvent.click(screen.getByTestId('palette-ramp'));
    expect(blocks()).toHaveLength(4);
    expect(block(3)).toHaveAttribute('data-selected', 'true');
    fireEvent.click(screen.getByTestId('palette-interval'));
    // 4 reps × 2 children join the bars
    expect(screen.getAllByTestId('editor-repeat')).toHaveLength(1);
    expect(screen.getByText('4 × repeat')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByTestId('editor-repeat')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
    expect(screen.getByTestId('editor-repeat')).toBeInTheDocument();
  });

  it('keeps the total in sync', async () => {
    await openNew();
    fireEvent.click(screen.getByTestId('palette-cooldown')); // +5:00
    expect(screen.getByTestId('editor-total')).toHaveTextContent('25:00');
  });
});

describe('inspector: position and steps', () => {
  async function openRamp() {
    await openNew();
    fireEvent.click(screen.getByTestId('palette-ramp'));
    // the new ramp is selected
  }

  it('shows the position control before the effort pickers', async () => {
    await openRamp();
    const position = screen.getByRole('radiogroup', { name: 'Position' });
    const effort = screen.getByRole('group', { name: 'Effort at start' });
    expect(
      position.compareDocumentPosition(effort) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('a ramp has a Steps field (empty = auto) that stores 1..8 and rejects 9', async () => {
    await openRamp();
    const field = screen.getByTestId('block-steps');
    expect(field).toHaveValue('');
    fireEvent.change(field, { target: { value: '4' } });
    fireEvent.blur(field);
    expect(screen.getByTestId('block-steps')).toHaveValue('4');
    fireEvent.change(field, { target: { value: '9' } });
    fireEvent.blur(field);
    expect(screen.getByText(/0 to 8/)).toBeInTheDocument();
  });

  it('a steady block has no Steps field', async () => {
    await openNew();
    fireEvent.click(block(1));
    expect(screen.queryByTestId('block-steps')).not.toBeInTheDocument();
  });
});

describe('inspector', () => {
  async function openUser() {
    repo.store.set('user-1', userWorkout());
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    fireEvent.click(block(0));
  }

  it('shows the selected block and edits the effort with ~%FTP', async () => {
    await openUser();
    expect(screen.getByTestId('effort-caption')).toHaveTextContent('Tempo · ~78% FTP');
    fireEvent.click(within(screen.getByRole('group', { name: 'Effort' })).getByText('8'));
    expect(block(0)).toHaveAttribute('data-effort', '8');
    expect(screen.getByTestId('effort-caption')).toHaveTextContent('Threshold · ~100% FTP');
  });

  it('edits the time as m:ss on blur and rejects bad input', async () => {
    await openUser();
    const time = screen.getByLabelText('Time');
    fireEvent.change(time, { target: { value: '3:30' } });
    fireEvent.blur(time);
    expect(block(0)).toHaveAttribute('data-duration', '210');
    expect(screen.getByTestId('editor-total')).toHaveTextContent('5:30');
    fireEvent.change(time, { target: { value: '0:02' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Use m:ss, at least 0:05');
    fireEvent.blur(time);
    expect(block(0)).toHaveAttribute('data-duration', '210');
  });

  it('a typed cadence goes to the nearest 5 rpm', async () => {
    await openUser();
    const rpm = screen.getByLabelText('Cadence');
    for (const [typed, kept] of [
      ['87', '85'],
      ['86', '85'],
      ['93', '95'],
      ['', ''],
    ] as const) {
      fireEvent.change(rpm, { target: { value: typed } });
      fireEvent.blur(rpm);
      expect(rpm).toHaveValue(kept);
    }
  });

  it('warns about rpm outside 55 to 120 and rejects values outside 30 to 150', async () => {
    await openUser();
    const rpm = screen.getByLabelText('Cadence');
    expect(screen.queryByTestId('field-warning')).not.toBeInTheDocument();
    fireEvent.change(rpm, { target: { value: '130' } });
    expect(screen.getByTestId('field-warning')).toHaveTextContent('Usual cadence is 55 to 120 rpm');
    fireEvent.blur(rpm);
    expect(screen.getByTestId('field-warning')).toBeInTheDocument(); // still shown for the stored value
    fireEvent.change(rpm, { target: { value: '20' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Cadence must be from 30 to 150');
  });

  it('sets position, command text and an exact %FTP', async () => {
    await openUser();
    fireEvent.click(screen.getByLabelText('Standing'));
    const cue = screen.getByLabelText('On-screen cue');
    fireEvent.change(cue, { target: { value: 'Stand up!' } });
    fireEvent.blur(cue);
    const ftp = screen.getByLabelText('Exact % FTP');
    fireEvent.change(ftp, { target: { value: '88' } });
    fireEvent.blur(ftp);
    expect(screen.getByTestId('effort-caption')).toHaveTextContent('~88% FTP');
    expect(screen.getByLabelText('Standing')).toBeChecked();
    expect(screen.getByLabelText('On-screen cue')).toHaveValue('Stand up!');
    fireEvent.change(ftp, { target: { value: '500' } });
    expect(screen.getByRole('alert')).toHaveTextContent('% FTP must be from 20 to 200');
  });

  it('edits the repeat count of a repeat', async () => {
    await openNew();
    fireEvent.click(screen.getByTestId('palette-interval'));
    const times = screen.getByLabelText('Repeats');
    fireEvent.change(times, { target: { value: '6' } });
    fireEvent.blur(times);
    expect(screen.getByText('6 × repeat')).toBeInTheDocument();
  });

  it('shows the music hint read-only', async () => {
    repo.store.set('user-1', userWorkout({ musicHints: { a: 'Something upbeat, 120 bpm' } }));
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    fireEvent.click(block(0));
    expect(screen.getByTestId('music-hint')).toHaveTextContent('Something upbeat, 120 bpm');
  });
});

describe('music track', () => {
  it('pins a Spotify track with a start time and shows a pill; rejects bad links', async () => {
    repo.store.set('user-1', userWorkout());
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    fireEvent.click(block(1));
    const url = screen.getByTestId('track-url');
    fireEvent.change(url, { target: { value: 'https://example.com/nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pin track' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Not a Spotify track or YouTube link');
    expect(screen.queryByTestId('music-pill')).not.toBeInTheDocument();

    fireEvent.change(url, {
      target: { value: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=1' },
    });
    fireEvent.change(screen.getByTestId('track-start'), { target: { value: '0:45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pin track' }));
    expect(screen.getByTestId('music-pill')).toHaveTextContent('Spotify · from 0:45');
    expect(screen.getByTestId('track-pinned')).toHaveTextContent('Spotify · from 0:45');

    fireEvent.click(screen.getByRole('button', { name: 'Remove track' }));
    expect(screen.queryByTestId('music-pill')).not.toBeInTheDocument();
  });

  it('trims the end of a pinned track: the pill gets that length, a bad end is refused', async () => {
    repo.store.set('user-1', userWorkout());
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    fireEvent.click(block(1));
    fireEvent.change(screen.getByTestId('track-url'), {
      target: { value: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC' },
    });
    fireEvent.change(screen.getByTestId('track-start'), { target: { value: '0:30' } });
    fireEvent.change(screen.getByTestId('track-end'), { target: { value: '0:20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pin track' }));
    expect(screen.getByRole('alert')).toHaveTextContent('The end must come after the start');
    expect(screen.queryByTestId('music-pill')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('track-end'), { target: { value: '2:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pin track' }));
    // 0:30 to 2:00 = 1:30 of music, not the whole block
    expect(screen.getByTestId('music-pill')).toHaveTextContent('from 0:30 · 1:30');
    expect(screen.getByTestId('track-length')).toHaveTextContent('plays 1:30');
    expect(screen.getByTestId('track-end')).toHaveValue('2:00');
  });

  it('clicking the pin placeholder focuses the track field', async () => {
    repo.store.set('user-1', userWorkout());
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    fireEvent.click(block(0));
    fireEvent.click(screen.getByTestId('music-pin'));
    await waitFor(() => expect(screen.getByTestId('track-url')).toHaveFocus());
  });
});

describe('keyboard', () => {
  async function openSelected() {
    await openNew();
    fireEvent.click(block(1)); // the 10 min steady block
  }

  it('arrows move the selection', async () => {
    await openSelected();
    press('ArrowRight');
    expect(block(2)).toHaveAttribute('data-selected', 'true');
    press('ArrowLeft');
    press('ArrowLeft');
    expect(block(0)).toHaveAttribute('data-selected', 'true');
  });

  it('+/- change the duration by 15 s, Shift by 5 s', async () => {
    await openSelected();
    press('+', { code: 'Equal' });
    expect(block(1)).toHaveAttribute('data-duration', '615');
    press('-', { code: 'Minus', shiftKey: true });
    expect(block(1)).toHaveAttribute('data-duration', '610');
    press('-', { code: 'NumpadSubtract' });
    expect(block(1)).toHaveAttribute('data-duration', '595');
  });

  it('up/down change the effort', async () => {
    await openSelected();
    press('ArrowUp');
    expect(block(1)).toHaveAttribute('data-effort', '6');
    press('ArrowDown');
    press('ArrowDown');
    expect(block(1)).toHaveAttribute('data-effort', '4');
  });

  it('Ctrl+D duplicates, Delete removes, Ctrl+Z / Ctrl+Y undo and redo', async () => {
    await openSelected();
    press('d', { ctrlKey: true });
    expect(blocks()).toHaveLength(4);
    press('Delete');
    expect(blocks()).toHaveLength(3);
    press('z', { ctrlKey: true });
    expect(blocks()).toHaveLength(4);
    press('y', { ctrlKey: true });
    expect(blocks()).toHaveLength(3);
  });

  it('is ignored while typing in a field', async () => {
    await openSelected();
    const name = screen.getByLabelText('Workout name');
    fireEvent.keyDown(name, { key: 'Delete' });
    expect(blocks()).toHaveLength(3);
  });

  it('shows an error when an action is rejected', async () => {
    await openNew();
    fireEvent.click(screen.getByTestId('palette-interval'));
    const repeat = screen.getByTestId('editor-repeat');
    fireEvent.click(repeat);
    const times = screen.getByLabelText('Repeats');
    fireEvent.change(times, { target: { value: '60' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Repeats must be from 2 to 50');
  });
});

describe('dirty state and leaving', () => {
  it('Save is disabled until something changes, then enabled; saving clears it', async () => {
    repo.store.set('user-1', userWorkout());
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    fireEvent.click(block(0));
    press('+');
    expect(save).toBeEnabled();
    await act(async () => {
      fireEvent.click(save);
    });
    await waitFor(() => expect(repo.put).toHaveBeenCalled());
    await waitFor(() => expect(save).toBeDisabled());
    expect((repo.put.mock.calls[0]?.[0] as Workout).blocks[0]).toMatchObject({ durationSec: 315 });
  });

  it('Save is disabled for an invalid (empty) workout', async () => {
    await openNew();
    for (let i = 0; i < 3; i++) {
      fireEvent.click(block(0));
      press('Delete');
    }
    expect(screen.queryAllByTestId('editor-block')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('asks before leaving with unsaved changes; Stay keeps, Leave goes', async () => {
    const router = await openNew();
    fireEvent.click(screen.getByTestId('palette-steady'));
    fireEvent.click(screen.getByRole('link', { name: '‹ Workouts' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('You have unsaved changes');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Stay' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/editor/new');
    fireEvent.click(screen.getByRole('link', { name: '‹ Workouts' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/freestyle'));
  });

  it('leaves without asking when nothing changed', async () => {
    repo.store.set('user-1', userWorkout());
    const router = renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    fireEvent.click(screen.getByRole('link', { name: '‹ Workouts' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/freestyle'));
  });

  it('registers a beforeunload guard only while dirty', async () => {
    repo.store.set('user-1', userWorkout());
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
    fireEvent.click(block(0));
    press('+');
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });
});

describe('read-only built-ins', () => {
  async function openBuiltin() {
    const w = builtinWorkouts[0] as Workout;
    renderAt(`/editor/${encodeURIComponent(w.id)}`);
    await screen.findByTestId('editor-screen');
    return w;
  }

  it('disables editing and offers Duplicate to edit', async () => {
    await openBuiltin();
    expect(screen.getByTestId('editor-screen')).toHaveAttribute('data-readonly', 'true');
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Duplicate to edit' })).toBeEnabled();
    expect(screen.getByTestId('palette-steady')).toBeDisabled();
    expect(screen.getByLabelText('Workout name')).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });

  it('allows selecting but not deleting or resizing with the keyboard', async () => {
    await openBuiltin();
    const before = blocks().length;
    fireEvent.click(block(0));
    expect(block(0)).toHaveAttribute('data-selected', 'true');
    const duration = block(0).getAttribute('data-duration');
    press('Delete');
    press('+');
    expect(blocks()).toHaveLength(before);
    expect(block(0)).toHaveAttribute('data-duration', duration);
    expect(screen.getByLabelText('Time')).toBeDisabled();
  });

  it('Duplicate to edit saves a user copy and opens it', async () => {
    const w = await openBuiltin();
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate to edit' }));
    await waitFor(() => expect(repo.put).toHaveBeenCalledTimes(1));
    const copy = repo.put.mock.calls[0]?.[0] as Workout;
    expect(copy.id).not.toBe(w.id);
    expect(copy.source.kind).toBe('user');
    expect(copy.name).toMatch(/\(copy\)$/);
    await waitFor(() =>
      expect(screen.getByTestId('editor-screen')).toHaveAttribute('data-readonly', 'false'),
    );
  });
});

describe('user workout actions', () => {
  it('Duplicate keeps the original and opens the copy', async () => {
    repo.store.set('user-1', userWorkout());
    const router = renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    pickMenu('Duplicate');
    await waitFor(() => expect(repo.put).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/editor/user-1'));
    expect(repo.store.has('user-1')).toBe(true);
  });

  it('Delete asks for confirmation, then removes and returns to Workouts', async () => {
    repo.store.set('user-1', userWorkout());
    const router = renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    pickMenu('Delete');
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Delete “My ride”?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(repo.remove).toHaveBeenCalledWith('user-1'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/freestyle'));
  });

  it('shows a message for an unknown workout', async () => {
    renderAt('/editor/nope');
    expect(await screen.findByTestId('editor-missing')).toHaveTextContent('not found');
  });
});

describe('header', () => {
  it('renames and changes the category', async () => {
    repo.store.set('user-1', userWorkout());
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    fireEvent.change(screen.getByLabelText('Workout name'), { target: { value: 'Renamed' } });
    fireEvent.click(screen.getByLabelText('Progress'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(repo.put).toHaveBeenCalled());
    expect(repo.put.mock.calls[0]?.[0]).toMatchObject({ name: 'Renamed', category: 'progres' });
  });
});

describe('review round 1', () => {
  it('an untouched new draft leaves without asking but can still be saved', async () => {
    const router = await openNew();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    fireEvent.click(screen.getByRole('link', { name: '‹ Workouts' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/freestyle'));
  });

  it('Alt+arrows move the selected top-level block', async () => {
    await openNew();
    fireEvent.click(block(1));
    const id = block(1).getAttribute('data-block-id');
    press('ArrowRight', { altKey: true });
    expect(block(2).getAttribute('data-block-id')).toBe(id);
    expect(block(2)).toHaveAttribute('data-selected', 'true');
    press('ArrowLeft', { altKey: true });
    press('ArrowLeft', { altKey: true });
    expect(block(0).getAttribute('data-block-id')).toBe(id);
    press('ArrowLeft', { altKey: true });
    expect(block(0).getAttribute('data-block-id')).toBe(id);
  });

  it('Ctrl+S saves while typing in a field, including a half-edited one', async () => {
    repo.store.set('user-1', userWorkout());
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    fireEvent.click(block(0));
    const time = screen.getByLabelText('Time');
    time.focus();
    fireEvent.change(time, { target: { value: '4:00' } });
    fireEvent.keyDown(time, { key: 's', ctrlKey: true });
    await waitFor(() => expect(repo.put).toHaveBeenCalledTimes(1));
    expect((repo.put.mock.calls[0]?.[0] as Workout).blocks[0]).toMatchObject({ durationSec: 240 });
  });

  it('shows the hard minutes next to the total', async () => {
    repo.store.set('user-1', userWorkout()); // 2 min at effort 8 (100 %)
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    expect(screen.getByTestId('editor-load')).toHaveTextContent('2 min at 85% FTP or more');
  });

  it('edits the description and toggles tags', async () => {
    repo.store.set('user-1', userWorkout());
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    fireEvent.click(screen.getByRole('button', { name: /Workout details/ }));
    const desc = screen.getByLabelText('Description');
    fireEvent.change(desc, { target: { value: 'Hard stuff' } });
    fireEvent.blur(desc);
    fireEvent.click(screen.getByRole('button', { name: 'HIIT' }));
    fireEvent.click(screen.getByRole('button', { name: 'VO2' }));
    fireEvent.click(screen.getByRole('button', { name: 'VO2' }));
    expect(screen.getByRole('button', { name: 'HIIT' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'VO2' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(repo.put).toHaveBeenCalled());
    expect(repo.put.mock.calls[0]?.[0]).toMatchObject({
      description: 'Hard stuff',
      tags: ['hiit'],
    });
  });

  it('manages the fallback playlist: add, reorder, remove, reject bad links', async () => {
    repo.store.set('user-1', userWorkout());
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    const url = screen.getByTestId('fallback-url');
    const add = () =>
      fireEvent.click(
        within(screen.getByTestId('fallback-playlist')).getByRole('button', { name: 'Add' }),
      );
    fireEvent.change(url, { target: { value: 'nope' } });
    add();
    expect(within(screen.getByTestId('fallback-playlist')).getByRole('alert')).toBeInTheDocument();
    fireEvent.change(url, {
      target: { value: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC' },
    });
    add();
    fireEvent.change(url, { target: { value: 'https://youtu.be/dQw4w9WgXcQ?t=30' } });
    add();
    let tracks = screen.getAllByTestId('fallback-track');
    expect(tracks).toHaveLength(2);
    expect(tracks[0]).toHaveTextContent('Spotify');
    fireEvent.click(screen.getByRole('button', { name: 'Move up 2' }));
    tracks = screen.getAllByTestId('fallback-track');
    expect(tracks[0]).toHaveTextContent('YouTube');
    fireEvent.click(screen.getByRole('button', { name: 'Remove track 1' }));
    expect(screen.getAllByTestId('fallback-track')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(repo.put).toHaveBeenCalled());
    expect((repo.put.mock.calls[0]?.[0] as Workout).fallbackPlaylist).toMatchObject([
      { provider: 'spotify', id: '4uLU6hMCjMI75M1A2tKUQC' },
    ]);
  });

  it('read-only built-ins cannot change the fallback playlist', async () => {
    renderAt(`/editor/${encodeURIComponent((builtinWorkouts[0] as Workout).id)}`);
    await screen.findByTestId('editor-screen');
    expect(screen.getByTestId('fallback-url')).toBeDisabled();
  });

  it('keeps an unpinned track draft per block and fills the start from a YouTube t=', async () => {
    repo.store.set('user-1', userWorkout());
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    fireEvent.click(block(0));
    fireEvent.change(screen.getByTestId('track-url'), {
      target: { value: 'https://youtu.be/dQw4w9WgXcQ?t=1m30s' },
    });
    expect(screen.getByTestId('track-start')).toHaveValue('1:30');
    fireEvent.click(block(1));
    expect(screen.getByTestId('track-url')).toHaveValue('');
    fireEvent.click(block(0));
    expect(screen.getByTestId('track-url')).toHaveValue('https://youtu.be/dQw4w9WgXcQ?t=1m30s');
    fireEvent.click(screen.getByRole('button', { name: 'Pin track' }));
    expect(screen.getByTestId('music-pill')).toHaveTextContent('♫ YouTube · from 1:30');
  });

  it('a different track id starts with an empty title; the same id keeps it', async () => {
    const withCue = userWorkout({
      musicCues: [
        {
          blockId: 'a',
          rep: 1,
          track: { provider: 'youtube', id: 'dQw4w9WgXcQ', title: 'Old song', startAtSec: 0 },
        },
      ],
    });
    repo.store.set('user-1', withCue);
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    fireEvent.click(block(0));
    expect(screen.getByTestId('music-pill')).toHaveTextContent('Old song');
    fireEvent.change(screen.getByTestId('track-start'), { target: { value: '0:10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pin track' }));
    expect(screen.getByTestId('music-pill')).toHaveTextContent('Old song');
    fireEvent.change(screen.getByTestId('track-url'), {
      target: { value: 'https://youtu.be/abcdefghijk' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Pin track' }));
    expect(screen.getByTestId('music-pill')).not.toHaveTextContent('Old song');
  });

  it('Duplicate on unsaved changes saves the original first', async () => {
    repo.store.set('user-1', userWorkout());
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    fireEvent.click(block(0));
    press('+', { code: 'Equal' });
    pickMenu('Duplicate');
    await waitFor(() => expect(repo.put).toHaveBeenCalledTimes(2));
    expect((repo.put.mock.calls[0]?.[0] as Workout).id).toBe('user-1');
    expect((repo.put.mock.calls[0]?.[0] as Workout).blocks[0]).toMatchObject({ durationSec: 315 });
    expect((repo.put.mock.calls[1]?.[0] as Workout).id).not.toBe('user-1');
  });

  it('says why Save is disabled', async () => {
    await openNew();
    for (let i = 0; i < 3; i++) {
      fireEvent.click(block(0));
      press('Delete');
    }
    expect(screen.getByTestId('save-blocked')).toHaveTextContent('Add at least one block');
  });

  it('Delete warns when the workout is in an interrupted session', async () => {
    repo.store.set('user-1', userWorkout());
    repo.active = { workoutId: 'user-1' };
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    pickMenu('Delete');
    expect(await screen.findByTestId('delete-active-warning')).toBeInTheDocument();
  });
});

describe('QA group B', () => {
  it('M4: a visible Delete block button removes the selected block', async () => {
    repo.store.set('user-1', userWorkout());
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    expect(screen.queryByRole('button', { name: 'Delete block' })).not.toBeInTheDocument();
    fireEvent.click(block(0));
    fireEvent.click(screen.getByRole('button', { name: 'Delete block' }));
    expect(blocks()).toHaveLength(1);
  });

  it('M4: Delete block is not offered for read-only built-ins', async () => {
    renderAt(`/editor/${encodeURIComponent((builtinWorkouts[0] as Workout).id)}`);
    await screen.findByTestId('editor-screen');
    fireEvent.click(block(0));
    expect(screen.queryByRole('button', { name: 'Delete block' })).not.toBeInTheDocument();
  });

  it('M1: built-ins show the localized name and description', async () => {
    setLang('pl');
    try {
      renderAt('/editor/music-wall');
      await screen.findByTestId('editor-screen');
      expect(screen.getByLabelText('Nazwa treningu')).toHaveValue('Ściana muzyczna');
      expect(screen.getByLabelText('Opis')).toHaveValue(
        'Cztery piosenki: podjazd siedząc, podjazd stojąc, seria 20/20/20 i 30/30 z większym oporem. Po co: ciężkie przełożenie i niska kadencja budują siłę nóg; fragmenty na stojąco zmieniają to, które mięśnie pracują.',
      );
    } finally {
      setLang('en');
    }
  });

  it('M2: the backup list is labelled as single tracks with a hint', async () => {
    repo.store.set('user-1', userWorkout());
    renderAt('/editor/user-1');
    await screen.findByTestId('editor-screen');
    const box = screen.getByTestId('fallback-playlist');
    expect(within(box).getByText('Backup tracks')).toBeInTheDocument();
    expect(within(box).getByText(/single tracks/i)).toBeInTheDocument();
  });
});
