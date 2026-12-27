import { DEFAULT_PLAN_SETTINGS, type PlanSettings, type PlanSlot } from '../../domain/plan';
import type { Player } from '../../domain/player';
import { scaleForPlan } from '../../domain/scale';
import type { Segment } from '../../domain/segments';
import type { BikeKind } from '../../domain/bike';
import type { SessionConfig, Settings, WorldSettingId } from '../../domain/settings';
import type { Workout } from '../../domain/workout';
import type { MessageKey } from '../i18n';
import {
  defaultLayout,
  layoutChoices,
  pickedLayout,
  plainTilesOf,
  storedHud,
  supportsRiders,
  type LayoutKind,
  type PhoneShape,
} from '../training/overlay-layouts';
import type { SessionOptions, SessionRuntime } from '../training/session-store';
import { parseYoutubeUrl } from '../youtube/parseYoutubeUrl';
import { rememberedRide } from './ride-memory';

export const MAX_SESSION_PLAYERS = 10;

/** Stored FTP of a rider added without one (a bike that shows no watts never asks for it). */
export const DEFAULT_PLAYER_FTP = 200;

export type Background = SessionConfig['background'];
export type Hud = SessionConfig['hud'];

export const RECENT_YOUTUBE_MAX = 10;

/** Backgrounds the player can pick. */
export const ENABLED_BACKGROUNDS: readonly Background[] = ['basic', 'world', 'youtube'];

/** The link first, then the older ones without a repeat, at most ten. */
export function addRecentYoutubeUrl(recent: readonly string[], url: string): string[] {
  return [url, ...recent.filter((u) => u !== url)].slice(0, RECENT_YOUTUBE_MAX);
}

export interface PlanRef {
  planId: string;
  week: number;
  slot: PlanSlot;
  /** Pass through a looping plan; absent means 1. */
  cycle?: number;
}

/** Reads `plan`, `week` and `slot` from the query; all three must be valid or there is no plan. */
export function parsePlanRef(params: URLSearchParams): PlanRef | undefined {
  const planId = params.get('plan');
  const week = Number(params.get('week'));
  const slot = params.get('slot');
  if (!planId || !Number.isInteger(week) || week < 1) return undefined;
  if (slot !== 'progres' && slot !== 'freestyle') return undefined;
  const cycle = params.has('cycle') ? Number(params.get('cycle')) : 1;
  if (!Number.isInteger(cycle) || cycle < 1) return undefined;
  return { planId, week, slot, ...(cycle > 1 ? { cycle } : {}) };
}

/** Plan scaling (session length and difficulty); a failure falls back to the unscaled workout. */
export function applyPlanSettings(w: Workout, s: PlanSettings = DEFAULT_PLAN_SETTINGS): Workout {
  try {
    return scaleForPlan(w, s);
  } catch (err) {
    console.warn('Scaling the workout failed, using it unscaled', err);
    return w;
  }
}

export interface LayoutOption {
  value: LayoutKind;
  labelKey: MessageKey;
}

const LAYOUT_LABEL: Record<LayoutKind, MessageKey> = {
  classic: 'setup.layoutClassic',
  immersive: 'setup.layoutImmersive',
  column: 'setup.layoutColumn',
  cockpit: 'setup.layoutCockpit',
  tunnelTime: 'setup.layoutTunnel',
  focus: 'setup.layoutFocus',
  bottom: 'setup.layoutBottom',
};

export function layoutLabelKey(kind: LayoutKind): MessageKey {
  return LAYOUT_LABEL[kind];
}

/** Every layout works on every background (HUD v3: Classic too). */
export function layoutOptions(background: Background, experience = false): LayoutOption[] {
  return layoutChoices(background, experience).map((value) => ({
    value,
    labelKey: LAYOUT_LABEL[value],
  }));
}

/**
 * Whether the riders panel can be on: needs a selected rider and a layout with room for it. The new
 * HUD (`newHud`) lists them in Focus too.
 */
export function ridersAvailable(kind: LayoutKind, hasPlayers: boolean, newHud = false): boolean {
  return hasPlayers && (supportsRiders(kind) || (newHud && kind === 'focus'));
}

