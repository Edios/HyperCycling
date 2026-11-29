import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ records: new Map<string, unknown>() }));
vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      ownTracks: {
        list: () => Promise.resolve([...db.records.values()]),
        put: (r: { id: string }) => {
          db.records.set(r.id, r);
          return Promise.resolve();
        },
        remove: (id: string) => {
          db.records.delete(id);
          return Promise.resolve();
        },
      },
    }),
}));
vi.mock('../data/soundtrack-catalog', () => ({
  loadSoundtrackCatalog: () => Promise.resolve([]),
}));

import { setLang } from '../i18n';
import { resetOwnTracksForTests } from '../soundtrack/own-tracks';
import { loadSoundtrackPrefs, SOUNDTRACK_PREFS_KEY } from '../soundtrack/prefs';
import { MusicPage } from './MusicPage';

function renderPage(): void {
  render(
    <MemoryRouter>
      <MusicPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  db.records.clear();
  resetOwnTracksForTests();
  localStorage.removeItem(SOUNDTRACK_PREFS_KEY);
  setLang('en');
});
afterEach(cleanup);

describe('MusicPage', () => {
  it('shows the search card as a mock-up marked "Coming later", with no network call', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    renderPage();
    const mock = screen.getByTestId('music-search-mock');
    expect(within(mock).getByTestId('music-future')).toHaveTextContent('Coming later');
    for (const add of within(mock).getAllByRole('button', { name: /Add$/ }))
      expect(add).toBeDisabled();
    fireEvent.click(within(mock).getByRole('button', { name: 'Spotify' }));
    expect(within(mock).getByRole('button', { name: 'Spotify' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('adds an own song by pasting its link, and the first one turns "use my songs" on', async () => {
    renderPage();
    expect(screen.getByRole('heading', { name: 'My music · 0' })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('music-add-toggle'));
    const change = (id: string, value: string): void => {
      fireEvent.change(screen.getByTestId(id), { target: { value } });
    };
    change('soundtrack-own-link', 'https://youtu.be/abcdefghijk');
    change('soundtrack-own-title', 'My Song');
    change('soundtrack-own-bpm', '128');
    fireEvent.click(screen.getByTestId('soundtrack-own-add'));
    const row = await screen.findByTestId('music-own-song');
    expect(row).toHaveTextContent('My Song');
    expect(row).toHaveTextContent('128 BPM');
    expect(screen.getByRole('heading', { name: 'My music · 1' })).toBeInTheDocument();
    await waitFor(() => expect(loadSoundtrackPrefs().includeLibrary).toBe(true));
  });

  it('removes an own song', async () => {
    db.records.set('o1', {
      id: 'o1',
      youtubeId: 'abcdefghijk',
      title: 'Old Song',
      artist: '',
      bpm: 120,
      createdAt: '2026-11-01T00:00:00.000Z',
    });
    renderPage();
    await screen.findByTestId('music-own-song');
    fireEvent.click(screen.getByRole('button', { name: /Old Song/ }));
    await waitFor(() => expect(screen.queryByTestId('music-own-song')).toBeNull());
  });

  it('keeps the taste chips and the no-gaps switch in the soundtrack prefs', () => {
    renderPage();
    const rock = screen.getByTestId('music-taste-rock');
    expect(rock).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(rock);
    expect(rock).toHaveAttribute('aria-pressed', 'true');
    expect(loadSoundtrackPrefs().categories).toContain('rock');
    fireEvent.click(screen.getByRole('switch', { name: 'No gaps between songs' }));
    expect(loadSoundtrackPrefs().continuity).toBe('gapsOk');
  });

  it('links "Source and connections" to the music section of Settings', () => {
    renderPage();
    expect(screen.getByTestId('music-sources-link')).toHaveAttribute(
      'href',
      '/settings?section=music',
    );
  });
});
