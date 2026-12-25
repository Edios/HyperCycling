import type { MessageKey } from '../i18n';
import { DUET_HUD_OPTIONS } from './hud/v4/options';

/**
 * A phone: a touch screen the size of a phone, either way round. The owner rides a group only on
 * a big screen (laptop, TV) and alone on a phone (review v3, 29.11.2026); a narrow laptop window
 * is not a phone, so the room keeps its group ride there.
 */
export const PHONE_QUERY =
  '(pointer: coarse) and (max-width: 760px), (pointer: coarse) and (max-height: 500px)';

/** Why a ride is for one rider: a phone, or a smart trainer (always ridden alone at home). */
export type SoloReason = 'phone' | 'trainer';

/**
 * Whether a phone is ridden alone: always, except with the new HUD, whose phone layout has a place
 * for the riders (open question P5, see `hud/v4/options.ts`).
 */
export function phoneRidesAlone(newHud: boolean): boolean {
  return !(newHud && DUET_HUD_OPTIONS.phoneGroup);
}

export function soloReason(phone: boolean, trainer: boolean): SoloReason | null {
  if (phone) return 'phone';
  if (trainer) return 'trainer';
  return null;
}

/** Who rides: one rider (the first picked) when the ride is solo, else everyone picked. */
export function soloRiders(selected: readonly string[], solo: SoloReason | null): string[] {
  return solo ? selected.slice(0, 1) : [...selected];
}

/** The note under the riders and in the ride's menu: why there is no group here. */
export const SOLO_HINT: Record<SoloReason, MessageKey> = {
  phone: 'setup.ridersHint.phone',
  trainer: 'setup.ridersHint.trainer',
};
