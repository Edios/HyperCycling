import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TrackRef } from '../../domain/workout';
import { youtubeLink } from '../music/youtube-link';
import { NowPlaying } from './NowPlaying';

const youtube: TrackRef = {
  provider: 'youtube',
  id: 'dQw4w9WgXcQ',
  title: 'Song',
  artist: 'Band',
  startAtSec: 0,
};
const spotify: TrackRef = { ...youtube, provider: 'spotify', id: 'spotify:track:1' };

describe('NowPlaying', () => {
  it('links the song (title and artist) to its YouTube video in a new tab', () => {
    render(<NowPlaying track={youtube} muted={false} />);
    const link = screen.getByRole('link', { name: 'Song Band · YouTube' });
    expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('searches YouTube for a track that plays from Spotify', () => {
    expect(youtubeLink(spotify)).toBe('https://www.youtube.com/results?search_query=Band%20Song');
  });

  it('has no music buttons', () => {
    render(<NowPlaying track={youtube} muted={false} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('has no link when there is nothing to search for', () => {
    const nameless: TrackRef = { ...spotify, title: '', artist: '' };
    render(<NowPlaying track={nameless} muted={false} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
