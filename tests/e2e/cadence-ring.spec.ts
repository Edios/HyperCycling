import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { startFromSetup } from './start-from-setup';
import { openPart } from './setup-parts';

// About the old ride screen (HUD v3), behind the `tabliczka` switch.
test.use({ oldRideScreen: true });

// Review v3, the cadence ring: without a cadence reading the block's target cadence sits inside a
// ring that pulses once per crank turn (in every ride, no music needed); it stands still in a
// pause and with reduced motion; a smart trainer (live cadence) keeps the number and the bar.
// Pages build only. Set SHOTS_DIR to save the screenshots.

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
});

async function ride(page: Page, trainer = false): Promise<void> {
  await page.goto('./');
  if (trainer) {
    await page.waitForFunction(() => window.__hcBle !== undefined);
    await page.evaluate(() => {
      const hook = window.__hcBle!;
      const fake = hook.installFake({
        trainer: new hook.FakeTrainer({ noiseW: 0, freeRidePowerW: 180, powerTimeConstantMs: 300 }),
      });
      setInterval(() => fake.pump(Date.now()), 500);
    });
  }
  await page.evaluate(() => {
    location.hash = '#/setup/demo-mixed';
  });
  const setup = page.getByTestId('setup-screen');
  if (trainer) {
    await openPart(page, 'bike');
    await setup.getByRole('button', { name: 'Connect trainer' }).click();
    // ERG needs the rider's FTP.
    await openPart(page, 'who');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const form = page.getByTestId('add-player-form');
    await form.getByLabel('Name').fill('Mirek');
    const ftp = form.getByLabel('FTP (W)', { exact: true });
    await ftp.fill('250');
    await ftp.press('Enter');
    await expect(form).toBeHidden();
  }
  await startFromSetup(page);
  const screenEl = page.getByTestId('training-screen');
  await expect(async () => {
    if ((await screenEl.getAttribute('data-status')) === 'idle') await page.keyboard.press('Space');
    await expect(screenEl).toHaveAttribute('data-status', 'running', { timeout: 1500 });
  }).toPass({ timeout: 20_000 });
}

const turn = async (page: Page): Promise<number> =>
  Number(await page.getByTestId('cadence-ring').getAttribute('data-turn'));

/** The ring and its number lie inside the cadence tile. */
async function ringInside(page: Page): Promise<void> {
  const tile = (await page.getByTestId('rpm-value').boundingBox())!;
  const ring = (await page.getByTestId('cadence-ring').boundingBox())!;
  expect(ring.width, 'ring size').toBeGreaterThanOrEqual(40);
  expect(ring.x).toBeGreaterThanOrEqual(tile.x - 1);
  expect(ring.y).toBeGreaterThanOrEqual(tile.y - 1);
  expect(ring.x + ring.width).toBeLessThanOrEqual(tile.x + tile.width + 1);
  expect(ring.y + ring.height).toBeLessThanOrEqual(tile.y + tile.height + 1);
}

for (const [device, viewport] of [
  ['pc', { width: 1280, height: 800 }],
  ['phone-landscape', { width: 844, height: 390 }],
  ['phone-portrait', { width: 390, height: 844 }],
] as const) {
  test(`${device}: the target cadence in a ring that pulses per crank turn, still in a pause`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await ride(page);
    // A block with a target cadence (the first block may have none).
    await expect(async () => {
      if ((await page.getByTestId('cadence-ring').count()) === 0)
        await page.keyboard.press('ArrowRight');
      await expect(page.getByTestId('cadence-ring')).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 10_000 });
    await expect(page.getByTestId('rpm-value')).toHaveAttribute('data-mode', 'ring');
    await expect(page.getByTestId('cadence-ring')).toContainText(/\d+\s*rpm\s*target/i);
    // It pulses: the turn count grows while riding (2 s at 60-110 rpm = 2 to 4 turns).
    const a = await turn(page);
    await page.waitForTimeout(2000);
    const b = await turn(page);
    expect(b - a).toBeGreaterThanOrEqual(1);
    expect(b - a).toBeLessThanOrEqual(5);
    const layouts = device === 'phone-portrait' ? ['portrait'] : ['classic', 'cockpit', 'column'];
    const hud = page.locator('[data-hud="v3"]');
    for (const layout of layouts) {
      await expect(async () => {
        if ((await hud.getAttribute('data-layout')) !== layout) await page.keyboard.press('KeyH');
        await expect(hud).toHaveAttribute('data-layout', layout, { timeout: 500 });
      }).toPass({ timeout: 10_000 });
      await page.waitForTimeout(300);
      await ringInside(page);
      const dir = process.env.SHOTS_DIR;
      if (dir) await page.screenshot({ path: `${dir}/ring-${device}-${layout}.png` });
    }
    // A pause stops the pulse.
    await page.keyboard.press('Space');
    await expect(page.getByTestId('training-screen')).toHaveAttribute('data-status', 'paused');
    const p = await turn(page);
    await page.waitForTimeout(1200);
    expect(await turn(page)).toBe(p);
  });
}

test('reduced motion: the ring stands still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await ride(page);
  await expect(async () => {
    if ((await page.getByTestId('cadence-ring').count()) === 0)
      await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('cadence-ring')).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 10_000 });
  await expect(page.getByTestId('cadence-ring')).toHaveAttribute('data-motion', 'off');
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('cadence-pulse')).toHaveCount(0);
});

test('a smart trainer keeps the cadence number and bar, no ring', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await ride(page, true);
  await expect(page.getByTestId('trainer-power')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('cadence-ring')).toHaveCount(0);
  await expect(page.getByTestId('rpm-value')).not.toHaveAttribute('data-mode', 'ring');
});
