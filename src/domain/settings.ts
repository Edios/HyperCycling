import { z } from 'zod';
import { DEFAULT_EFFORT_TABLE, effortTableSchema, type EffortTable } from './effort';
import { LANGS, type Lang } from './lang';
import { upgradeSessionConfig, upgradeSettings } from './legacy';

/** World worlds the rider can pick; the client registry (worlds/index.ts) implements them. */
export const WORLD_SETTING_IDS = ['neon-tunnel', 'road', 'scenes'] as const;
export type WorldSettingId = (typeof WORLD_SETTING_IDS)[number];
export const DEFAULT_WORLD_SETTING: WorldSettingId = 'neon-tunnel';

/** How ramps are ridden: stepped for a manual knob, stepped with a power hint, or continuous. */
export const RESISTANCE_MODES = ['knob', 'knobPower', 'smart'] as const;
export type ResistanceMode = (typeof RESISTANCE_MODES)[number];

/** Picture of an Experience: measured on this device, always Cinematic, or always Light. */
export const EXPERIENCE_QUALITIES = ['auto', 'cinema', 'light'] as const;
export type ExperienceQuality = (typeof EXPERIENCE_QUALITIES)[number];

export interface Equipment {
  showsWatts: boolean;
  showsCadence: boolean;
  hideRpmTile: boolean;
}

export interface SessionConfig {
  background: 'basic' | 'world' | 'youtube';
  youtubeUrl?: string;
  hud:
    | 'solo'
    | 'players'
    | 'classic'
    | 'immersive'
    | 'column'
    | 'cockpit'
    | 'tunnelTime'
    | 'focus'
    | 'bottom';
  /** Riders panel on or off; undefined = on whenever riders are selected (older saved sessions). */
  showRiders?: boolean;
  playerIds: string[];
  music: boolean;
}

/**
 * The last ride of one bike type: what the pre-ride screen opens with. Sounds, coach and world are
 * absent until ridden with, or after the rider changed that default in Settings (the newer choice
 * wins).
 */
export interface RideMemory extends SessionConfig {
  sounds?: boolean;
  coach?: boolean;
  world?: WorldSettingId;
}

/** Keyed by the bike type (the same ids as the resistance modes). */
export type RideMemories = Partial<Record<ResistanceMode, RideMemory>>;

export interface SpotifySettings {
  clientId: string;
  deviceId?: string;
  /** OAuth tokens; stored locally only and removed from export bundles (see stripSecrets). */
  accessToken?: string;
  refreshToken?: string;
  /** Epoch milliseconds at which `accessToken` expires. */
  expiresAt?: number;
}

/** The spoken coach: on by default, with the female voice (owner). A saved "off" stays off. */
export interface CoachVoiceSettings {
  on: boolean;
  voice: 'female' | 'male';
  level: 'commands' | 'tips';
  /** 0..1 */
  volume: number;
}

export const COACH_VOICE_DEFAULTS: CoachVoiceSettings = {
  on: true,
  voice: 'female',
  level: 'tips',
  volume: 1,
};

export function resolveCoachVoice(s: Pick<Settings, 'coachVoice'>): CoachVoiceSettings {
  return { ...COACH_VOICE_DEFAULTS, ...s.coachVoice };
}

