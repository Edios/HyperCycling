/**
 * The app's one icon set: outline, 24x24 grid, 1.9 stroke, round caps and joins, currentColor.
 * Every icon in the UI comes from here (ModeIcon reuses the mode glyphs). Decorative unless a
 * `label` is given.
 *
 * Ride metrics: power = `bolt`, cadence = `cadence` (chainring with crank), heart rate = `heart`.
 */

/** One stroke of a glyph that needs its own dash, width or cap (the chainring teeth). */
interface GlyphPart {
  readonly d: string;
  readonly dash?: string;
  readonly width?: number;
  readonly cap?: 'butt' | 'round';
}

/** A single path, or several parts drawn in order. */
export type Glyph = string | readonly GlyphPart[];

/** Default stroke width of the set. */
export const ICON_STROKE = 1.9;

/**
 * A cog with real, blocky teeth (the earlier gear read as a sun or "brightness"): `teeth` flat
 * teeth between radius 7.9 and 10.6 around (12, 12), plus the hub.
 */
export function cogPath(teeth = 8): string {
  const pt = (radius: number, deg: number): string => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `${(12 + radius * Math.cos(a)).toFixed(2)} ${(12 + radius * Math.sin(a)).toFixed(2)}`;
  };
  const points: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = (i * 360) / teeth;
    points.push(pt(7.9, a - 14), pt(10.6, a - 9), pt(10.6, a + 9), pt(7.9, a + 14));
  }
  return `M${points.join('L')}ZM15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0z`;
}

const PATHS = {
  settings: cogPath(),
  // The three bikes: an exercise bike, the same with a power bolt (and the trainer below).
  bike: 'M6 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8M6 17l5-8h6M11 9l3 11M9 5h4M14 20h6M8 21h12M17 9l1-4h2',
  bikePower: [
    { d: 'M5 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6M5 18l4-7h3M9 11l3 10M8 8h2M11 21h9' },
    { d: 'M18.5 2.5L14 10h3l-1 5 5.5-7.5h-3.2z' },
  ],
  copy: 'M9 9h10v10H9zM5 15V5h10',
  trash: 'M5 7h14M9 7V5h6v2M7 7l1 12h8l1-12',
  edit: 'M4 20l4-1 11-11-3-3L5 16z',
  players:
    'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M17.5 11.5a2.5 2.5 0 1 0 0-5M17 14c2.5 0 4 1.5 4.5 5',
  prev: 'M6 5v14M18 5L9 12l9 7z',
  next: 'M18 5v14M6 5l9 7-9 7z',
  stop: 'M6 6h12v12H6z',
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M8 5v14M16 5v14',
  volume: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  mute: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM16 9.5l5 5M21 9.5l-5 5',
  fullscreen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  /** Block axis, the whole ride: a floor with bars all along it (A7). */
  axisFixed: 'M3 19h18M5 19v-5M9 19V9M13 19v-7M17 19V7M21 19v-4',
  /** Block axis following the ride: the floor with an arrow moving along it (A7). */
  axisFollow: 'M3 19h18M4 12h12M13 9l3 3-3 3M20 8v8',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6L6 18',
  music:
    'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  warning: 'M12 4L2.5 20h19zM12 10v4.5M12 17.2v.1',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  undo: 'M9 6L4 11l5 5M4 11h10a6 6 0 0 1 0 12',
  redo: 'M15 6l5 5-5 5M20 11H10a6 6 0 0 0 0 12',
  trendUp: 'M4 17l6-6 4 4 6-8M15 7h5v5',
  trendDown: 'M4 7l6 6 4-4 6 8M15 17h5v-5',
  steady: 'M4 12h16',
  repeat: 'M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4',
  ramp: 'M4 19L20 5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14',
  chevron: 'M6 9l6 6 6-6',
  back: 'M15 5l-7 7 7 7',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.4 9.6a2.7 2.7 0 1 1 3.9 2.4c-.8.5-1.3 1-1.3 1.9M12 17.1v.1',
  layout:
    'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM3 11h18M12 11v10',
  // Heart outline (heart rate strap).
  heart: 'M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z',
  // Smart trainer: rear wheel on a stand with the frame stub and the floor.
  trainer:
    'M8.5 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM8.5 12l5-6h4.5M13.5 6l3 6H8.5M5 20h14M12.5 16l1.5 4M5.5 16L4 20',
  bluetooth: 'M7 7.5l10 9-5 4.5V3l5 4.5-10 9',
  // Lightning bolt: smart trainer mode (ERG).
  bolt: 'M13 3L5 13.5h6L10 21l8-10.5h-6z',
  // Clock face with two hands: block time and lengths in the ride HUD.
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V12l3 2',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  // Calendar page with two rings.
  plan: 'M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM4 10h16M9 3v4M15 3v4',
  // Three lines of uneven length: ride as you like.
  freestyle: 'M4 6h16M4 12h16M4 18h10',
  experience: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z',
  // Pencil with the ferrule line (the Editor tab; `edit` stays the small inline action).
  editor: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6',
  // Chainring (teeth = a thick dashed ring), the spider and the crank arm with its pedal.
  cadence: [
    { d: 'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0z', dash: '2.2 1.47', width: 2.6, cap: 'butt' },
    { d: 'M13.7 10.5a3.2 3.2 0 1 1-6.4 0 3.2 3.2 0 0 1 6.4 0zM10.5 10.5l7.5 7.5M15.5 20.5h5' },
  ],
} as const satisfies Record<string, Glyph>;

export type IconName = keyof typeof PATHS;

/** Every glyph by name (read-only; for tests and for ModeIcon). */
export const ICON_GLYPHS = PATHS;

/** Icons of the six main tabs plus the top bar, in menu order. */
export const NAV_ICONS = {
  home: 'home',
  plan: 'plan',
  freestyle: 'freestyle',
  experience: 'experience',
  music: 'music',
  editor: 'editor',
  profile: 'profile',
  settings: 'settings',
} as const satisfies Record<string, IconName>;

/** Icons of the live ride metrics. */
export const METRIC_ICONS = {
  power: 'bolt',
  cadence: 'cadence',
  heartRate: 'heart',
} as const satisfies Record<string, IconName>;

export function Icon({
  name,
  size = 18,
  label,
  motion = false,
}: {
  name: IconName;
  /** Pixels, or a CSS length such as `1em` to follow the font size of the parent. */
  size?: number | string;
  /** Accessible name; omit for decorative icons (they are then aria-hidden). */
  label?: string;
  /** Draws every stroke as its own path, so `icon-motion.module.css` can move them one by one. */
  motion?: boolean;
}) {
  const parts = glyphParts(PATHS[name]);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={ICON_STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      data-motion={motion ? name : undefined}
      style={{ flex: 'none', verticalAlign: '-0.15em' }}
    >
      {(motion ? parts.flatMap(strokes) : parts).map((p) => (
        <path
          key={p.d}
          d={p.d}
          strokeDasharray={p.dash}
          strokeWidth={p.width}
          strokeLinecap={p.cap}
        />
      ))}
    </svg>
  );
}

function glyphParts(glyph: Glyph): readonly GlyphPart[] {
  return typeof glyph === 'string' ? [{ d: glyph }] : glyph;
}

/** The part cut at every absolute move: the same drawing, one path per stroke. */
function strokes(part: GlyphPart): GlyphPart[] {
  return part.d.split(/(?=M)/).map((d) => ({ ...part, d }));
}