/** Visible reason the "Show riders" switch is off-limits (never only a tooltip). */
export function ridersHintKey(
  kind: LayoutKind,
  hasPlayers: boolean,
  newHud = false,
): MessageKey | undefined {
  if (!hasPlayers) return 'setup.ridersHint.none';
  return ridersAvailable(kind, true, newHud) ? undefined : 'setup.ridersHint.noRoom';
}

/**
 * Who is ticked when Setup opens: the saved riders that still exist, else the rider flagged as
 * me, else the only rider (so the HUD is not left without watts by accident).
 */
export function initialSelection(
  players: readonly Player[],
  savedIds: readonly string[] | undefined,
): string[] {
  const kept = (savedIds ?? []).filter((id) => players.some((p) => p.id === id));
  if (kept.length > 0) return kept;
  const me = players.find((p) => p.isMe);
  if (me) return [me.id];
  const only = players.length === 1 ? players[0] : undefined;
  return only ? [only.id] : [];
}

/** The layout in effect: the chosen one when this background offers it, else the default. */
export function effectiveLayout(
  background: Background,
  chosen: LayoutKind | undefined,
  experience = false,
  group = false,
  phone?: PhoneShape,
  newHud = false,
): LayoutKind {
  const fallback = defaultLayout(background, experience, group, phone, newHud);
  return chosen !== undefined && layoutChoices(background, experience).includes(chosen)
    ? chosen
    : fallback;
}

/** The layout id to store; a layout without room for riders never stores a riders panel. */
export function effectiveHud(
  background: Background,
  chosen: LayoutKind | undefined,
  hasPlayers: boolean,
  showRiders = true,
  group = false,
): Hud {
  // Nothing picked for the World: stored as such, so the ride's default can follow the phone.
  if (chosen === undefined && background === 'world') return 'players';
  const kind = effectiveLayout(background, chosen, false, group);
  return storedHud(
    kind,
    showRiders && ridersAvailable(kind, hasPlayers),
    plainTilesOf(background, false, group),
  );
}

export interface InitialSetup {
  background: Background;
  /** Undefined means the background's default layout. */
  hud: LayoutKind | undefined;
  showRiders: boolean;
  music: boolean;
  world: WorldSettingId;
}

/**
 * What the setup screen opens with, from the saved last ride and the saved defaults. Anything a
 * saved ride holds that this mode cannot use (a tiled Classic layout, a Basic background, a hidden
 * riders panel, an old world id) is read but not obeyed, so old stored settings keep working.
 *
 * An Experience always runs on its own scenes, starts with its music on and shows the riders
 * whenever someone is picked and the layout has room (there is no switch for it there).
 *
 * `firstBackground` is for a rider with no saved ride: the new HUD starts them in the World (owner,
 * P10: Kokpit over the tunnel).
 */
export function initialSetup(
  last: SessionConfig | undefined,
  defaults: { worldScene: WorldSettingId },
  experience: boolean,
  firstBackground: Background = 'basic',
): InitialSetup {
  if (experience) {
    // Solo / Players are Basic's tiles of a Plan or Freestyle ride: not a choice made for this.
    const own = last ? pickedLayout(last.hud, 'world', true) : undefined;
    return {
      background: 'world',
      hud: own !== undefined && layoutChoices('world', true).includes(own) ? own : undefined,
      showRiders: true,
      music: true,
      world: 'scenes',
    };
  }
  return {
    background: last?.background ?? firstBackground,
    hud: last ? pickedLayout(last.hud, last.background) : undefined,
    showRiders: last?.showRiders ?? (last !== undefined && last.hud !== 'solo'),
    // On unless the rider switched it off: it only plays when the workout has music.
    music: last?.music ?? true,
    world: defaults.worldScene,
  };
}