export interface Settings {
  lang?: Lang;
  effortTable: EffortTable;
  equipment: Equipment;
  basicTheme: 'dark' | 'light';
  sounds: boolean;
  coach: boolean;
  /** Spoken coach; absent = never touched (COACH_VOICE_DEFAULTS). */
  coachVoice?: CoachVoiceSettings;
  /** Hand position hints on a bike with a knob (the icon and the voice); absent = on. */
  handHints?: boolean;
  /** 0..1 */
  effectsIntensity: number;
  worldQuality: 'high' | 'low' | 'auto';
  /** The rider chose the quality; without it a stored High is only an old default (see legacy.ts). */
  worldQualityPicked?: boolean;
  worldScene: WorldSettingId;
  /** Absent = auto. Only Experiences whose world has a Cinematic level use it (Desert, Neon Grid). */
  experienceQuality?: ExperienceQuality;
  /**
   * Absent in settings stored before stepped effort existed: those riders keep smooth ramps
   * (resolveResistanceMode gives 'smart'); fresh profiles start with 'knob'.
   */
  resistanceMode?: ResistanceMode;
  /** True once the "your bike" step was finished or skipped; it is not offered again. */
  bikeSetupDone?: boolean;
  /** Diagnostics mode: live FPS overlay while training, device info and performance test. */
  diagnostics?: boolean;
  /** Show heart-rate zones; undefined = on when the "me" player has an HRmax. */
  showHrZones?: boolean;
  activePlanId?: string;
  /** The default ride from Settings (and older saved data); a bike without a memory uses it. */
  lastSession?: SessionConfig;
  rideMemory?: RideMemories;
  spotify?: SpotifySettings;
  /** GetSongBPM API key for the BPM lookup; a credential: never logged, left out of exports. */
  getSongBpmKey?: string;
  /**
   * Keyless Deezer tempo lookup (JSONP via a sandboxed frame). Off unless true: it loads a script
   * from api.deezer.com, so the rider opts in under Settings -> Music.
   */
  deezerLookup?: boolean;
  /**
   * Show the YouTube music player on screen (YouTube's terms ask for a visible player of at least
   * 200x200 px). Absent = shown; false is the rider's own choice (Settings, or the quick switch
   * during a ride).
   */
  showMusicPlayer?: boolean;
  /** Max 10 entries. */
  recentYoutubeUrls: string[];
  /** Smart trainer control; absent = defaults (TRAINER_DEFAULTS). */
  trainer?: TrainerSettings;
  /**
   * The block axis of the ride: follow the ride, or show all of it. Absent = by the screen (a phone
   * follows, a computer shows the whole ride).
   */
  axisMode?: 'follow' | 'fixed';
  /** Focus mode of the ride HUD (R10): only the ring, power, the clock and the coach, bigger. */
  hudFocus?: boolean;
}

export interface TrainerSettings {
  /** Short or very hard blocks ride on fixed resistance instead of ERG (owner decision D2). */
  sprintMode: boolean;
  /** Lower the ERG target while cadence stays under 55 rpm (owner decision D4: off by default). */
  cadenceGuard: boolean;
}

export const TRAINER_DEFAULTS: TrainerSettings = { sprintMode: true, cadenceGuard: false };

export function resolveTrainerSettings(s: Pick<Settings, 'trainer'>): TrainerSettings {
  return { ...TRAINER_DEFAULTS, ...s.trainer };
}

export const equipmentSchema: z.ZodType<Equipment> = z.object({
  showsWatts: z.boolean(),
  showsCadence: z.boolean(),
  hideRpmTile: z.boolean(),
});

const sessionConfigObject = z.object({
  background: z.enum(['basic', 'world', 'youtube']),
  youtubeUrl: z.string().optional(),
  hud: z.enum([
    'solo',
    'players',
    'classic',
    'immersive',
    'column',
    'cockpit',
    'tunnelTime',
    'focus',
    'bottom',
  ]),
  showRiders: z.boolean().optional(),
  playerIds: z.array(z.string()).max(10),
  music: z.boolean(),
});

export const sessionConfigSchema = z.preprocess(
  upgradeSessionConfig,
  sessionConfigObject,
) as unknown as z.ZodType<SessionConfig>; // optional-field inference caveat

// A damaged memory is dropped on its own, so it never takes the rest of the settings with it.
const rideMemorySchema = z
  .preprocess(
    upgradeSessionConfig,
    sessionConfigObject.extend({
      sounds: z.boolean().optional(),
      coach: z.boolean().optional(),
      world: z.enum(WORLD_SETTING_IDS).optional().catch(undefined),
    }),
  )
  .optional()
  .catch(undefined);

const rideMemoriesSchema = z
  .object({ knob: rideMemorySchema, knobPower: rideMemorySchema, smart: rideMemorySchema })
  .optional()
  .catch(undefined);

