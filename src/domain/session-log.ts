import { z } from 'zod';
import type { PlanSlot } from './plan';
import type { EngineSnapshot } from './session-engine';
import {
  RESISTANCE_MODES,
  type ResistanceMode,
  WORLD_SETTING_IDS,
  sessionConfigSchema,
  type WorldSettingId,
  type SessionConfig,
} from './settings';
import { workoutSchema, type Workout } from './workout';

/**
 * Choices that apply to one ride only (Setup / quick settings); a missing field falls back to the
 * Settings default. Stored with the active session so a resume keeps them.
 */
export interface SessionOptions {
  sounds?: boolean;
  coach?: boolean;
  world?: WorldSettingId;
  /** Built-in Experience being ridden: its theme drives the Scenes world. */
  experienceId?: string;
  /** The Experience this ride was set up as, whatever its background: "Cancel" goes back to it. */
  setupExperienceId?: string;
  /** Plan whose optional easy ride this is (setup's `extra`), so setup reopens at the plan length. */
  setupExtraOf?: string;
  /** The bike type ridden: in-ride choices are remembered for it. */
  bike?: ResistanceMode;
}

/** How hard a ride felt to the rider, from light (1) to all out (5). */
export const FELT_EFFORTS = [1, 2, 3, 4, 5] as const;
export type FeltEffort = (typeof FELT_EFFORTS)[number];

export interface SessionLog {
  id: string;
  workoutId: string;
  startedAt: string;
  endedAt: string;
  /** Time really ridden. Records from before 25.12.2026 may count skipped blocks as well. */
  riddenSec: number;
  /** The ride reached its end with most of it really ridden (see `suggestCountTowardPlan`). */
  completed: boolean;
  playerIds: string[];
  config: SessionConfig;
  /** The rider's answer after the ride; absent when skipped and in older records. */
  feltEffort?: FeltEffort;
}

export interface ActiveSession {
  /** Id of the ride's line in the history, the same however it ends; absent in older records. */
  rideId?: string;
  workoutId: string;
  config: SessionConfig;
  snapshot: EngineSnapshot;
  /** Absent in older records: the Settings defaults apply. */
  options?: SessionOptions;
  savedAt: string;
  plan?: { planId: string; week: number; slot: PlanSlot; cycle?: number };
  /** The exact (scaled) workout that was ridden, so a resume never depends on current settings. */
  workout?: Workout;
}

export const sessionLogSchema: z.ZodType<SessionLog> = z.object({
  id: z.string().min(1),
  workoutId: z.string().min(1),
  startedAt: z.iso.datetime({ offset: true }),
  endedAt: z.iso.datetime({ offset: true }),
  riddenSec: z.number().min(0),
  completed: z.boolean(),
  playerIds: z.array(z.string()),
  config: sessionConfigSchema,
  // An answer this version does not know is dropped; it never costs the ride.
  feltEffort: z.literal(FELT_EFFORTS).optional().catch(undefined),
}) as unknown as z.ZodType<SessionLog>; // optional-field inference caveat

/** The id a stored session goes to the history under, whoever writes it (and however often). */
export function rideIdOf(active: ActiveSession): string {
  return active.rideId ?? `interrupted-${active.savedAt}`;
}

export const activeSessionSchema: z.ZodType<ActiveSession> = z.object({
  rideId: z.string().min(1).optional(),
  workoutId: z.string().min(1),
  config: sessionConfigSchema,
  snapshot: z.object({
    segmentIndex: z.number().int().min(0),
    workoutElapsedSec: z.number().min(0),
    riddenSec: z.number().min(0).optional(),
    status: z.enum(['paused', 'running']),
  }),
  options: z
    .object({
      sounds: z.boolean().optional(),
      coach: z.boolean().optional(),
      world: z.enum(WORLD_SETTING_IDS).optional(),
      experienceId: z.string().min(1).max(100).optional(),
      setupExperienceId: z.string().min(1).max(100).optional(),
      setupExtraOf: z.string().min(1).max(100).optional(),
      bike: z.enum(RESISTANCE_MODES).optional().catch(undefined),
    })
    .optional(),
  savedAt: z.iso.datetime({ offset: true }),
  plan: z
    .object({
      planId: z.string().min(1),
      week: z.number().int().min(1),
      slot: z.enum(['progres', 'freestyle']),
      cycle: z.number().int().min(1).optional(),
    })
    .optional(),
  workout: workoutSchema.optional(),
}) as unknown as z.ZodType<ActiveSession>; // optional-field inference caveat

/** True when the saved session is at most `maxAgeMs` old; unparsable dates count as stale. */
export function isActiveSessionFresh(
  s: ActiveSession,
  nowIso: string,
  maxAgeMs = 2 * 3600_000,
): boolean {
  const saved = Date.parse(s.savedAt);
  const now = Date.parse(nowIso);
  if (Number.isNaN(saved) || Number.isNaN(now)) return false;
  return now - saved <= maxAgeMs;
}
