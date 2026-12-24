import type { BikeKind } from '../../domain/bike';
import type { RideMemories, RideMemory, SessionConfig, Settings } from '../../domain/settings';
import { didSettingsLoadFail, getSettingsSnapshot, updateSettings } from '../data/useSettings';

/** A profile that never rode: the most comfortable ride (music plays when the workout has it). */
export const FACTORY_SESSION: SessionConfig = {
  background: 'basic',
  hud: 'solo',
  showRiders: true,
  playerIds: [],
  music: true,
};

/** What this bike rode last, else the default ride from Settings or older saved data. */
export function rememberedRide(
  settings: Pick<Settings, 'rideMemory' | 'lastSession'>,
  bike: BikeKind,
): RideMemory | undefined {
  return settings.rideMemory?.[bike] ?? settings.lastSession;
}

/** The ride without the per-ride extras, as `lastSession` stores it. */
export function asSessionConfig(ride: RideMemory): SessionConfig {
  const config = { ...ride };
  delete config.sounds;
  delete config.coach;
  delete config.world;
  return config;
}

/** Every memory changed by `edit` (a default changed in Settings, a link forgotten). */
export function editMemories(
  memories: RideMemories | undefined,
  edit: (ride: RideMemory) => void,
): RideMemories | undefined {
  if (!memories) return undefined;
  const out: RideMemories = {};
  for (const [bike, ride] of Object.entries(memories) as [BikeKind, RideMemory | undefined][]) {
    if (!ride) continue;
    const copy = { ...ride };
    edit(copy);
    out[bike] = copy;
  }
  return out;
}

/**
 * Keeps a choice made during a ride for that bike's next ride. Only a bike that already has a
 * memory (written at Start) is updated. Never throws and is never awaited: a ride goes on.
 */
export function rememberInRide(bike: BikeKind | undefined, patch: Partial<RideMemory>): void {
  if (!bike || didSettingsLoadFail()) return;
  const memories = getSettingsSnapshot().rideMemory;
  const ride = memories?.[bike];
  if (!ride) return;
  updateSettings({ rideMemory: { ...memories, [bike]: { ...ride, ...patch } } }).catch((err) =>
    console.warn('Saving the ride choice failed', err),
  );
}
