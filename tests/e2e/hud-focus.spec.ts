import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { startFromSetup } from './start-from-setup';
import { openPart } from './setup-parts';

// About the old ride screen (HUD v3), behind the `tabliczka` switch.
test.use({ oldRideScreen: true });

// Review v3: Focus is a layout again, the one for a group riding to a big screen. One big tile:
// the effort with standing / seated, the time to the end of the section, the tempo (the target
// cadence in the pulsing ring); the coach and the axis stay; no riders panel. Picked in the ride
// setup's layout choice and by H. Pages build only. Set SHOTS_DIR to save the PR screenshots.

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
});

const hud = (page: Page) => page.locator('[data-hud="v3"]');

async function shot(page: Page, name: string): Promise<void> {
  const dir = process.env.SHOTS_DIR;
  if (!dir) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${dir}/${name}.png` });
}

/** Two riders, Focus picked in the setup's layout shortcut, the ride running. */
async function rideFocus(page: Page): Promise<void> {
  await page.goto('./#/setup/demo-mixed');
  for (const [name, ftp] of [
    ['Ania', '250'],
    ['Tomek', '300'],
  ] as const) {
    await openPart(page, 'who');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const form = page.getByTestId('add-player-form');
    await form.getByLabel('Name').fill(name);
    const field = form.getByLabel('FTP (W)', { exact: true });
    await field.fill(ftp);
    await field.press('Enter');
    await expect(form).toBeHidden();
  }
  await openPart(page, 'screen');
  const dialog = page.getByRole('dialog', { name: 'Screen' });
  await dialog.getByText('Top bar', { exact: true }).click();
  await expect(page.getByTestId('tile-screen')).toContainText('Top bar');
  await startFromSetup(page);
  const screenEl = page.getByTestId('training-screen');
  await expect(async () => {
    if ((await screenEl.getAttribute('data-status')) === 'idle') await page.keyboard.press('Space');
    await expect(screenEl).toHaveAttribute('data-status', 'running', { timeout: 1500 });
  }).toPass({ timeout: 20_000 });
  // A block with a target cadence, so the tempo ring shows.
  await expect(async () => {
    if ((await page.getByTestId('cadence-ring').count()) === 0)
      await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('cadence-ring')).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 10_000 });
}

type Box = { x: number; y: number; width: number; height: number };
const inside = (a: Box, b: Box): boolean =>
  a.x >= b.x - 1 &&
  a.y >= b.y - 1 &&
  a.x + a.width <= b.x + b.width + 1 &&
  a.y + a.height <= b.y + b.height + 1;

for (const [device, size] of [
  ['laptop', { width: 1280, height: 800 }],
  ['tv', { width: 1920, height: 1080 }],
  ['phone-landscape', { width: 844, height: 390 }],
] as const) {
  test(`Focus on ${device}: one tile with effort, time and tempo, nothing else`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(size);
    await rideFocus(page);
    await expect(hud(page)).toHaveAttribute('data-layout', 'focus');
    const tile = page.getByTestId('focus-tile');
    await expect(tile).toBeVisible();
    await expect(tile.getByTestId('effort-value-number')).toBeVisible();
    await expect(tile.getByTestId('position-badge')).toBeVisible();
    await expect(tile.getByTestId('block-timer-value')).toHaveText(/^\d+:\d\d$/);
    await expect(tile.getByTestId('cadence-ring')).toContainText(/\d+\s*rpm/i);
    // Nothing in the effort cell is cut by the tile or squashed (HUD audit: on a phone sideways
    // the effort name was half hidden and the header ran off the top).
    const tileBox = (await tile.boundingBox())!;
    for (const part of await tile.getByTestId('focus-effort').locator(':scope > *').all()) {
      if (!(await part.isVisible())) continue;
      const what = (await part.textContent()) ?? '';
      expect(inside((await part.boundingBox())!, tileBox), `inside the tile: ${what}`).toBe(true);
      // The ring draws its glow past its box; only the text lines are checked for squashing.
      const cut = await part.evaluate((el) =>
        el.querySelector('svg') ? 0 : el.scrollHeight - el.clientHeight,
      );
      expect(cut, `not squashed: ${what}`).toBeLessThanOrEqual(2);
    }
    await expect(page.getByTestId('timeline')).toBeVisible();
    await expect(page.getByTestId('coach-slot')).toBeAttached();
    for (const id of ['players-list', 'next-block', 'rpm-value', 'hr-zone-panel']) {
      await expect(page.getByTestId(id), id).toHaveCount(0);
    }
    // Read from the room: everything inside the tile, the tile on screen, big numbers.
    const t = (await tile.boundingBox())!;
    expect(t.x + t.width).toBeLessThanOrEqual(size.width + 1);
    expect(t.y + t.height).toBeLessThanOrEqual(size.height + 1);
    for (const id of ['focus-effort', 'focus-time', 'focus-tempo']) {
      expect(inside((await page.getByTestId(id).boundingBox())!, t), id).toBe(true);
    }
    const px = (id: string) =>
      tile.getByTestId(id).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    const minBig = device === 'phone-landscape' ? 36 : 80;
    expect(await px('block-timer-value')).toBeGreaterThanOrEqual(minBig);
    expect(await px('effort-value-number')).toBeGreaterThanOrEqual(minBig * 0.6);
    await shot(page, `focus-${device}`);
  });
}

test('H reaches Focus and leaves it; the group panel comes back outside Focus', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await rideFocus(page);
  await expect(hud(page)).toHaveAttribute('data-layout', 'focus');
  await page.keyboard.press('KeyH');
  await expect(hud(page)).toHaveAttribute('data-layout', 'classic');
  await expect(page.getByTestId('players-list')).toBeVisible();
  for (const next of ['cockpit', 'column', 'focus'] as const) {
    await page.keyboard.press('KeyH');
    await expect(hud(page)).toHaveAttribute('data-layout', next);
  }
  await expect(page.getByTestId('players-list')).toHaveCount(0);
});
