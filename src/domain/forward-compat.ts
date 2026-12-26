/**
 * Names that the next version writes for data this version already knows. They are read and mapped
 * back to the names used here, so a rollback to this version keeps the rider's data. Nothing in
 * this version writes them. Delete this file together with the rename it prepares for.
 *
 * - World background: 'world' (here 'hyperride') in settings, ride memories, session logs, the
 *   saved ride and exports.
 * - Settings keys `worldQuality` and `worldScene` (here `hyperrideQuality` and `hyperrideWorld`).
 */
type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A value under the newer name wins: the newer version wrote it last. */
function renameKey(o: Obj, from: string, to: string): Obj {
  if (!(from in o)) return o;
  const { [from]: value, ...rest } = o;
  return value === undefined ? rest : { ...rest, [to]: value };
}

/** A session config or a ride memory; anything else is returned as it is. */
export function acceptNewSessionConfig(v: unknown): unknown {
  return isObj(v) && v['background'] === 'world' ? { ...v, background: 'hyperride' } : v;
}

/** A stored or exported settings object. */
export function acceptNewSettings(v: unknown): unknown {
  if (!isObj(v)) return v;
  let s = renameKey(v, 'worldQuality', 'hyperrideQuality');
  s = renameKey(s, 'worldScene', 'hyperrideWorld');
  if (isObj(s['lastSession'])) {
    s = { ...s, lastSession: acceptNewSessionConfig(s['lastSession']) };
  }
  const memory = s['rideMemory'];
  if (isObj(memory)) {
    const rideMemory = Object.fromEntries(
      Object.entries(memory).map(([bike, ride]) => [bike, acceptNewSessionConfig(ride)]),
    );
    s = { ...s, rideMemory };
  }
  return s;
}

/** A record that carries a session config: a session log, the saved ride, the last result. */
export function acceptNewWithConfig(v: unknown): unknown {
  return isObj(v) && isObj(v['config']) ? { ...v, config: acceptNewSessionConfig(v['config']) } : v;
}