export const spotifySettingsSchema: z.ZodType<SpotifySettings> = z.object({
  clientId: z.string(),
  deviceId: z.string().optional(),
  accessToken: z.string().optional(),
  refreshToken: z.string().optional(),
  expiresAt: z.number().optional(),
}) as unknown as z.ZodType<SpotifySettings>; // optional-field inference caveat

const settingsObject = z.object({
  lang: z.enum(LANGS).optional(),
  effortTable: effortTableSchema,
  equipment: equipmentSchema,
  basicTheme: z.enum(['dark', 'light']),
  sounds: z.boolean(),
  coach: z.boolean(),
  coachVoice: z
    .object({
      on: z.boolean(),
      voice: z.enum(['female', 'male']),
      level: z.enum(['commands', 'tips']),
      volume: z.number().min(0).max(1),
    })
    .optional()
    .catch(undefined),
  handHints: z.boolean().optional().catch(undefined),
  effectsIntensity: z.number().min(0).max(1),
  worldQuality: z.enum(['high', 'low', 'auto']),
  worldQualityPicked: z.boolean().optional().catch(undefined),
  worldScene: z.enum(WORLD_SETTING_IDS).catch(DEFAULT_WORLD_SETTING),
  experienceQuality: z.enum(EXPERIENCE_QUALITIES).optional().catch(undefined),
  resistanceMode: z.enum(RESISTANCE_MODES).optional().catch(undefined),
  bikeSetupDone: z.boolean().optional(),
  diagnostics: z.boolean().optional(),
  showHrZones: z.boolean().optional(),
  activePlanId: z.string().optional(),
  // Dropped on its own when damaged, like a ride memory: it must not block saving the rest.
  lastSession: sessionConfigSchema.optional().catch(undefined),
  rideMemory: rideMemoriesSchema,
  spotify: spotifySettingsSchema.optional(),
  getSongBpmKey: z.string().optional(),
  deezerLookup: z.boolean().optional(),
  showMusicPlayer: z.boolean().optional(),
  recentYoutubeUrls: z.array(z.string()).max(10),
  trainer: z
    .object({ sprintMode: z.boolean(), cadenceGuard: z.boolean() })
    .optional()
    .catch(undefined),
  axisMode: z.enum(['follow', 'fixed']).optional().catch(undefined),
  hudFocus: z.boolean().optional().catch(undefined),
});

export const settingsSchema = z.preprocess(
  upgradeSettings,
  settingsObject,
) as unknown as z.ZodType<Settings>; // optional-field inference caveat

export const DEFAULT_SETTINGS: Settings = {
  effortTable: DEFAULT_EFFORT_TABLE,
  equipment: { showsWatts: false, showsCadence: true, hideRpmTile: false },
  basicTheme: 'dark',
  sounds: true,
  coach: true,
  effectsIntensity: 1,
  worldQuality: 'auto',
  worldScene: DEFAULT_WORLD_SETTING,
  resistanceMode: 'knob',
  recentYoutubeUrls: [],
};

/**
 * Whether the music player is shown. The rider's own choice (`showMusicPlayer`, true or false)
 * always wins; when they never chose, it is shown on a computer and off on a mobile device (a
 * phone or tablet has no room for a 200 x 200 px player beside the HUD; they can turn it on in
 * Settings or in the quick settings of a ride). Settings saved before this rule keep their value.
 */
export function musicPlayerShown(s: Pick<Settings, 'showMusicPlayer'>, mobile = false): boolean {
  return s.showMusicPlayer ?? !mobile;
}

/** The effective mode: a stored object without the field is an existing rider and stays smooth. */
export function resolveResistanceMode(s: Pick<Settings, 'resistanceMode'>): ResistanceMode {
  return RESISTANCE_MODES.find((m) => m === s.resistanceMode) ?? 'smart';
}

/** A stored world id when this build knows it, else the default (missing or from a newer build). */
export function parseWorldSetting(value: unknown): WorldSettingId {
  return WORLD_SETTING_IDS.find((id) => id === value) ?? DEFAULT_WORLD_SETTING;
}
