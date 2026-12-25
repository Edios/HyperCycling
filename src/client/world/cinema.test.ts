import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, settingsSchema, type Settings } from '../../domain/settings';
import {
  CINEMA_PICK_KEY,
  cinemaMode,
  readCinemaPick,
  rejectCinema,
  saveCinemaPick,
} from './cinema';
import { judgeCinema, plainlyLight } from './cinema-benchmark';
import { rushOf } from './worlds/desert-cinema';

const settings = (s: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, ...s });

beforeEach(() => localStorage.clear());

describe('which picture an Experience gets', () => {
  it('is Light until this device was measured', () => {
    expect(cinemaMode(settings())).toBeUndefined();
  });

  it('follows the measurement on Auto', () => {
    saveCinemaPick({ cinema: true, gpu: 'A' });
    expect(cinemaMode(settings())).toBe('auto');
    expect(cinemaMode(settings({ experienceQuality: 'auto' }))).toBe('auto');
    saveCinemaPick({ cinema: false, gpu: 'A' });
    expect(cinemaMode(settings())).toBeUndefined();
  });

  it('does what the rider asked for, whatever was measured', () => {
    expect(cinemaMode(settings({ experienceQuality: 'cinema' }))).toBe('hold');
    saveCinemaPick({ cinema: true, gpu: 'A' });
    expect(cinemaMode(settings({ experienceQuality: 'light' }))).toBeUndefined();
  });

  it('a rider with World quality Low stays Light on Auto', () => {
    saveCinemaPick({ cinema: true, gpu: 'A' });
    expect(cinemaMode(settings({ hyperrideQuality: 'low' }))).toBeUndefined();
  });

  it('a slow ride makes the next one Light, on the same graphics card', () => {
    saveCinemaPick({ cinema: true, gpu: 'A' });
    rejectCinema();
    expect(readCinemaPick()).toEqual({ cinema: false, gpu: 'A' });
  });

  it('reads damaged data as not measured', () => {
    for (const bad of ['{', '1', '{"cinema":1,"gpu":"A"}', '{"cinema":true}']) {
      localStorage.setItem(CINEMA_PICK_KEY, bad);
      expect(readCinemaPick()).toBeUndefined();
    }
  });

  it('is an optional setting; an unknown value falls back to Auto', () => {
    expect(settingsSchema.parse(settings()).experienceQuality).toBeUndefined();
    expect(settingsSchema.parse(settings({ experienceQuality: 'light' })).experienceQuality).toBe(
      'light',
    );
    const odd = { ...settings(), experienceQuality: 'ultra' };
    expect(settingsSchema.parse(odd).experienceQuality).toBeUndefined();
  });
});

describe('the measurement', () => {
  const many = (v: number, n = 100): number[] => new Array<number>(n).fill(v);

  it('says Cinematic only with room to spare at 60 frames a second', () => {
    expect(judgeCinema(many(5), many(16.7))).toBe(true);
    expect(judgeCinema(many(12), many(16.7))).toBe(false);
  });

  it('counts the slow frames, not only the usual ones', () => {
    expect(judgeCinema([...many(5, 80), ...many(25, 20)], many(16.7))).toBe(false);
  });

  it('says Light on a screen that shows 30 frames a second', () => {
    expect(judgeCinema(many(5), many(33.3))).toBe(false);
  });

  it('says nothing after a few frames', () => {
    expect(judgeCinema(many(5, 10), many(16.7, 10))).toBeUndefined();
  });

  it('leaves phones, tablets and software drawing alone', () => {
    expect(plainlyLight('NVIDIA GeForce RTX 4050', false)).toBe(false);
    expect(plainlyLight('Adreno 740', true)).toBe(true);
    expect(plainlyLight('ANGLE (Google, Vulkan (SwiftShader Device))', false)).toBe(true);
  });
});

it('speed streaks: none while cruising, full in a sprint', () => {
  expect(rushOf(18)).toBe(0);
  expect(rushOf(33)).toBeCloseTo(0.5);
  expect(rushOf(60)).toBe(1);
});
