import type { TrackRef } from '../../domain/workout';

/** The track on YouTube: its video, or a search for a track that plays from Spotify. */
export function youtubeLink(track: TrackRef): string | undefined {
  if (track.provider === 'youtube') {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(track.id)}`;
  }
  const query = [track.artist, track.title].filter(Boolean).join(' ');
  return query
    ? `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`
    : undefined;
}
