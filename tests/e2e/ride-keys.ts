import type { Page } from '@playwright/test';
import { expect } from './fixtures';

/**
 * Waits until the ride screen listens to its keys: TrainingScreen marks `<html>` with
 * `data-ride-keys="on"` while they are bound. They are not while a dialog or the shortcut list is
 * open, so after closing one a test can wait for them.
 */
export async function rideKeysReady(page: Page): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-ride-keys', 'on');
}
