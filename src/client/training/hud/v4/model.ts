import type { HudV3Layout } from '../v3/model';

/** The layouts the new HUD draws so far; every other one stays with HUD v3. */
export type HudV4Layout = Extract<HudV3Layout, 'classic' | 'portrait'>;

export function isV4Layout(layout: HudV3Layout): layout is HudV4Layout {
  return layout === 'classic' || layout === 'portrait';
}

/** What is behind the HUD: it decides how much of it may show through the tiles. */
export type Backdrop = 'neon-tunnel' | 'road' | 'scenes' | 'desert' | 'youtube';

/**
 * Tile opacity in %, from the mock-up's contrast test: the brighter the scene, the less of it
 * shows through.
 */
const TILE_OPACITY: Record<Backdrop, number> = {
  'neon-tunnel': 60,
  road: 75,
  scenes: 80,
  desert: 85,
  youtube: 85,
};

export const tileOpacity = (backdrop: Backdrop): number => TILE_OPACITY[backdrop];

/** A scene bright enough to need a dark strip behind the bare texts and the block axis. */
export const isBright = (backdrop: Backdrop): boolean => backdrop !== 'neon-tunnel';

/** Zone colours too dark for text on navy, with the lighter shade used for the numbers. */
const TEXT_SHADE: Record<string, string> = { '#2f6bff': '#8fb0ff', '#ff4d4d': '#ff8078' };

/** A zone colour as text on the dark tiles. */
export const zoneText = (color: string): string => TEXT_SHADE[color.toLowerCase()] ?? color;

/** Rpm from the target to the end of the dial's scale. */
export const DIAL_SPAN_RPM = 25;
/** Degrees from the target (12 o'clock) to the end of the scale, each way. */
const DIAL_SPAN_DEG = 135;

/** Where a cadence sits on the dial, in SVG degrees: the target is always at 12 o'clock (-90). */
export function dialAngle(rpm: number, target: number): number {
  const share = Math.min(1, Math.max(-1, (rpm - target) / DIAL_SPAN_RPM));
  return -90 + share * DIAL_SPAN_DEG;
}

/** A point of the 100 x 100 dial. */
export function dialPoint(radius: number, deg: number): string {
  const a = (deg * Math.PI) / 180;
  return `${(50 + radius * Math.cos(a)).toFixed(2)} ${(50 + radius * Math.sin(a)).toFixed(2)}`;
}

export type OffTarget = 'low' | 'high' | null;

/** Which side of its target band a reading is on; null on target, without a reading or a band. */
export function offTarget(
  value: number | null | undefined,
  band: { low: number; high: number } | undefined,
): OffTarget {
  if (value === null || value === undefined || !band) return null;
  if (value < band.low) return 'low';
  return value > band.high ? 'high' : null;
}

/** Columns of the riders list: a tall phone has the width for two from the fourth rider on. */
export function riderColumns(riders: number, layout: HudV4Layout): 1 | 2 {
  return layout === 'portrait' && riders > 3 ? 2 : 1;
}
