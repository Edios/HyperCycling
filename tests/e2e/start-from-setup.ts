import { expect, type Page } from '@playwright/test';
import { rideKeysReady } from './ride-keys';
import { closeSheet } from './setup-parts';

/**
 * Setup's Start counts down by itself. For a spec that wants the ride screen still waiting, the
 * countdown is cancelled with Space (as a rider can); a group is waiting already.
 */
export async function startFromSetup(page: Page): Promise<void> {
  await closeSheet(page);
  await page.getByRole('button', { name: 'Ride', exact: true }).click();
  await stopCountdown(page);
}

/** After any "Ride" or Start: the ride screen, waiting (a solo countdown cancelled). */
export async function stopCountdown(page: Page): Promise<void> {
  const countdown = page.getByTestId('countdown-card');
  await expect(countdown.or(page.getByTestId('lobby'))).toBeVisible();
  if (!(await countdown.isVisible())) return;
  await rideKeysReady(page);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('training-screen')).toHaveAttribute('data-status', 'idle');
}
