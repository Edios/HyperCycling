import { describe, expect, it } from 'vitest';
import type { SessionConfig } from '../../domain/settings';
import { withLiveChoice, youtubeUrlFor } from './quick-settings';

// The layout list, the defaults per background and the stored ids: overlay-layouts.test.ts.

const base: SessionConfig = { background: 'basic', hud: 'solo', playerIds: ['p1'], music: true };

describe('youtubeUrlFor', () => {
  it('prefers the session link, then the latest recent one', () => {
    expect(youtubeUrlFor('a', ['b'])).toBe('a');
    expect(youtubeUrlFor(undefined, ['b', 'c'])).toBe('b');
    expect(youtubeUrlFor(undefined, [])).toBeUndefined();
  });
});

describe('withLiveChoice', () => {
  it('keeps riders and music, swaps background and layout', () => {
    expect(withLiveChoice(base, 'hyperride', 'cockpit', undefined)).toEqual({
      ...base,
      background: 'hyperride',
      hud: 'cockpit',
    });
  });
  it('carries the link only for YouTube', () => {
    const yt = withLiveChoice(base, 'youtube', 'immersive', 'https://youtu.be/x');
    expect(yt.youtubeUrl).toBe('https://youtu.be/x');
    expect(withLiveChoice(yt, 'basic', 'solo', 'https://youtu.be/x')).not.toHaveProperty(
      'youtubeUrl',
    );
  });
});
