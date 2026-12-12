import { musicPlayerShown } from '../../domain/settings';
import { useSettings } from '../data/useSettings';
import { useMediaQuery } from '../training/useMediaQuery';

/**
 * A phone or a tablet: a touch screen as the main pointer, a small window (a phone in either
 * orientation), or a window held upright no wider than a tablet - the same screens that get the
 * portrait HUD, where the player would take a third of the width (owner: "on a tablet as on a
 * phone, no player by default"). Simple on purpose: it only decides a default.
 */
export const MOBILE_QUERY =
  '(pointer: coarse), (max-width: 760px), (max-height: 500px), (orientation: portrait) and (max-width: 1100px)';

/** Whether the music player is shown on this device (see `musicPlayerShown`). */
export function useMusicPlayerShown(): boolean {
  const { settings } = useSettings();
  const mobile = useMediaQuery(MOBILE_QUERY);
  return musicPlayerShown(settings, mobile);
}
