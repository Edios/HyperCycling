import type { LayoutKind } from '../../overlay-layouts';
import { hudLayoutFor, type HudV3Layout } from '../v3/model';

export type HudV4Layout = HudV3Layout;

/**
 * What the new HUD draws for a chosen layout. Upright there is room for Klasyczny (`portrait`),
 * Focus and Pasek; Kokpit and Kolumna need the width and become Klasyczny.
 */
export function v4LayoutFor(kind: LayoutKind, upright: boolean): HudV4Layout {
  return hudLayoutFor(kind, upright && kind !== 'focus' && kind !== 'bottom');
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

/** From this many riders on there is no width for long names. */
const SHORT_NAMES_FROM = 11;
const LONG_NAME = 10;

/**
 * The names as the riders list writes them. In a big group a long name keeps its first word and the
 * initials of the others ("Aleksandra Kowalska" is "Aleksandra K."), unless two riders would then
 * read the same.
 */
export function riderLabels(names: readonly string[]): string[] {
  if (names.length < SHORT_NAMES_FROM) return [...names];
  const short = names.map((name) => {
    const [first = '', ...rest] = name.trim().split(/[\s-]+/);
    if (name.length <= LONG_NAME || rest.length === 0) return name;
    return [first, ...rest.map((w) => (/^\d/.test(w) ? w : `${[...w][0]}.`))].join(' ');
  });
  return short.map((label, i) =>
    short.some((other, j) => j !== i && other === label) ? names[i]! : label,
  );
}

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

/**
 * Columns of the riders list, for 2 to 16: one ladder of names up to five where the list may be as
 * tall as the screen, two from the sixth rider on, or from the fourth where it is lower; a wide row
 * under Focus and over Pasek.
 */
export function riderColumns(riders: number, layout: HudV4Layout, upright = false): number {
  if (upright || layout === 'portrait' || layout === 'cockpit') return riders > 3 ? 2 : 1;
  if (layout === 'classic' || layout === 'column') return riders > 5 ? 2 : 1;
  return riders > 10 ? 6 : Math.min(5, Math.ceil(riders / (riders > 5 ? 2 : 1)));
}

/**
 * The dial numbers are a synthetic italic (there is no italic face), so their ink stands right of
 * the box that is centred in the ring, by a different amount for each digit at either end. These
 * are those ends in em, measured on screen in Barlow Condensed 800 against "0"; a dash is last.
 */
const INK_LEFT = [0, 0.104, -0.037, -0.003, -0.026, 0.005, 0.004, 0.036, 0.005, 0, -0.046];
const INK_RIGHT = [0, -0.041, -0.001, 0.033, -0.024, 0.036, -0.003, 0.041, -0.001, -0.008, 0.013];
/** The slant alone: how far right the ink of "0" stands. */
const INK_SLANT = 0.0875;

/** How far left, in em, a dial's number moves so that its ink is in the middle of the ring. */
export function inkShift(value: string): number {
  const at = (table: number[], char = ''): number => table[/\d/.test(char) ? Number(char) : 10]!;
  return INK_SLANT + (at(INK_LEFT, value[0]) + at(INK_RIGHT, value.at(-1))) / 2;
}
