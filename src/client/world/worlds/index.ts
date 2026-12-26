import type { WorldRenderer } from '../world';

/**
 * World registry. Each world is a lazily loaded module implementing WorldRenderer, so three.js
 * (and the world itself) is fetched only when a World session starts. Add new worlds here.
 */
export const WORLDS = {
  'neon-tunnel': async (): Promise<WorldRenderer> =>
    (await import('./neon-tunnel')).createNeonTunnel(),
  road: async (): Promise<WorldRenderer> => (await import('./road')).createRoad(),
  scenes: async (): Promise<WorldRenderer> => (await import('./scenes')).createScenes(),
  // the Desert Experience's own world (not offered in the settings)
  desert: async (): Promise<WorldRenderer> => (await import('./desert')).createDesert(),
} satisfies Record<string, () => Promise<WorldRenderer>>;

export type WorldId = keyof typeof WORLDS;
/** Worlds with a Cinematic (`cinema`) level; the others stop at `high`. */
export const CINEMA_WORLDS: readonly WorldId[] = ['desert', 'scenes'];
export const DEFAULT_WORLD: WorldId = 'neon-tunnel';
