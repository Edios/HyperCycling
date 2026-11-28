import { ICON_GLYPHS, ICON_STROKE } from '../ui/Icon';
import type { Mode } from './palette';

// Plan, Freestyle and Experience share their glyphs with the tab icons (one icon set, ui/Icon).
const GLYPH: Record<Mode, string> = {
  plan: ICON_GLYPHS.plan,
  free: ICON_GLYPHS.freestyle,
  world: ICON_GLYPHS.experience,
  coach: 'M5 6h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-6l-4 3.5V17H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z',
};

/** Mode glyph; takes its colour from currentColor (the mode accent). Decorative. */
export function ModeIcon({
  mode,
  size = 18,
  glyph,
}: {
  mode: Mode;
  size?: number;
  /** Optional SVG path overriding the mode's own glyph. */
  glyph?: string;
}) {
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
      aria-hidden="true"
      focusable="false"
    >
      <path d={glyph ?? GLYPH[mode]} />
    </svg>
  );
}