/**
 * {@link initialSetup} for one bike: its own last ride first. A remembered layout that is just the
 * background's default stays "default", so changing the background still opens that one's default;
 * a remembered YouTube ride without its link opens on Basic, so Start is never blocked by memory.
 *
 * With the new HUD a first ride opens in the World, and Basic's solo / players mean "nothing chosen":
 * the default depends on how many ride (H28). Classic picked by a group is stored as 'classic'.
 */
export function openingSetup(
  settings: Pick<Settings, 'rideMemory' | 'lastSession' | 'worldScene'>,
  bike: BikeKind,
  experience: boolean,
  newHud = false,
): InitialSetup {
  const memory = settings.rideMemory?.[bike];
  const last = rememberedRide(settings, bike);
  const world = memory?.world ?? settings.worldScene;
  const init = initialSetup(last, { worldScene: world }, experience, newHud ? 'world' : 'basic');
  if (newHud && last && !experience) {
    if (last.hud === 'solo' || last.hud === 'players') init.hud = undefined;
    else if (last.hud === 'classic' && last.background === 'basic') return init;
  }
  if (!memory || experience) return init;
  const background =
    init.background === 'youtube' && !parseYoutubeUrl(memory.youtubeUrl ?? '')
      ? 'basic'
      : init.background;
  // In the World a stored pick is always a pick: its default is not stored as a layout.
  const hud =
    background !== 'world' && init.hud === defaultLayout(background) ? undefined : init.hud;
  return { ...init, background, hud };
}

export interface SetupChoices {
  background: Background;
  /** Undefined means the background's default layout. */
  hud: LayoutKind | undefined;
  /** The "Show riders" switch; undefined means on. */
  showRiders?: boolean;
  playerIds: string[];
  /** The toggle as the user left it; it only takes effect when the workout has cues. */
  music: boolean;
  /** Used when the background is YouTube. */
  youtubeUrl?: string;
  /** Two riders or more with the new HUD. */
  group?: boolean;
}

export function buildConfig(c: SetupChoices, hasMusicCues: boolean): SessionConfig {
  return {
    background: c.background,
    hud: effectiveHud(c.background, c.hud, c.playerIds.length > 0, c.showRiders, c.group),
    ...(c.showRiders === false ? { showRiders: false } : {}),
    playerIds: c.playerIds,
    music: c.music && hasMusicCues,
    ...(c.background === 'youtube' && c.youtubeUrl ? { youtubeUrl: c.youtubeUrl } : {}),
  };
}

/** What the setup keeps while the rider is on a screen it opened (router state). */
export interface SetupState {
  musicOn?: boolean;
  /** The Tabata finisher is on for this ride. */
  tabata?: true;
}

export function peakEffort(segments: readonly Segment[]): number {
  return segments.reduce((m, s) => Math.max(m, s.effortStart, s.effortEnd), 0);
}

export function totalSec(segments: readonly Segment[]): number {
  const last = segments[segments.length - 1];
  return last ? last.startSec + last.durationSec : 0;
}

export function buildRuntime(
  workout: Workout,
  segments: Segment[],
  config: SessionConfig,
  players: Player[],
  plan: PlanRef | undefined,
  options?: SessionOptions,
): SessionRuntime {
  return {
    workout,
    segments,
    config,
    players,
    ...(plan ? { plan } : {}),
    ...(options ? { options } : {}),
  };
}

/** Players for the ids, in the given order; unknown ids are dropped. */
export function pickPlayers(all: readonly Player[], ids: readonly string[]): Player[] {
  const byId = new Map(all.map((p) => [p.id, p]));
  return ids.flatMap((id) => {
    const p = byId.get(id);
    return p ? [p] : [];
  });
}

/** True when the saved position lies inside the segment it names (the last one is inclusive). */
export function snapshotFits(
  segments: readonly Segment[],
  snap: { segmentIndex: number; workoutElapsedSec: number },
): boolean {
  const seg = segments[snap.segmentIndex];
  if (!seg || !Number.isFinite(snap.workoutElapsedSec)) return false;
  const t = snap.workoutElapsedSec;
  const end = seg.startSec + seg.durationSec;
  const last = snap.segmentIndex === segments.length - 1;
  return t >= seg.startSec && (last ? t <= end : t < end);
}
