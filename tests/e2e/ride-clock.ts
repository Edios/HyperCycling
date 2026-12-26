import type { Page } from '@playwright/test';

/**
 * Rides on until the summary, a minute per step (page clock installed). One long `fastForward` is a
 * computer that slept: the ride is paused, not ridden.
 */
export async function rideToTheEnd(page: Page, maxMinutes = 240): Promise<void> {
  const summary = page.getByTestId('summary-screen');
  for (let i = 0; i < maxMinutes && !(await summary.isVisible()); i++) {
    await page.clock.fastForward(60_000);
  }
}
