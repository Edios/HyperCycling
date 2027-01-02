import { DEFAULT_EFFORT_TABLE, effortToFtpPct, type EffortTable } from './effort';
import type { Block, Intensity, Workout } from './workout';

/** What a role is read from: also a part of a workout. */
type RoleWorkout = Pick<Workout, 'blocks' | 'scaling'>;

const pctOf = (i: Intensity, table: EffortTable): number =>
  i.ftpPct ?? effortToFtpPct(i.effort ?? 5, table);

/** A last block that winds down: the marked one, a falling ramp or an easy steady ride. */
export function isCooldown(w: RoleWorkout, b: Block | undefined, table: EffortTable): boolean {
  if (!b || b.kind === 'repeat' || b !== w.blocks.at(-1)) return false;
  if (w.scaling?.cooldownBlockId === b.id) return true;
  if (b.kind === 'ramp') return pctOf(b.from, table) > pctOf(b.to, table);
  // One easy block alone is a ride, not its end.
  return w.blocks.length > 1 && pctOf(b.intensity, table) <= 62;
}

/** A first block that builds up: the marked one or a rising ramp. */
function isWarmup(w: RoleWorkout, b: Block, table: EffortTable): boolean {
  if (b.kind === 'repeat' || b !== w.blocks[0]) return false;
  if (w.scaling?.warmupBlockId === b.id) return true;
  return b.kind === 'ramp' && pctOf(b.from, table) < pctOf(b.to, table);
}

export type BlockRole = 'warmup' | 'cooldown' | undefined;

/** What a top-level block is for, read from its place and shape (nothing is stored). */
export function blockRole(
  w: RoleWorkout,
  b: Block,
  table: EffortTable = DEFAULT_EFFORT_TABLE,
): BlockRole {
  if (isWarmup(w, b, table)) return 'warmup';
  return isCooldown(w, b, table) ? 'cooldown' : undefined;
}
