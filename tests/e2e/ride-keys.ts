import type { Page } from '@playwright/test';
import { expect } from './fixtures';

/**
 * Waits until the ride screen listens to its keys. They are bound in an effect after the screen
 * first paints, so a Space pressed as soon as the screen shows could be lost (the ride then did not
 * start, or a later Space started it instead of pausing). TrainingScreen marks `<html>` with
 * `data-ride-keys="on"` while they are bound.
 */
export async function rideKeysReady(page: Page): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-ride-keys', 'on');
}
