import type { Page } from '@playwright/test';
import { DEFAULT_SETTINGS } from '../../src/domain/settings';
import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

// The mode icons on Start and the power meter's bolt move under the pointer or keyboard focus
// (owner, U02). Pages build only (the UI is the same in both builds).

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs on the pages build only');
});

/** Running animations inside the first icon of the element. */
const running = (page: Page, selector: string): Promise<number> =>
  page
    .locator(selector)
    .locator('svg')
    .first()
    .evaluate((svg) => svg.getAnimations({ subtree: true }).length);

const TILES = [
  ['plan', 2],
  ['free', 3],
  ['experience', 1],
] as const;

test('each mode icon moves on hover and on keyboard focus, and only then', async ({
  page,
}, info) => {
  await seedSettings(page, info, null);
  await page.goto('./#/');
  for (const [id, count] of TILES) {
    const tile = `[data-tile="${id}"]`;
    await expect(page.locator(tile)).toBeVisible();
    expect(await running(page, tile), `${id} at rest`).toBe(0);
    await page.locator(tile).hover();
    expect(await running(page, tile), `${id} hovered`).toBe(count);
    await page.mouse.move(0, 0);
    expect(await running(page, tile), `${id} left`).toBe(0);
  }
  await page.locator('[data-tile="plan"]').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-tile="free"]')).toBeFocused();
  expect(await running(page, '[data-tile="free"]'), 'focused').toBe(3);
});

test('the bolt of the bike with a power meter flashes, on Start and in the bike choice', async ({
  page,
}, info) => {
  await seedSettings(page, info, null, {
    equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: true },
    bikeSetupDone: true,
  });
  await page.goto('./#/');
  const bike = page.getByTestId('start-bike');
  await expect(bike).toHaveAttribute('data-kind', 'knobPower');
  await bike.hover();
  expect(await running(page, '[data-testid="start-bike"]')).toBe(1);
  await bike.click();
  await page.getByTestId('first-bike-knobPower').hover();
  expect(await running(page, '[data-testid="first-bike-knobPower"]')).toBe(1);
  await page.getByTestId('first-bike-knob').hover();
  expect(await running(page, '[data-testid="first-bike-knob"]')).toBe(0);
});

test('reduced motion keeps the icons still', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seedSettings(page, info, null);
  await page.goto('./#/');
  for (const [id] of TILES) {
    await page.locator(`[data-tile="${id}"]`).hover();
    expect(await running(page, `[data-tile="${id}"]`), id).toBe(0);
  }
});

test.describe('touch phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('no hover, no animation work', async ({ page }, info) => {
    await seedSettings(page, info, null);
    await page.goto('./#/');
    const tile = page.locator('[data-tile="free"]');
    await tile.scrollIntoViewIfNeeded();
    await tile.hover();
    expect(await running(page, '[data-tile="free"]')).toBe(0);
  });
});
