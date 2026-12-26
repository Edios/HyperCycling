import type { PhoneShape } from './overlay-layouts';
import { PHONE_QUERY } from './solo';
import { useMediaQuery } from './useMediaQuery';

/** How the phone is held right now; undefined when this is not a phone. */
export function usePhoneShape(): PhoneShape | undefined {
  const phone = useMediaQuery(PHONE_QUERY);
  const portrait = useMediaQuery('(orientation: portrait)');
  if (!phone) return undefined;
  return portrait ? 'portrait' : 'landscape';
}
