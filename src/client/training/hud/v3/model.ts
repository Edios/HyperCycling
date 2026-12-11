import type { HrZone } from '../../../../domain/hr-zones';
import type { Player } from '../../../../domain/player';
import type { LayoutKind } from '../../overlay-layouts';

/**
 * HUD v3 layouts (owner review 28.11, "Widok treningu"): a phone in portrait has one layout and
 * no choice; a phone in landscape and a PC have Klasyczny, Kokpit and Kolumna.
 */
export type HudV3Layout = 'portrait' | 'classic' | 'cockpit' | 'column' | 'focus' | 'bottom';

/** What is drawn for a chosen layout. Stored layouts that v3 no longer offers fall back to Classic. */
export function hudLayoutFor(kind: LayoutKind, portraitPhone: boolean): HudV3Layout {
  if (portraitPhone) return 'portrait';
  if (kind === 'cockpit' || kind === 'column' || kind === 'focus' || kind === 'bottom') return kind;
  return 'classic';
}

/** The riders zone is for group rides only: at least two riders on screen. */
export function isGroupRide(players: readonly Player[], ridersShown: boolean): boolean {
  return ridersShown && players.length > 1;
}

export type ValueState = 'ok' | 'near' | 'off';

/**
 * How far a live value is from its target range: inside it, a little out (up to 60 % of the
 * range's width past an edge) or well off. Null without a value or a range.
 */
export function rangeState(
  value: number | null | undefined,
  band: { low: number; high: number } | undefined,
): ValueState | null {
  if (value === null || value === undefined || !Number.isFinite(value) || !band) return null;
  const width = Math.max(1, band.high - band.low);
  const out = value < band.low ? band.low - value : value > band.high ? value - band.high : 0;
  if (out === 0) return 'ok';
  return out <= width * 0.6 ? 'near' : 'off';
}

/** The five HR zone cells; the current one is lit (none without a reading). */
export function hrZoneCells(zone: HrZone | null): { zone: HrZone; lit: boolean }[] {
  return ([1, 2, 3, 4, 5] as const).map((z) => ({ zone: z, lit: z === zone }));
}

/** Number of dashes on the block rail: denser in portrait, where the panel is full width. */
export function railDashes(layout: HudV3Layout): number {
  return layout === 'portrait' ? 20 : 16;
}

/** Dashes still to ride (lit) out of `count`, from the share of the block that is left. */
export function litDashes(remainingSec: number, durationSec: number, count: number): number {
  if (!(durationSec > 0) || !Number.isFinite(remainingSec)) return 0;
  const share = Math.min(1, Math.max(0, remainingSec / durationSec));
  return Math.round(share * count);
}
