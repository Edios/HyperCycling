import { effortToFtpPct } from './effort';
import type { Block, Intensity, Workout } from './workout';

/** What a role is read from: also a part of a workout. */
type RoleWorkout = Pick<Workout, 'blocks' | 'scaling'>;

const pctOf = (i: Intensity): number => i.ftpPct ?? effortToFtpPct(i.effort ?? 5);

/** A last block that winds down: the marked one, a falling ramp or an easy steady ride. */
export function isCooldown(w: RoleWorkout, b: Block | undefined): boolean {
  if (!b || b.kind === 'repeat' || w.blocks.length < 2 || b !== w.blocks.at(-1)) return false;
  if (w.scaling?.cooldownBlockId === b.id) return true;
  return b.kind === 'ramp' ? pctOf(b.from) > pctOf(b.to) : pctOf(b.intensity) <= 62;
}

/** A first block that builds up: the marked one or a rising ramp. */
function isWarmup(w: RoleWorkout, b: Block): boolean {
  if (b.kind === 'repeat' || b !== w.blocks[0]) return false;
  return w.scaling?.warmupBlockId === b.id || (b.kind === 'ramp' && pctOf(b.from) < pctOf(b.to));
}

export type BlockRole = 'warmup' | 'cooldown' | undefined;

/** What a top-level block is for, read from its place and shape (nothing is stored). */
export function blockRole(w: RoleWorkout, b: Block): BlockRole {
  if (isWarmup(w, b)) return 'warmup';
  return isCooldown(w, b) ? 'cooldown' : undefined;
}
