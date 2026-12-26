import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { builtinWorkouts } from '../data/builtin';
import { clearRideNow, rideNowRequested } from '../training/ride-again';
import { resetClipPolicyForTests } from './clip-policy';
import { ExperiencePicker } from './ExperiencePicker';
import { ExperienceStage } from './ExperienceStage';
import { dropCurtain } from './ride-curtain';
import { RideCurtain } from './RideCurtain';

vi.mock('../data/useLibrary', () => ({
  useLibrary: () => ({ workouts: builtinWorkouts, loaded: true }),
}));
const history = vi.hoisted(() => ({ logs: [] as { workoutId: string; completed: boolean }[] }));
vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      sessionLogs: {
        list: () =>
          Promise.resolve(
            history.logs.map((l) => ({ ...l, endedAt: '2026-01-01T00:00:00Z', riddenSec: 0 })),
          ),
      },
    }),
}));
vi.mock('../training/sound', async (original) => ({
  ...(await original<object>()),
  primeSound: vi.fn(),
}));

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname + loc.search}</div>;
}

function open(...entries: string[]) {
  const router = createMemoryRouter(
    [
      { path: '/experiences', element: <ExperiencePicker /> },
      { path: '/experiences/:id', element: <ExperienceStage /> },
      {
        path: '*',
        element: (
          <>
            <Where />
            <RideCurtain />
          </>
        ),
      },
    ],
    { initialEntries: entries.length > 0 ? entries : ['/experiences'] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const door = (id: string): HTMLElement =>
  screen.getAllByTestId('experience-card').find((c) => c.dataset.experience === id)!;
const chapter = (): HTMLElement => screen.getByTestId('experience-chapter');

afterEach(() => {
  act(() => {
    resetClipPolicyForTests();
    dropCurtain();
  });
  clearRideNow();
  history.logs = [];
});

describe('ExperiencePicker', () => {
  it('has one door per world, then the coming ones', () => {
    open();
    expect(screen.getAllByTestId('experience-card').map((c) => c.dataset.experience)).toEqual([
      'neon-grid',
      'desert',
      'dawn',
      'storm',
      'city',
    ]);
    expect(door('neon-grid')).toHaveTextContent('Neon Grid30 or 45 min, effort up to 9/10');
    expect(door('desert')).toHaveTextContent('30 or 52 min, effort up to');
    expect(door('storm')).toHaveAttribute('data-soon', 'true');
    expect(screen.getByText('Experience the immersion')).toBeInTheDocument();
    expect(door('storm')).toHaveTextContent('Storm');
    expect(door('storm')).toHaveTextContent('coming soon');
  });

  it('a door leads to the newest ride of its world that is not completed yet', async () => {
    const href = () => door('neon-grid').getAttribute('href');
    const done = (...ids: string[]) =>
      (history.logs = ids.map((id) => ({ workoutId: `class-${id}`, completed: true })));
    history.logs = [{ workoutId: 'class-neon-grid-30', completed: false }];
    open();
    await act(async () => {});
    expect(href()).toBe('/experiences/neon-grid-30');
    cleanup();
    done('neon-grid-30');
    open();
    await vi.waitFor(() => expect(href()).toBe('/experiences/neon-grid-45-light'));
    cleanup();
    done('neon-grid-30', 'neon-grid-45-light');
    open();
    await vi.waitFor(() => expect(href()).toBe('/experiences/neon-grid-45'));
    cleanup();
    done('neon-grid-30', 'neon-grid-45-light', 'neon-grid-45');
    open();
    await act(async () => {});
    expect(href()).toBe('/experiences/neon-grid-30');
  });

  it('a link to a ride wins over the default, also when that ride is completed', async () => {
    history.logs = [{ workoutId: 'class-neon-grid-30', completed: true }];
    open('/experiences?e=neon-grid-30');
    await act(async () => {});
    expect(screen.getByTestId('experience-poster').dataset.experience).toBe('neon-grid-30');
  });

  it('a door opens the full screen of its world', async () => {
    const router = open();
    fireEvent.click(door('neon-grid'));
    expect(await screen.findByTestId('experience-poster')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/experiences/neon-grid-30');
  });

  it('an older link to a scenario opens its poster', async () => {
    open('/experiences?e=neon-grid-45');
    expect((await screen.findByTestId('experience-poster')).dataset.experience).toBe(
      'neon-grid-45',
    );
  });
});

describe('ExperienceStage: the ride', () => {
  it('says what the ride is and lets the rider choose its length', async () => {
    open('/experiences/neon-grid-30');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Neon Grid');
    expect(screen.getByTestId('experience-ride')).toHaveFocus();
    expect(screen.getByTestId('experience-facts')).toHaveTextContent(
      '5 chapters, 7 songs, effort up to 9/10. The music is part of the script.',
    );
    const lengths = screen.getByRole('group', { name: 'Length and variant' });
    expect(within(lengths).getAllByRole('button')).toHaveLength(3);
    fireEvent.click(lengths.querySelector('[data-variant="neon-grid-45"]')!);
    expect(await screen.findByText(/7 chapters, 11 songs/)).toBeInTheDocument();
    expect(lengths.querySelector('[aria-pressed="true"]')).toHaveTextContent('45 min');
    expect(screen.getAllByRole('button', { name: /^Chapter \d: / })).toHaveLength(7);
  });

  it('the whole script lists chapter, song, coach cue, effort and time of every song', () => {
    open('/experiences/neon-grid-45');
    fireEvent.click(screen.getByTestId('experience-details'));
    const rows = Array.from(
      within(screen.getByRole('dialog')).getByTestId('experience-scenario').children,
    );
    expect(rows).toHaveLength(11);
    expect(rows[0]).toHaveTextContent(/\d(–\d+)?\/10/);
    expect(within(rows[0] as HTMLElement).getByTestId('scenario-cue').textContent).not.toMatch(
      /^@/,
    );
    const total = rows.reduce((sum, r) => {
      const [m, s] = within(r as HTMLElement)
        .getByTestId('scenario-time')
        .textContent!.split(':')
        .map(Number);
      return sum + m! * 60 + s!;
    }, 0);
    expect(total).toBe(45 * 60);
    // Escape closes the list, not the screen under it
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('experience-poster')).toBeInTheDocument();
  });

  it('a world in the making has a note and nothing to ride', () => {
    open('/experiences/dawn');
    expect(screen.getByTestId('experience-soon-note')).toHaveTextContent('in the making');
    expect(screen.queryByTestId('experience-ride')).toBeNull();
  });

  it('an unknown ride leads back to the doors', () => {
    open('/experiences/nothing');
    expect(screen.getByTestId('experience-picker')).toBeInTheDocument();
  });

  it('the Desert opens at its address without any flag', () => {
    open('/experiences/pustynia-30');
    expect(screen.getByTestId('experience-poster').dataset.experience).toBe('pustynia-30');
  });

  it('back and Escape return to the doors', async () => {
    const router = open('/experiences/neon-grid-30');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(await screen.findByTestId('experience-picker')).toBeInTheDocument();
    await act(() => router.navigate('/experiences/neon-grid-30'));
    fireEvent.click(screen.getByTestId('experience-back'));
    expect(await screen.findByTestId('experience-picker')).toBeInTheDocument();
  });
});

describe('ExperienceStage: chapters', () => {
  it('the first one shows with its song; the profile and the arrows turn them', () => {
    open('/experiences/neon-grid-30');
    expect(chapter()).toHaveTextContent('Kavinsky – Nightcall');
    expect(chapter()).toHaveTextContent('5:00, effort 3–6');
    fireEvent.click(screen.getByRole('button', { name: /^Chapter 3: / }));
    expect(chapter()).toHaveTextContent('Summit Scan');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(chapter()).toHaveTextContent('Overdrive');
    expect(screen.getByRole('button', { name: /^Chapter 4: / })).toHaveAttribute(
      'aria-current',
      'step',
    );
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(chapter()).toHaveTextContent('Summit Scan');
  });

  it('an older link to the chapters step opens the same screen, one step from the doors', async () => {
    open('/experiences/neon-grid-45?step=chapters');
    expect(screen.getByTestId('experience-poster').dataset.experience).toBe('neon-grid-45');
    expect(chapter()).toHaveTextContent('Grid Wake');
    fireEvent.click(screen.getByTestId('experience-back'));
    expect(await screen.findByTestId('experience-picker')).toBeInTheDocument();
  });

  it('Enter still held down from the door does not start the ride', () => {
    open('/experiences/neon-grid-30');
    const ride = screen.getByTestId('experience-ride');
    expect(fireEvent.keyDown(ride, { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(ride, { key: 'Enter' })).toBe(true);
  });

  it('"Ride" asks for the ride at once and goes the usual way, under a picture that lets go', async () => {
    open('/experiences/neon-grid-30');
    fireEvent.click(screen.getByTestId('experience-ride'));
    expect(rideNowRequested('class-neon-grid-30')).toBe(true);
    expect(await screen.findByTestId('where')).toHaveTextContent(
      '/setup/class-neon-grid-30?exp=neon-grid-30',
    );
    expect(screen.getByTestId('ride-curtain')).toHaveAttribute('data-leaving', 'false');
    // the setup decided to stay
    clearRideNow();
    await vi.waitFor(() => expect(screen.queryByTestId('ride-curtain')).toBeNull(), 2000);
  });

  it('"Ride settings" only opens the setup', async () => {
    open('/experiences/neon-grid-30');
    fireEvent.click(screen.getByTestId('experience-settings'));
    expect(await screen.findByTestId('where')).toHaveTextContent('exp=neon-grid-30');
    expect(rideNowRequested('class-neon-grid-30')).toBe(false);
    expect(screen.queryByTestId('ride-curtain')).toBeNull();
  });
});

describe('ExperienceStage: time', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('chapters turn by themselves until the rider touches them, and stop at the last', () => {
    open('/experiences/neon-grid-30');
    act(() => vi.advanceTimersByTime(4600));
    expect(chapter()).toHaveTextContent('Light Lanes');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    act(() => vi.advanceTimersByTime(30_000));
    expect(chapter()).toHaveTextContent('Summit Scan');
  });

  it('with motion switched off nothing turns by itself', () => {
    open('/experiences/neon-grid-30');
    fireEvent.click(screen.getByTestId('experience-motion'));
    act(() => vi.advanceTimersByTime(30_000));
    expect(chapter()).toHaveTextContent('Kavinsky – Nightcall');
  });

  it('the picture over the ride goes away even if nothing ever opens', () => {
    open('/experiences/neon-grid-30');
    fireEvent.click(screen.getByTestId('experience-ride'));
    act(() => vi.advanceTimersByTime(0));
    expect(screen.getByTestId('ride-curtain')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1200));
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByTestId('ride-curtain')).toBeNull();
  });
});
