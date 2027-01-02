import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Workout } from '../../domain/workout';

const repo = vi.hoisted(() => ({ store: new Map<string, unknown>(), put: vi.fn() }));
vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      workouts: {
        get: (id: string) => Promise.resolve(repo.store.get(id)),
        put: (w: Workout) => {
          repo.put(w);
          return Promise.resolve();
        },
        list: () => Promise.resolve([...repo.store.values()]),
      },
      settings: { get: () => Promise.resolve(undefined) },
      activeSession: { get: () => Promise.resolve(undefined) },
    }),
}));
vi.mock('../music/youtube-check', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../music/youtube-check')>()),
  checkYoutubeEmbeddable: () => Promise.resolve({ status: 'unknown' }),
}));
vi.setConfig({ testTimeout: 20_000 });

import { EditorScreen } from './EditorScreen';

const choreo = {
  bpm: 120,
  downbeatSec: 0.5,
  beatsPerBar: 4,
  marks: [{ t: 30, kind: 'chorus' as const }],
};

/** One of everything the editor can lose: both units, steps, a label, a cue, a song with its parts. */
function rich(): Workout {
  return {
    id: 'rich',
    name: 'Rich',
    description: 'd',
    category: 'freestyle',
    tags: ['hiit'],
    source: { kind: 'user' },
    blocks: [
      {
        kind: 'ramp',
        id: 'wu',
        durationSec: 301,
        from: { ftpPct: 41.5 },
        to: { effort: 5, ftpPct: 76 },
        steps: 3,
        label: 'Wake up',
      },
      {
        kind: 'repeat',
        id: 'set',
        times: 3,
        blocks: [
          { kind: 'steady', id: 'on', durationSec: 47, intensity: { effort: 9 }, rpm: 97 },
          { kind: 'steady', id: 'off', durationSec: 60, intensity: { ftpPct: 55 }, cue: 'Breathe' },
        ],
      },
      {
        kind: 'steady',
        id: 'main',
        durationSec: 240,
        intensity: { effort: 7 },
        rpm: 88,
        position: 'standing',
      },
    ],
    musicCues: [
      {
        blockId: 'main',
        rep: 1,
        track: {
          provider: 'youtube',
          id: 'dQw4w9WgXcQ',
          title: 'Song',
          startAtSec: 0,
          durationSec: 222,
          choreo,
        },
      },
    ],
    fallbackPlaylist: [],
    schemaVersion: 1,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

async function openRich(): Promise<void> {
  repo.store.set('rich', rich());
  const router = createMemoryRouter(
    [
      { path: '/editor/:workoutId', element: <EditorScreen /> },
      { path: '/freestyle', element: <div /> },
    ],
    { initialEntries: ['/editor/rich'] },
  );
  render(<RouterProvider router={router} />);
  await screen.findByTestId('editor-screen');
}

const toTable = () => fireEvent.click(screen.getByLabelText('Table'));
const toBlocks = () => fireEvent.click(screen.getByLabelText('Blocks', { selector: 'input' }));
const rowOf = (id: string): HTMLElement => {
  const el = document.querySelector<HTMLElement>(`tr[data-row="${id}"]`);
  if (!el) throw new Error(`no row ${id}`);
  return el;
};
const cell = (id: string, col: string): HTMLInputElement => {
  const el = rowOf(id).querySelector<HTMLInputElement>(`[data-col="${col}"]`);
  if (!el) throw new Error(`no cell ${id} ${col}`);
  return el;
};
const type = (el: HTMLInputElement, value: string) => {
  el.focus();
  fireEvent.change(el, { target: { value } });
};
async function saved(): Promise<Workout> {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(repo.put).toHaveBeenCalled());
  return repo.put.mock.calls.at(-1)?.[0] as Workout;
}

beforeEach(() => {
  repo.store.clear();
  repo.put.mockClear();
  localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('Blocks and Table', () => {
  it('switching there and back changes nothing and keeps the selection', async () => {
    await openRich();
    fireEvent.click(screen.getAllByTestId('block-row')[3] as HTMLElement);
    toTable();
    expect(rowOf('main')).toHaveAttribute('data-selected', 'true');
    cell('main', 'ftp').focus();
    cell('wu', 'effort').focus();
    toBlocks();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });

  it('editing one cell leaves every other field of the workout as it was', async () => {
    await openRich();
    toTable();
    const time = cell('main', 'time');
    type(time, '5 min');
    fireEvent.keyDown(time, { key: 'Enter' });
    const before = rich();
    const after = await saved();
    (before.blocks[2] as { durationSec: number }).durationSec = 300;
    expect({ ...after, updatedAt: '' }).toEqual({ ...before, updatedAt: '' });
  });

  it('% FTP is typed in place; the other unit is shown, not stored', async () => {
    await openRich();
    toTable();
    expect(cell('main', 'ftp')).toHaveValue('92');
    const ftp = cell('main', 'ftp');
    type(ftp, '104');
    fireEvent.blur(ftp);
    expect(cell('main', 'effort')).toHaveValue('8');
    expect((await saved()).blocks[2]).toMatchObject({ intensity: { ftpPct: 104 } });
    expect((repo.put.mock.calls[0]?.[0] as Workout).blocks[2]).not.toHaveProperty(
      'intensity.effort',
    );
  });

  it('refuses a value out of range and says why', async () => {
    await openRich();
    toTable();
    const ftp = cell('main', 'ftp');
    type(ftp, '900');
    expect(within(rowOf('main')).getByRole('alert')).toHaveTextContent('from 20 to 200');
    fireEvent.blur(ftp);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    ftp.focus();
    fireEvent.keyDown(ftp, { key: 'Escape' });
    expect(cell('main', 'ftp')).toHaveValue('92');
  });

  it('arrows and Enter walk the cells: down a column, over rows without it, and sideways', async () => {
    await openRich();
    toTable();
    cell('wu', 'rpm').focus();
    const key = (k: string) => fireEvent.keyDown(document.activeElement as Element, { key: k });
    key('ArrowDown'); // the series header has no cadence
    expect(cell('on', 'rpm')).toHaveFocus();
    key('Enter');
    expect(cell('off', 'rpm')).toHaveFocus();
    key('ArrowUp');
    key('ArrowLeft');
    expect(cell('on', 'ftp')).toHaveFocus();
    key('ArrowRight');
    expect(cell('on', 'rpm')).toHaveFocus();
    // From the end of a ramp down to a block with one value.
    cell('wu', 'effort2').focus();
    key('ArrowDown');
    expect(cell('on', 'effort')).toHaveFocus();
  });

  it('Ctrl+Z in a cell undoes the last change of the workout', async () => {
    await openRich();
    toTable();
    const rpm = cell('main', 'rpm');
    type(rpm, '95');
    fireEvent.blur(rpm);
    expect(cell('main', 'rpm')).toHaveValue('95');
    cell('main', 'rpm').focus();
    fireEvent.keyDown(cell('main', 'rpm'), { key: 'z', ctrlKey: true });
    expect(cell('main', 'rpm')).toHaveValue('88');
  });

  it('hands: the suggestion is shown, only a choice is stored, in the table and in the panel', async () => {
    await openRich();
    toTable();
    expect(cell('wu', 'hands')).toHaveTextContent('≈ 1');
    expect(cell('main', 'hands')).toHaveTextContent('≈ 2');
    cell('main', 'hands').focus();
    fireEvent.click(cell('main', 'hands'));
    expect(cell('main', 'hands')).toHaveTextContent(/^1$/);
    toBlocks();
    fireEvent.click(screen.getByTestId('block-more'));
    const hands = within(screen.getByTestId('block-hands'));
    expect(hands.getByLabelText('1')).toBeChecked();
    fireEvent.click(hands.getByLabelText('3'));
    expect(hands.getByText(/far ends/)).toBeInTheDocument();
    const after = await saved();
    expect(after.blocks[2]).toMatchObject({ hands: 3 });
    expect(JSON.stringify(after).match(/"hands"/g)).toHaveLength(1);
  });

  it('a cadence that rounds to the stored one shows it again and is no change', async () => {
    await openRich();
    toTable();
    const rpm = cell('on', 'rpm');
    type(rpm, '95');
    fireEvent.blur(rpm);
    type(rpm, '96');
    fireEvent.blur(rpm);
    expect(rpm).toHaveValue('95');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(rpm).toHaveValue('97');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });

  it('typing the calculated number makes it the stored one; only visiting it does not', async () => {
    await openRich();
    toTable();
    const ftp = cell('main', 'ftp');
    ftp.focus();
    fireEvent.blur(ftp);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    type(ftp, '9');
    type(ftp, '92');
    fireEvent.blur(ftp);
    expect((await saved()).blocks[2]).toMatchObject({ intensity: { ftpPct: 92 } });
  });

  it('Esc and undo take back a number typed over a calculated one', async () => {
    await openRich();
    toTable();
    const undo = () => screen.getByRole('button', { name: 'Undo' });
    const ftp = cell('main', 'ftp');
    type(ftp, '9');
    type(ftp, '92');
    fireEvent.keyDown(ftp, { key: 'Escape' });
    fireEvent.blur(ftp);
    expect(undo()).toBeDisabled();
    type(ftp, '9');
    type(ftp, '92');
    fireEvent.keyDown(ftp, { key: 'z', ctrlKey: true });
    fireEvent.blur(ftp);
    expect(undo()).toBeDisabled();
  });

  it('Enter that confirms a composed character stays in the cell', async () => {
    await openRich();
    toTable();
    cell('on', 'cue').focus();
    fireEvent.keyDown(cell('on', 'cue'), { key: 'Enter', isComposing: true });
    expect(cell('on', 'cue')).toHaveFocus();
  });

  it('a link that is not pinned yet survives a look at the table', async () => {
    await openRich();
    fireEvent.click(screen.getAllByTestId('block-row')[1] as HTMLElement);
    fireEvent.click(screen.getByTestId('block-more'));
    const link = () =>
      screen.getAllByLabelText<HTMLInputElement>('Track', { selector: 'input' })[0]!;
    fireEvent.change(link(), { target: { value: 'https://youtu.be/dQw4w9WgXcQ' } });
    toTable();
    toBlocks();
    expect(link()).toHaveValue('https://youtu.be/dQw4w9WgXcQ');
  });

  it('remembers the view on this device', async () => {
    await openRich();
    toTable();
    expect(localStorage.getItem('hypercycling.editor.view')).toBe('table');
  });
});

describe('the list and the panel', () => {
  it('copies and reorders a block inside a series', async () => {
    await openRich();
    const names = () => screen.getAllByTestId('block-row').map((r) => r.dataset.row);
    fireEvent.click(screen.getAllByTestId('block-row')[1] as HTMLElement);
    expect(screen.getByTestId('block-up')).toBeDisabled();
    fireEvent.click(screen.getByTestId('block-down'));
    expect(names()).toEqual(['wu', 'off', 'on', 'main']);
    fireEvent.click(screen.getByTestId('block-copy'));
    expect(names()).toHaveLength(5);
    expect(names()[2]).toBe('on');
  });

  it('shows the load next to the total and keeps it live', async () => {
    await openRich();
    const load = screen.getByTestId('editor-training-load');
    const before = load.textContent;
    expect(before).toMatch(/^Load \d+$/);
    fireEvent.click(screen.getAllByTestId('block-row')[3] as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: '10 min' }));
    expect(screen.getByTestId('editor-training-load').textContent).not.toBe(before);
  });

  it('Esc puts the panel away', async () => {
    await openRich();
    fireEvent.click(screen.getAllByTestId('block-row')[0] as HTMLElement);
    expect(screen.getByTestId('close-panel')).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByTestId('close-panel')).not.toBeInTheDocument();
  });

  it('a phone has no table, and its panel exists only for a selected block', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width: 760px'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    localStorage.setItem('hypercycling.editor.view', 'table');
    await openRich();
    expect(screen.queryByLabelText('Table')).not.toBeInTheDocument();
    expect(screen.queryByTestId('inspector')).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByTestId('block-row')[0] as HTMLElement);
    expect(screen.getByTestId('inspector')).toBeInTheDocument();
    // The add bar makes room for the panel.
    expect(screen.queryByTestId('palette-steady')).not.toBeInTheDocument();
    // Closing the panel does not forget the block: the next one goes after it.
    fireEvent.click(screen.getByTestId('close-panel'));
    fireEvent.click(screen.getByTestId('palette-steady'));
    expect(screen.getAllByTestId('block-row')[1]).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Fit block to song', () => {
  it('sets the exact length only on the click, and keeps the parts of the song', async () => {
    await openRich();
    fireEvent.click(screen.getAllByTestId('block-row')[3] as HTMLElement);
    fireEvent.click(screen.getByTestId('block-more'));
    expect(screen.getByTestId('fit-song')).toHaveTextContent('3:42');
    expect(screen.getByTestId('block-time')).toHaveValue('4:00');
    fireEvent.click(screen.getByRole('button', { name: 'Fit block to song' }));
    expect(screen.getByTestId('block-time')).toHaveValue('3:42');
    expect(screen.queryByTestId('fit-song')).not.toBeInTheDocument();
    // Pinning the same link again (here: a later start) keeps what is known about the recording.
    fireEvent.change(screen.getByTestId('track-start'), { target: { value: '0:12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pin track' }));
    expect(screen.getByTestId('block-time')).toHaveValue('3:42');
    expect(screen.getByTestId('fit-song')).toHaveTextContent('3:30');
    const w = await saved();
    expect(w.blocks[2]).toMatchObject({ durationSec: 222 });
    expect(w.musicCues[0]?.track).toMatchObject({ startAtSec: 12, durationSec: 222, choreo });
  });

  it('is not offered inside a series or while the length is unknown', async () => {
    await openRich();
    fireEvent.click(screen.getAllByTestId('block-row')[1] as HTMLElement);
    fireEvent.click(screen.getByTestId('block-more'));
    fireEvent.change(screen.getByTestId('track-url'), {
      target: { value: 'https://youtu.be/abcdefghijk' },
    });
    fireEvent.change(screen.getByTestId('track-end'), { target: { value: '3:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pin track' }));
    expect(screen.getByTestId('track-length')).toHaveTextContent('3:00');
    expect(screen.queryByTestId('fit-song')).not.toBeInTheDocument();
  });
});

describe('ready sets', () => {
  it('adds a set where the bar says, in one undo step', async () => {
    await openRich();
    expect(screen.getByTestId('add-place')).toHaveTextContent('Goes at the end');
    fireEvent.click(screen.getByTestId('open-recipes'));
    fireEvent.click(screen.getByTestId('recipe-tabata'));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Repeats: less' }),
    );
    expect(screen.getByTestId('recipe-times')).toHaveTextContent('7×');
    fireEvent.click(screen.getByTestId('recipe-add'));
    expect(screen.getAllByTestId('series-times').map((x) => x.textContent)).toEqual(['3×', '7×']);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getAllByTestId('series-times')).toHaveLength(1);
  });

  it('builds a whole workout, keeps the name the trainer gave, and Undo brings all back', async () => {
    await openRich();
    fireEvent.click(screen.getByTestId('open-recipes'));
    fireEvent.click(screen.getByTestId('recipe-whole'));
    expect(screen.getAllByTestId('block-row')).toHaveLength(4);
    expect(screen.getByLabelText('Workout name')).toHaveValue('Rich');
    expect(screen.queryByTestId('music-pill')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByTestId('music-pill')).toBeInTheDocument();
  });
});
