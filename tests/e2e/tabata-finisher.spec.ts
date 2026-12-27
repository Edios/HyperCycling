import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { rideToTheEnd } from './ride-clock';
import { seedSettings } from './seed-settings';

// The Tabata finisher: a switch before the ride adds 8 × (20 s + 10 s) to this ride only.
// Pages build only (the ride is the same in both builds).

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs on the pages build only');
});

const training = (page: Page) => page.getByTestId('training-screen');

test('on for one ride: the coach announces it, a reload resumes it, the next ride is without it', async ({
  page,
}, info) => {
  test.slow();
  await page.clock.install();
  await seedSettings(page, info, null, {
    rideMemory: { knobPower: { background: 'basic', hud: 'solo', playerIds: [], music: false } },
  });
  await page.goto('./#/setup/demo-mixed');
  const toggle = page.getByRole('switch', { name: 'Tabata finisher' });
  await expect(toggle).not.toBeChecked();
  await expect(page.getByTestId('setup-time')).toHaveText('9:00');
  await toggle.click();
  await expect(page.getByTestId('setup-time')).toHaveText('13:00');
  await expect(page.getByTestId('setup-blocks')).toHaveText('26');
  await page.getByRole('button', { name: 'Ride', exact: true }).click();
  await expect(training(page)).toBeVisible();
  await expect(async () => {
    await page.clock.runFor(1000);
    await expect(training(page)).toHaveAttribute('data-status', 'running', { timeout: 200 });
  }).toPass({ timeout: 20_000 });

  // To the last block before the Tabata (warm-up, 6 intervals, sprint, then the 2-minute climb).
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
  // In jumps: every frame of two minutes would take too long.
  for (const ms of [50_000, 58_000]) await page.clock.fastForward(ms);
  await page.clock.runFor(4_000);
  await expect(page.getByTestId('coach-live')).toHaveText('Tabata coming up');
  await page.clock.fastForward(12_000);
  await page.keyboard.press('Space');
  await expect(training(page)).toHaveAttribute('data-status', 'paused');

  await page.reload();
  await expect(page.getByTestId('resume-progress')).toContainText(/26.*13:00/);
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(training(page)).toBeVisible();
  await page.keyboard.press('Space');
  await expect(training(page)).toHaveAttribute('data-status', 'running');
  await rideToTheEnd(page);
  await expect(page.getByTestId('summary-screen')).toBeVisible();

  // The next ride starts without it, and the workout is as it was.
  await page.goto('./#/setup/demo-mixed');
  await expect(toggle).not.toBeChecked();
  await expect(page.getByTestId('setup-time')).toHaveText('9:00');
});
