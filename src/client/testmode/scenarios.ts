/**
 * The test mode scenarios (T1): one tap prepares the demo profile for one way of riding (bike,
 * riders, layout, music, simulated devices) and opens its "Before the ride" screen, ready to
 * start. What to look at is listed per scenario (checks), with two checks every scenario shares.
 */
import type { Player } from '../../domain/player';
import type { SessionConfig, Settings } from '../../domain/settings';
import type { DeviceKind } from '../devices/device-store';

export const SCENARIO_IDS = [
  'roomSoloPhone',
  'roomGroupTv',
  'smartErg',
  'experienceNeonGrid',
  'youtube',
  'freestyleMusic',
  'ownSongs',
  'cadenceCoach',
] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];

/** Per-scenario check keys (testMode.scenario.<id>.<check>); every scenario has c1..c3. */
export const SCENARIO_CHECKS = ['c1', 'c2', 'c3'] as const;
/** Checks every scenario shares (testMode.common.<check>). */
export const COMMON_CHECKS = ['start', 'summary'] as const;
export type CheckId = (typeof SCENARIO_CHECKS)[number] | `common.${(typeof COMMON_CHECKS)[number]}`;

export const ALL_CHECKS: readonly CheckId[] = [
  ...SCENARIO_CHECKS,
  ...COMMON_CHECKS.map((c) => `common.${c}` as const),
];

/** The demo riders: the tester and two friends for the group scenario. */
export const DEMO_ME: Player = { id: 'test-me', name: 'Tester', ftp: 250, isMe: true, hrMax: 186 };
export const DEMO_PLAYERS: readonly Player[] = [
  DEMO_ME,
  { id: 'test-ania', name: 'Ania', ftp: 190, hrMax: 182 },
  { id: 'test-bartek', name: 'Bartek', ftp: 230, hrMax: 190 },
];

export type ScenarioMusic = 'none' | 'match' | 'ownSongs';

export interface Scenario {
  id: ScenarioId;
  /** Built-in workout the ride uses. */
  workoutId: string;
  /** Built-in Experience, when the ride is one (opens its own setup). */
  experienceId?: string;
  /** The device this scenario is meant for (shown on its card). */
  screen: 'phone' | 'tv' | 'pc';
  /** Simulated devices connected before the setup opens; the others are disconnected. */
  devices: readonly DeviceKind[];
  /** Saved settings of the demo profile for this ride (the bike first of all). */
  settings: Partial<Settings>;
  /** What the setup opens with (it reads the last ride's choices). */
  session: SessionConfig;
  /** Music matched before the setup opens. */
  music: ScenarioMusic;
}

const KNOB: Partial<Settings> = {
  resistanceMode: 'knob',
  equipment: { showsWatts: false, showsCadence: true, hideRpmTile: false },
  bikeSetupDone: true,
};
const KNOB_POWER: Partial<Settings> = {
  resistanceMode: 'knobPower',
  equipment: { showsWatts: true, showsCadence: true, hideRpmTile: false },
  bikeSetupDone: true,
};
const SMART: Partial<Settings> = {
  resistanceMode: 'smart',
  equipment: { showsWatts: true, showsCadence: true, hideRpmTile: false },
  bikeSetupDone: true,
};

const solo = (patch: Partial<SessionConfig> = {}): SessionConfig => ({
  background: 'basic',
  hud: 'classic',
  showRiders: false,
  playerIds: [DEMO_ME.id],
  music: false,
  ...patch,
});

export const SCENARIOS: readonly Scenario[] = [
  {
    id: 'roomSoloPhone',
    workoutId: 'class-endurance-45',
    screen: 'phone',
    devices: ['hr'],
    settings: KNOB,
    session: solo(),
    music: 'none',
  },
  {
    id: 'roomGroupTv',
    workoutId: 'class-hills-40',
    screen: 'tv',
    devices: ['hr'],
    settings: KNOB_POWER,
    session: {
      background: 'basic',
      hud: 'focus',
      showRiders: true,
      playerIds: DEMO_PLAYERS.map((p) => p.id),
      music: false,
    },
    music: 'none',
  },
  {
    id: 'smartErg',
    workoutId: 'criss-cross-sweet-spot',
    screen: 'pc',
    devices: ['trainer', 'hr'],
    settings: SMART,
    session: solo(),
    music: 'none',
  },
  {
    id: 'experienceNeonGrid',
    workoutId: 'class-neon-grid-30',
    experienceId: 'neon-grid-30',
    screen: 'pc',
    devices: ['hr'],
    settings: KNOB,
    session: solo({ background: 'hyperride', hud: 'cockpit', music: true }),
    music: 'none',
  },
  {
    id: 'youtube',
    workoutId: 'class-hiit-30',
    screen: 'pc',
    devices: ['hr'],
    settings: KNOB,
    // The link is filled in when the scenario starts (a video from the song catalogue).
    session: solo({ background: 'youtube' }),
    music: 'none',
  },
  {
    id: 'freestyleMusic',
    workoutId: 'easy-ride-30',
    screen: 'pc',
    devices: ['hr'],
    settings: KNOB,
    session: solo({ music: true }),
    music: 'match',
  },
  {
    id: 'ownSongs',
    workoutId: 'easy-ride-45',
    screen: 'pc',
    devices: ['hr'],
    settings: KNOB,
    session: solo({ music: true }),
    music: 'ownSongs',
  },
  {
    id: 'cadenceCoach',
    workoutId: 'cadence-wave',
    screen: 'pc',
    devices: ['trainer'],
    settings: SMART,
    session: solo(),
    music: 'none',
  },
];

export function scenarioById(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}

/** The setup screen of the scenario (an Experience opens its own). */
export function scenarioSetupUrl(s: Scenario): string {
  const base = `/setup/${encodeURIComponent(s.workoutId)}`;
  return s.experienceId ? `${base}?exp=${encodeURIComponent(s.experienceId)}` : base;
}
