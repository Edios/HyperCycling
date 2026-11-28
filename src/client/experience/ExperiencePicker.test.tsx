import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { builtinWorkouts } from '../data/builtin';
import { ExperiencePicker } from './ExperiencePicker';

vi.mock('../data/useLibrary', () => ({
  useLibrary: () => ({ workouts: builtinWorkouts, loaded: true }),
}));

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname + loc.search}</div>;
}

function renderPicker() {
  return render(
    <MemoryRouter initialEntries={['/experiences']}>
      <Routes>
        <Route path="/experiences" element={<ExperiencePicker />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

const tiles = (): HTMLElement[] => screen.queryAllByTestId('experience-card');
const ids = (): (string | null)[] => tiles().map((c) => c.getAttribute('data-experience'));
const tile = (id: string): HTMLElement =>
  tiles().find((c) => c.getAttribute('data-experience') === id)!;

describe('ExperiencePicker', () => {
  it('promotes one ride on top with its series, effort, songs, length and Start', () => {
    renderPicker();
    const hero = screen.getByTestId('experience-featured');
    expect(hero.getAttribute('data-experience')).toBe('neon-grid-45');
    expect(hero).toHaveTextContent('Neon Grid · series');
    expect(screen.getByTestId('experience-featured-facts')).toHaveTextContent(
      'effort up to 9/10 · 11 songs · 45 min',
    );
    fireEvent.click(within(hero).getByTestId('experience-featured-start'));
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/setup/class-neon-grid-45?exp=neon-grid-45',
    );
  });

  it('shows every scenario in the grid, the coming-soon ones dimmed after the rides', () => {
    renderPicker();
    expect(ids()).toEqual([
      'neon-grid-30',
      'neon-grid-45-light',
      'neon-grid-45',
      'dawn',
      'storm',
      'city',
    ]);
    expect(screen.getByText('All scenarios · 6')).toBeInTheDocument();
    expect(tile('storm')).toHaveAttribute('data-soon', 'true');
    expect(tile('storm')).toHaveTextContent('coming soon · 35 min · effort up to 8/10');
    expect(tile('neon-grid-30')).not.toHaveAttribute('data-soon');
    expect(tile('neon-grid-30')).toHaveTextContent('30 min · effort up to 9/10');
  });

  it('filters with chips: world, up to 30 min, lighter, coming soon', () => {
    renderPicker();
    const chips = within(screen.getByRole('group', { name: 'Filter the scenarios' }));
    expect(chips.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'All',
      'Neon Grid',
      'Up to 30 min',
      'Lighter',
      'Coming soon',
    ]);
    fireEvent.click(chips.getByRole('button', { name: 'Neon Grid' }));
    expect(ids()).toEqual(['neon-grid-30', 'neon-grid-45-light', 'neon-grid-45']);
    fireEvent.click(chips.getByRole('button', { name: 'Up to 30 min' }));
    expect(ids()).toEqual(['neon-grid-30', 'city']);
    fireEvent.click(chips.getByRole('button', { name: 'Lighter' }));
    expect(ids()).toEqual(['neon-grid-30', 'neon-grid-45-light']);
    fireEvent.click(chips.getByRole('button', { name: 'Coming soon' }));
    expect(ids()).toEqual(['dawn', 'storm', 'city']);
    expect(chips.getByRole('button', { name: 'Coming soon' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(chips.getByRole('button', { name: 'All' }));
    expect(tiles()).toHaveLength(6);
  });

  it('the selected scenario opens on the featured ride, its details folded with a telling header', () => {
    renderPicker();
    expect(tile('neon-grid-45')).toHaveAttribute('aria-pressed', 'true');
    const selected = screen.getByTestId('experience-selected');
    expect(selected).toHaveTextContent('Selected: Neon Grid 45');
    const details = screen.getByTestId('experience-details') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(screen.getByTestId('experience-scenario-summary')).toHaveTextContent(
      '45 min · 11 songs · peak 9',
    );
    expect(details.querySelector('summary')).toHaveTextContent(
      'Inside: chapters, songs, effort and coach cues',
    );
  });

  it('the scenario lists chapter, song, coach cue, effort and m:ss per song', () => {
    renderPicker();
    const rows = screen.getByTestId('experience-scenario').children;
    expect(rows.length).toBe(11);
    expect(rows[0]).toHaveTextContent('5:00');
    expect(rows[0]).toHaveTextContent(/\d(–\d+)?\/10/);
    expect(within(rows[0] as HTMLElement).getByTestId('scenario-cue').textContent).not.toMatch(
      /^@/,
    );
    let sec = 0;
    for (const r of Array.from(rows)) {
      const [m, s] = (
        /(\d+):(\d\d)$/.exec(r.querySelector('[data-testid="scenario-time"]')?.textContent ?? '') ??
        []
      )
        .slice(1)
        .map(Number);
      sec += (m ?? 0) * 60 + (s ?? 0);
    }
    expect(sec).toBe(45 * 60);
  });

  it('picking a tile selects it; Start opens Setup for that ride', () => {
    renderPicker();
    fireEvent.click(tile('neon-grid-30'));
    expect(tile('neon-grid-30')).toHaveAttribute('aria-pressed', 'true');
    expect(tile('neon-grid-45')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('experience-scenario-summary')).toHaveTextContent('30 min · 7 songs');
    fireEvent.click(screen.getByTestId('experience-start'));
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/setup/class-neon-grid-30?exp=neon-grid-30',
    );
  });

  it('a coming-soon scenario has no Start, only a note', () => {
    renderPicker();
    fireEvent.click(tile('dawn'));
    expect(screen.getByTestId('experience-selected')).toHaveTextContent(
      'Selected: Dawn over the Valley 40',
    );
    expect(screen.getByTestId('experience-soon-note')).toHaveTextContent(
      'This scenario is in the making.',
    );
    expect(screen.queryByTestId('experience-start')).toBeNull();
  });
});
