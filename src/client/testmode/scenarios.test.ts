import { describe, expect, it } from 'vitest';
import { builtinWorkouts, getExperience } from '../data/builtin';
import { en } from '../i18n/en';
import { pl } from '../i18n/pl';
import {
  DEMO_PLAYERS,
  SCENARIO_CHECKS,
  SCENARIOS,
  scenarioById,
  scenarioSetupUrl,
} from './scenarios';
import { playerSchema } from '../../domain/player';

describe('scenarios', () => {
  it('cover the eight ways of riding the owner asked for', () => {
    expect(SCENARIOS.map((s) => s.id)).toEqual([
      'roomSoloPhone',
      'roomGroupTv',
      'smartErg',
      'experienceNeonGrid',
      'youtube',
      'freestyleMusic',
      'ownSongs',
      'cadenceCoach',
    ]);
  });

  it('ride built-in workouts and Experiences that exist', () => {
    for (const s of SCENARIOS) {
      expect(
        builtinWorkouts.some((w) => w.id === s.workoutId),
        s.id,
      ).toBe(true);
      if (s.experienceId) {
        expect(getExperience(s.experienceId)?.workoutRef.id, s.id).toBe(s.workoutId);
      }
    }
  });

  it('have a title, a description and their checks in both languages', () => {
    for (const s of SCENARIOS) {
      for (const dict of [en, pl]) {
        const text = dict.testMode.scenario[s.id] as Record<string, string>;
        expect(text.title, s.id).toBeTruthy();
        expect(text.body, s.id).toBeTruthy();
        for (const c of SCENARIO_CHECKS) expect(text[c], `${s.id} ${c}`).toBeTruthy();
      }
    }
  });

  it('only pick demo riders, who are valid players', () => {
    const ids = new Set(DEMO_PLAYERS.map((p) => p.id));
    for (const p of DEMO_PLAYERS) expect(playerSchema.safeParse(p).success).toBe(true);
    for (const s of SCENARIOS) for (const id of s.session.playerIds) expect(ids.has(id)).toBe(true);
  });

  it('the group scenario rides with three riders on Focus, the trainer one with a trainer', () => {
    expect(scenarioById('roomGroupTv')?.session).toMatchObject({ hud: 'focus' });
    expect(scenarioById('roomGroupTv')?.session.playerIds).toHaveLength(3);
    expect(scenarioById('smartErg')?.devices).toContain('trainer');
    expect(scenarioById('smartErg')?.settings.resistanceMode).toBe('smart');
  });

  it('opens the right setup screen', () => {
    expect(scenarioSetupUrl(scenarioById('smartErg')!)).toBe('/setup/criss-cross-sweet-spot');
    expect(scenarioSetupUrl(scenarioById('experienceNeonGrid')!)).toBe(
      '/setup/class-neon-grid-30?exp=neon-grid-30',
    );
  });
});
