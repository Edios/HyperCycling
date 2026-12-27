import { describe, expect, it } from 'vitest';
import { PICK_GOALS, PICK_TIMES, pickPlan } from './plan-picker';

describe('pickPlan', () => {
  it('better fitness: the time decides between the short plan and the longer one', () => {
    expect(pickPlan('short', 'fitness')).toEqual({ planId: 'quick-boost', minutes: 30 });
    expect(pickPlan('medium', 'fitness')).toEqual({ planId: 'build-form', minutes: 45 });
    expect(pickPlan('long', 'fitness')).toEqual({ planId: 'build-form', minutes: 60 });
  });

  it('starting and coming back get the gentle plan, whatever the time', () => {
    for (const time of PICK_TIMES) {
      expect(pickPlan(time, 'start').planId).toBe('back-to-form');
      expect(pickPlan(time, 'comeback').planId).toBe('back-to-form');
    }
  });

  it('riding longer gets the longest plan', () => {
    for (const time of PICK_TIMES) expect(pickPlan(time, 'longer').planId).toBe('build-form');
  });

  it('the time sets the session length for every goal', () => {
    for (const goal of PICK_GOALS) {
      expect(PICK_TIMES.map((time) => pickPlan(time, goal).minutes)).toEqual([30, 45, 60]);
    }
  });
});
