import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// R10: Focus mode, set in Settings -> Ride screen and in the ride's quick settings: only the ring,
// power, the clock and the coach, bigger. Pages build only (its own IndexedDB per test). Set SHOTS_DIR to save the PR screenshots.

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
});

const PC = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

async function startRide(page: Page): Promise<void> {
  await page.goto('./#/setup/demo-mixed');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const screenEl = page.getByTestId('training-screen');
  await expect(screenEl).toBeVisible();
  await expect(async () => {
    if ((await screenEl.getAttribute('data-status')) === 'idle') await page.keyboard.press('Space');
    await expect(screenEl).toHaveAttribute('data-status', 'running', { timeout: 1500 });
  }).toPass({ timeout: 20_000 });
}

async function shot(page: Page, name: string): Promise<void> {
  const dir = process.env.SHOTS_DIR;
  if (!dir) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${dir}/${name}.png` });
}

const hud = (page: Page) => page.locator('[data-hud="v3"]');

/** The controls fade out while riding: a pointer move brings them back. */
async function openQuick(page: Page): Promise<void> {
  await expect(async () => {
    await page.mouse.move(10, 10);
    await page.mouse.move(30, 30, { steps: 2 });
    await page.getByRole('button', { name: 'Quick settings' }).click({ timeout: 1500 });
    await expect(page.getByTestId('quick-settings')).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
}

for (const [device, size] of [
  ['pc', PC],
  ['phone', PHONE],
] as const) {
  test(`Focus on ${device}: set in Settings, only the ring, the clock and the coach, off from the ride menu`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(size);
    await page.goto('./#/settings?section=training');
    const section = page.getByTestId('settings-training');
    const focus = section.getByRole('switch', { name: 'Focus mode' });
    await focus.click();
    await expect(focus).toBeChecked();

    await startRide(page);
    await expect(hud(page)).toHaveAttribute('data-focus', 'true');
    await expect(page.getByTestId('effort-group')).toBeVisible();
    await expect(page.getByTestId('block-timer')).toBeVisible();
    await expect(page.getByTestId('coach-slot')).toBeAttached();
    for (const id of ['rpm-value', 'next-block', 'players-list']) {
      await expect(page.getByTestId(id), id).toHaveCount(0);
    }
    // Bigger: the ring zone and the clock carry their Focus scale.
    await expect(page.getByTestId('effort-group')).toHaveAttribute('style', /--k:\s*1\.15/);
    await shot(page, `focus-${device}`);

    // The ride's menu turns it off again, and it stays off (a saved setting).
    await openQuick(page);
    const quick = page.getByTestId('quick-settings').getByRole('switch', { name: 'Focus mode' });
    await expect(quick).toBeChecked();
    await quick.click();
    await expect(quick).not.toBeChecked();
    await expect(hud(page)).not.toHaveAttribute('data-focus', 'true');
    await expect(page.getByTestId('next-block')).toBeVisible();
    await page.goto('./#/settings?section=training');
    await expect(
      page.getByTestId('settings-training').getByRole('switch', { name: 'Focus mode' }),
    ).not.toBeChecked();
  });
}
