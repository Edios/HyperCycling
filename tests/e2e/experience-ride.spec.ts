import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { rideToTheEnd } from './ride-clock';
import { seedSettings } from './seed-settings';
import { startFromSetup } from './start-from-setup';
import { tinyWorld } from './tiny-world';
import { openPart } from './setup-parts';

// The keydown binding can land just after the screen shows; press again until the countdown starts.
async function startCountdown(page: Page): Promise<void> {
  await expect(async () => {
    await page.keyboard.press('Space');
    await expect(page.getByTestId('training-screen')).toHaveAttribute('data-status', 'countdown', {
      timeout: 1000,
    });
  }).toPass({ timeout: 15_000 });
}

test('Neon Grid 45: Home tile → picker → Setup → ride (shortened) → summary with chapters', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.clock.install();
  await tinyWorld(page);
  await seedSettings(page, info, null);

  // Home: the Experience tile opens the catalogue
  await page.goto('./#/');
  await page.locator('[data-tile="experience"]').click();
  // A door per world; its screen has the lengths and the whole script.
  await page.locator('[data-testid="experience-card"][data-experience="neon-grid"]').click();
  await page.locator('[data-variant="neon-grid-45"]').click();
  await expect(page.getByTestId('experience-facts')).toContainText('11 songs');
  await page.getByTestId('experience-details').click();
  await expect(page.getByTestId('experience-scenario').locator('li')).toHaveCount(11);
  await page.keyboard.press('Escape');
  await page.getByTestId('experience-settings').click();
  await expect(page.getByTestId('setup-experience')).toHaveText('Experience');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Neon Grid 45');
  // The Experience's music is on by default; this ride is about the chapters and must stay silent.
  await openPart(page, 'music');
  const music = page.getByRole('switch', { name: 'Music in this ride' });
  await expect(music).toBeChecked();
  await music.setChecked(false);
  await startFromSetup(page);
  await expect(page.getByTestId('training-screen')).toBeVisible();

  // Ride: skip a block, then jump through the whole 45 minutes (World frames are not replayed)
  await startCountdown(page);
  await page.clock.runFor(3100);
  await expect(page.getByTestId('training-screen')).toHaveAttribute('data-status', 'running');
  await expect(page.getByTestId('timeline')).toContainText('block 1 of');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('timeline')).toContainText('block 2 of');
  await rideToTheEnd(page);

  const summary = page.getByTestId('summary-screen');
  await expect(summary).toBeVisible();
  await expect(page.getByTestId('summary-name')).toHaveText('Neon Grid 45');
  await expect(page.getByTestId('summary-status')).toHaveText('Completed');
  const chapters = page.getByTestId('summary-experience');
  await expect(chapters).toContainText('7 of 7');
  await expect(chapters.locator('li')).toHaveCount(7);

  // Ride again: the same Experience and settings, straight into the countdown
  await page.getByRole('button', { name: 'Ride again' }).click();
  await page.clock.runFor(100); // the start is deferred a tick
  await expect(page.getByTestId('training-screen')).toHaveAttribute('data-status', 'countdown');
  expect(errors).toEqual([]);
});
