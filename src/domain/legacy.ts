/**
 * Every old name that stored data and export files may still carry. Nothing writes these any more;
 * they are read and renamed so that saved data keeps loading. Remove an entry only when data that
 * old no longer has to open.
 *
 * - World background: `background: 'hyperride'` (settings, saved rides, session logs, exports).
 * - World preferences: settings keys `hyperrideQuality` and `hyperrideWorld`.
 * - World quality: High was the default and was stored with every other setting, so a High nobody
 *   picked (`worldQualityPicked`) reads as Automatic, which starts High and only lowers a slow ride.
 * - App id in export files and the client database name: `spinning-tutor` (below).
 * - Browser storage keys under `spinning-tutor.` (see client/data/storage-compat.ts).
 */

/** Pre-rebrand app id, still accepted on import. */
export const LEGACY_APP_ID = 'spinning-tutor';
/**
 * The IndexedDB database of every existing browser profile. It is deliberately not renamed:
 * IndexedDB has no rename, and copying a database risks losing the rider's data.
 */
export const DB_NAME = 'spinning-tutor';

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Moves `from` to `to`; a value already under the new name wins. */
function renameKey(o: Obj, from: string, to: string): Obj {
  if (!(from in o)) return o;
  const { [from]: old, ...rest } = o;
  return rest[to] === undefined ? { ...rest, [to]: old } : rest;
}

/** A session config (also a ride memory). Anything else is returned as it is. */
export function upgradeSessionConfig(v: unknown): unknown {
  return isObj(v) && v['background'] === 'hyperride' ? { ...v, background: 'world' } : v;
}

/** A stored or exported settings object. */
export function upgradeSettings(v: unknown): unknown {
  if (!isObj(v)) return v;
  let s = renameKey(v, 'hyperrideQuality', 'worldQuality');
  s = renameKey(s, 'hyperrideWorld', 'worldScene');
  if (s['worldQuality'] === 'high' && s['worldQualityPicked'] !== true) {
    s = { ...s, worldQuality: 'auto' };
  }
  if (s['lastSession'] !== undefined) {
    s = { ...s, lastSession: upgradeSessionConfig(s['lastSession']) };
  }
  const memory = s['rideMemory'];
  if (isObj(memory)) {
    const rideMemory = Object.fromEntries(
      Object.entries(memory).map(([bike, ride]) => [bike, upgradeSessionConfig(ride)]),
    );
    s = { ...s, rideMemory };
  }
  return s;
}

/** A record that carries a session config: a session log, the saved ride, the last result. */
export function upgradeWithConfig(v: unknown): unknown {
  return isObj(v) && v['config'] !== undefined
    ? { ...v, config: upgradeSessionConfig(v['config']) }
    : v;
}
