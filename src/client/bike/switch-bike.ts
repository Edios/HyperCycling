import { bikeOf, bikeSettings, type BikeKind } from '../../domain/bike';
import type { Settings } from '../../domain/settings';
import { updateSettings } from '../data/useSettings';

/**
 * Stores another bike, the whole bike at once (never a loose watts switch). Returns how to undo
 * it (for a plan save that fails after it), or undefined when the bike was already that kind.
 */
export async function switchBike(
  settings: Pick<Settings, 'resistanceMode' | 'equipment'>,
  kind: BikeKind,
): Promise<(() => Promise<void>) | undefined> {
  if (bikeOf(settings) === kind) return undefined;
  const before = { resistanceMode: settings.resistanceMode, equipment: settings.equipment };
  await updateSettings(bikeSettings(kind, settings.equipment, settings.equipment.showsCadence));
  return () => updateSettings(before);
}
