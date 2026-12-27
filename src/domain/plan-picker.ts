import type { PlanSettings } from './plan';

/** Time for one ride: 20-30, 45 or 60-90 minutes. */
export type PickTime = 'short' | 'medium' | 'long';
export type PickGoal = 'start' | 'fitness' | 'longer' | 'comeback';

export const PICK_TIMES: readonly PickTime[] = ['short', 'medium', 'long'];
export const PICK_GOALS: readonly PickGoal[] = ['start', 'fitness', 'longer', 'comeback'];

/** The session length a plan is opened with; 60 minutes is the longest a plan can be set to. */
const MINUTES: Record<PickTime, PlanSettings['sessionMinutes']> = {
  short: 30,
  medium: 45,
  long: 60,
};

/** Two answers, one built-in plan: the goal picks it, and for better fitness the time does too. */
export function pickPlan(
  time: PickTime,
  goal: PickGoal,
): { planId: string; minutes: PlanSettings['sessionMinutes'] } {
  const minutes = MINUTES[time];
  if (goal === 'start' || goal === 'comeback') return { planId: 'back-to-form', minutes };
  if (goal === 'fitness' && time === 'short') return { planId: 'quick-boost', minutes };
  return { planId: 'build-form', minutes };
}
