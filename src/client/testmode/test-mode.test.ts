import { afterEach, describe, expect, it } from 'vitest';
import {
  isTestMode,
  markTestModeActive,
  readTestModeFlag,
  resetTestModeForTests,
  TEST_MODE_KEY,
} from './test-mode';

describe('test mode switch', () => {
  afterEach(() => resetTestModeForTests());

  it('is on only when the device stored the switch', () => {
    expect(readTestModeFlag({ getItem: (k) => (k === TEST_MODE_KEY ? '1' : null) })).toBe(true);
    expect(readTestModeFlag({ getItem: () => null })).toBe(false);
    expect(readTestModeFlag(undefined)).toBe(false);
    expect(
      readTestModeFlag({
        getItem: () => {
          throw new Error('blocked');
        },
      }),
    ).toBe(false);
  });

  it('is off until the isolated profile is in place', () => {
    expect(isTestMode()).toBe(false);
    markTestModeActive(localStorage);
    expect(isTestMode()).toBe(true);
  });
});
