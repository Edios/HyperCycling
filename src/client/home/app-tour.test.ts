import { describe, expect, it } from 'vitest';
import { en } from '../i18n/en';
import { pl } from '../i18n/pl';
import { APP_TOUR_KEY, APP_TOUR_STEPS } from './app-tour';

function lookup(dict: object, key: string): unknown {
  return key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], dict);
}

describe('app tour (R14)', () => {
  it('walks from today’s ride to Settings in six steps', () => {
    expect(APP_TOUR_STEPS.map((s) => s.id)).toEqual([
      'today',
      'modes',
      'tabs',
      'help',
      'profile',
      'settings',
    ]);
    expect(APP_TOUR_KEY).toBe('tour.app.v1');
  });

  it('every step has a target and its text in both languages', () => {
    for (const step of APP_TOUR_STEPS) {
      expect(step.targets.length, step.id).toBeGreaterThan(0);
      for (const dict of [en, pl]) {
        expect(lookup(dict, step.title), step.title).toEqual(expect.any(String));
        expect(lookup(dict, step.body), step.body).toEqual(expect.any(String));
      }
    }
  });
});
