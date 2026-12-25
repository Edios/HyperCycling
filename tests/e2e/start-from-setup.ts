import { expect, type Page } from '@playwright/test';
import { rideKeysReady } from './ride-keys';

/**
 * Setup's Start counts down by itself. For a spec that wants the ride screen still waiting, the
 * countdown is cancelled with Space (as a rider can); a group is waiting already.
 */
export async function startFromSetup(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const countdown = page.getByTestId('countdown-card');
  await expect(countdown.or(page.getByTestId('lobby'))).toBeVisible();
  if (!(await countdown.isVisible())) return;
  await rideKeysReady(page);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('training-screen')).toHaveAttribute('data-status', 'idle');
}
