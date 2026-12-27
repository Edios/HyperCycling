import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';
import { openRow } from './setup-rows';

// The simplified Experience flow: one door per world, a lean setup (the ride and Start), and
// its settings as rows, with a "?" under the rows that need an explanation.
// Nothing here starts a ride, so no sound is ever played.

const SHOTS = process.env.SHOTS_DIR;

// Pages build only: the local project shares one database between parallel tests.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'pages', 'pages build only: needs its own storage');
});

const noHorizontalScroll = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

for (const [name, size] of [
  ['desktop', { width: 1280, height: 800 }],
  ['phone', { width: 390, height: 844 }],
  ['phone-landscape', { width: 844, height: 390 }],
] as const) {
  test(`Experience: door → lean setup → settings (${name})`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.setViewportSize(size);
    await seedSettings(page, info, null, { bikeSetupDone: true });

    // One door per world; the full 45 shows its script on its screen.
    await page.goto('./#/experiences');
    await expect(page.getByTestId('experience-card')).toHaveCount(5);
    await page.locator('[data-testid="experience-card"][data-experience="neon-grid"]').click();
    await page.locator('[data-variant="neon-grid-45"]').click();
    await expect(page.getByTestId('experience-facts')).toContainText(
      '7 chapters, 11 songs, effort up to 9/10',
    );
    await page.getByTestId('experience-details').click();
    await expect(page.getByTestId('experience-scenario').locator('li')).toHaveCount(11);
    expect(await noHorizontalScroll(page)).toBe(true);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/experience-picker-${name}.png` });
    await page.keyboard.press('Escape');

    // Setup: the title, and every setting as a row with its value.
    await page.getByTestId('experience-settings').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Neon Grid 45');
    await expect(page.getByTestId('nav-experience')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('setup-rows').getByRole('button')).toHaveCount(6);
    await expect(page.getByTestId('row-music')).toContainText(/YouTube|Spotify|Auto/);
    await expect(page.getByRole('switch')).toHaveCount(0);
    expect(await noHorizontalScroll(page)).toBe(true);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/experience-setup-closed-${name}.png` });

    await openRow(page, 'screen');
    // No riders switch, no layout tiles that wrap: one list for the layout.
    await expect(page.getByRole('switch', { name: 'Show riders' })).toHaveCount(0);
    const layout = page.getByRole('combobox', { name: 'Screen layout' });
    // Classic, Cockpit, Column, Focus (review v3 V4) and the experimental bottom bar (H1).
    await expect(layout.locator('option')).toHaveCount(5);
    await layout.selectOption('column');
    await expect(layout).toHaveValue('column');

    // "?" explains in place and closes with Escape.
    const help = page.getByRole('button', { name: 'Help: Screen layout' });
    await help.click();
    await expect(
      page.getByRole('note').filter({ hasText: 'no room for the riders panel' }),
    ).toBeVisible();
    await help.press('Escape');
    await expect(help).toHaveAttribute('aria-expanded', 'false');
    await openRow(page, 'music');
    await page.getByRole('button', { name: 'Help: Check the music' }).click();
    await expect(page.getByRole('note').filter({ hasText: 'The test is silent' })).toBeVisible();

    // The rows keep a comfortable target and nothing leaves the screen.
    expect(await noHorizontalScroll(page)).toBe(true);
    for (const row of await page.getByRole('switch').all()) {
      const box = await row.locator('xpath=ancestor::label').boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/experience-setup-open-${name}.png` });
    expect(errors).toEqual([]);
  });
}
