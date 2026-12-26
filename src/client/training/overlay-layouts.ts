import type { SessionConfig } from '../../domain/settings';

type Background = SessionConfig['background'];
type Hud = SessionConfig['hud'];

/**
 * Stored overlay ids. 'immersive' (Corners) and 'tunnelTime' (Minimal) are no longer offered
 * (HUD v3): a stored one opens the background's default layout.
 */
export type OverlayHudId = 'immersive' | 'column' | 'cockpit' | 'tunnelTime' | 'focus' | 'bottom';

/** 'classic' is the tiled screen (Klasyczny); since HUD v3 it works on every background. */
export type LayoutKind = 'classic' | OverlayHudId;

/**
 * What a phone in landscape and a PC offer (HUD v3). Focus is a layout again (review v3): one big
 * tile for a group riding to a big screen.
 */
const CHOICES: readonly LayoutKind[] = ['classic', 'cockpit', 'column', 'focus'];

/**
 * Experimental layouts (H1): offered in the layout choice, left out of the H cycle so a ride's
 * usual layouts stay one key press apart.
 */
const EXPERIMENTAL: readonly LayoutKind[] = ['bottom'];

/** Minimal had no room for the riders panel; Focus is one tile for the whole room. */
const WITHOUT_RIDERS: readonly LayoutKind[] = ['tunnelTime', 'focus'];

export function supportsRiders(kind: LayoutKind): boolean {
  return !WITHOUT_RIDERS.includes(kind);
}

/** How a phone is held; undefined on anything bigger. */
export type PhoneShape = 'portrait' | 'landscape';

/**
 * The layout a ride opens with when nothing else was chosen (owner review 28.11):
 * Basic → Klasyczny, World → Kokpit (the perspective meets in the middle), Experience → Kokpit,
 * YouTube → Kolumna (the video keeps the middle). `group`: two riders or more with the new HUD,
 * who ride in Kokpit on Basic too (owner, H28). On a `phone` the World and an Experience open where
 * the world shows best (owner, 26.12): Top bar ('focus') upright, Column sideways.
 */
export function defaultLayout(
  background: Background,
  experience = false,
  group = false,
  phone?: PhoneShape,
): LayoutKind {
  if (phone && (experience || background === 'world')) {
    return phone === 'portrait' ? 'focus' : 'column';
  }
  if (experience || (group && background === 'basic')) return 'cockpit';
  if (background === 'youtube') return 'column';
  if (background === 'world') return 'cockpit';
  return 'classic';
}

/** The layout for a stored id on a background. */
export function layoutKindOf(
  hud: Hud,
  background: Background,
  experience = false,
  group = false,
): LayoutKind {
  if (hud === 'classic') return 'classic';
  if (hud === 'cockpit' || hud === 'column' || hud === 'focus' || hud === 'bottom') return hud;
  // Solo / Players are how Basic has always stored its tiles; on any other background (and for an
  // Experience) they are the untouched default, so the background picks.
  if ((hud === 'solo' || hud === 'players') && plainTilesOf(background, experience, group)) {
    return 'classic';
  }
  return defaultLayout(background, experience, group);
}

/**
 * The layout the rider picked, or undefined when the World or an Experience should open with its
 * default, which on a phone follows the way it is held. Solo / players say "nothing picked" there;
 * so does a Cockpit without `hudPicked`, which older versions stored for the untouched default.
 */
export function pickedLayout(
  config: Pick<SessionConfig, 'hud' | 'hudPicked'>,
  background: Background,
  experience = false,
  group = false,
): LayoutKind | undefined {
  const { hud, hudPicked } = config;
  const untouched =
    hud === 'solo' ||
    hud === 'players' ||
    hud === 'immersive' ||
    hud === 'tunnelTime' ||
    (hud === 'cockpit' && !hudPicked);
  if (untouched && (experience || background === 'world')) return undefined;
  return layoutKindOf(hud, background, experience, group);
}

/** Stored next to a picked layout: tells a picked Cockpit from an old stored default. */
export function pickMark(hud: Hud): Pick<SessionConfig, 'hudPicked'> {
  return { hudPicked: hud === 'cockpit' ? true : undefined };
}

/** Layouts the rider may pick (and H cycles through); the same on every background. */
export function layoutChoices(background?: Background, experience = false): readonly LayoutKind[] {
  // The arguments stay for the callers: the list used to depend on them and may again (R10).
  void background;
  void experience;
  return [...CHOICES, ...EXPERIMENTAL];
}

/** The next layout (H); one that is not offered falls back to the first. */
export function nextLayout(
  current: LayoutKind,
  background: Background,
  experience = false,
): LayoutKind {
  const list = layoutChoices(background, experience).filter((k) => !EXPERIMENTAL.includes(k));
  const i = list.indexOf(current);
  return list[(i + 1) % list.length] ?? 'classic';
}

/**
 * The stored layout id for what is on screen. Classic on Basic keeps its old ids (solo / players
 * also say whether the riders panel is on); anywhere else it is stored as 'classic', since solo /
 * players there read back as the background's default.
 */
export function storedHud(kind: LayoutKind, ridersShown: boolean, plainTiles = true): Hud {
  if (kind === 'classic') {
    if (!plainTiles) return 'classic';
    return ridersShown ? 'players' : 'solo';
  }
  return kind;
}

/**
 * Whether Classic is stored as solo / players: a Basic background outside an Experience. For a
 * `group` of the new HUD those ids are the untouched default (Kokpit), so Classic is said outright.
 */
export function plainTilesOf(background: Background, experience = false, group = false): boolean {
  return background === 'basic' && !experience && !group;
}
