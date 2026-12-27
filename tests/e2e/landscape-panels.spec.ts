import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

// Phone in landscape (844 x 390): the sticky side panels are taller than the screen. Each one
// scrolls inside itself, so its last control can always be brought into view and tapped.
// Production smoke 2026-11-29, item 4: Ride in the Freestyle preview could not be reached.

const LANDSCAPE = { width: 844, height: 390 };

/** The control sits fully inside the viewport once scrolled to. */
async function expectReachable(page: Page, el: Locator): Promise<void> {
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(LANDSCAPE.height);
}

/** The sticky panel never reaches past the bottom of the screen. */
async function expectFitsViewport(panel: Locator): Promise<void> {
  const h = await panel.evaluate((el) => el.getBoundingClientRect().height);
  expect(h).toBeLessThanOrEqual(LANDSCAPE.height);
}

test('Freestyle in landscape: Ride in the preview can be tapped', async ({ page }, info) => {
  await page.setViewportSize(LANDSCAPE);
  // A rider whose bike is known: Ride has nothing to ask.
  await seedSettings(page, info, null);
  await page.goto('./#/freestyle');
  await page.getByTestId('workout-card').first().click();
  const pane = page.getByTestId('preview-pane');
  await expect(pane).toBeVisible();
  await expectFitsViewport(pane);
  const ride = pane.getByTestId('workout-ride');
  await expectReachable(page, ride);
  await ride.click();
  await expect(page.getByTestId('training-screen')).toBeVisible();
});

test('Music in landscape: the side panel fits the screen and its end can be reached', async ({
  page,
}) => {
  await page.setViewportSize(LANDSCAPE);
  await page.goto('./#/music');
  const aside = page.getByTestId('music-side');
  await expect(aside).toBeVisible();
  await expectFitsViewport(aside);
  const controls = aside.locator('button, a, input, select');
  await expectReachable(page, controls.last());
});

test('Settings in landscape: every group can be reached and opened', async ({ page }) => {
  await page.setViewportSize(LANDSCAPE);
  await page.goto('./#/settings');
  for (const id of ['profile', 'devices', 'sound', 'screen', 'app']) {
    const group = page.getByTestId(`settings-tab-${id}`);
    await expectReachable(page, group);
    if ((await group.getAttribute('aria-expanded')) === 'false') await group.click();
    await expect(group).toHaveAttribute('aria-expanded', 'true');
  }
});
