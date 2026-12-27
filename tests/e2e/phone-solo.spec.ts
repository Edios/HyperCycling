import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { startFromSetup } from './start-from-setup';
import { openPart } from './setup-parts';

// About the old ride screen (HUD v3), behind the `tabliczka` switch.
test.use({ oldRideScreen: true });

// Review v3 (owner, 29.11): a phone is ridden alone. On a touch phone the setup keeps one rider
// (a new pick replaces the last one, no group switch) and the HUD never shows the riders panel;
// in portrait cadence and heart rate are the big numbers under the ring and the next section is
// a tile of its own under them. Pages build only. Set SHOTS_DIR to save the screenshots.

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
});

test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 3 });

async function addRider(page: Page, name: string, ftp: string): Promise<void> {
  await openPart(page, 'who');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const form = page.getByTestId('add-player-form');
  await form.getByLabel('Name').fill(name);
  const ftpField = form.getByLabel('FTP (W)', { exact: true });
  await ftpField.fill(ftp);
  // Enter submits: on a phone a focused field moves the layout (the sticky Start hides for the
  // keyboard), so a tap on "Add rider" can land on the moving button.
  await ftpField.press('Enter');
  // Saved and picked: the form closes once the rider is stored.
  await expect(form).toBeHidden();
}

async function rideAlone(page: Page): Promise<void> {
  await page.goto('./');
  await page.waitForFunction(() => window.__hcBle !== undefined);
  await page.evaluate(() => {
    const hook = window.__hcBle!;
    const fake = hook.installFake({ hr: new hook.FakeHrSensor({ bpm: () => 148 }) });
    setInterval(() => fake.pump(Date.now()), 500);
    location.hash = '#/setup/demo-mixed';
  });
  const setup = page.getByTestId('setup-screen');
  await openPart(page, 'bike');
  await setup.getByRole('button', { name: 'Connect strap' }).click();
  await expect(setup.getByText('148 bpm')).toBeVisible();
  await addRider(page, 'Ania', '250');
  await addRider(page, 'Tomek', '300');
  // One rider: the second pick replaced the first, and there is no group switch.
  await openPart(page, 'screen');
  await expect(page.getByRole('switch', { name: 'Show riders' })).toHaveCount(0);
  const who = await openPart(page, 'who');
  const ania = who.getByRole('button', { name: /Ania/ });
  const tomek = who.getByRole('button', { name: /Tomek/ });
  await expect(tomek).toHaveAttribute('aria-pressed', 'true');
  await expect(ania).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('solo-note')).toHaveAttribute('data-solo', 'phone');
  await ania.click();
  await expect(ania).toHaveAttribute('aria-pressed', 'true');
  await expect(tomek).toHaveAttribute('aria-pressed', 'false');
  await startFromSetup(page);
  const screenEl = page.getByTestId('training-screen');
  await expect(async () => {
    if ((await screenEl.getAttribute('data-status')) === 'idle') await page.keyboard.press('Space');
    await expect(screenEl).toHaveAttribute('data-status', 'running', { timeout: 1500 });
  }).toPass({ timeout: 20_000 });
}

test.describe('portrait', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('one rider, no group; big cadence and heart rate, the next section under them', async ({
    page,
  }) => {
    await rideAlone(page);
    const root = page.locator('[data-hud="v3"]');
    await expect(root).toHaveAttribute('data-layout', 'portrait');
    await expect(root).toHaveAttribute('data-players', 'false');
    await expect(page.getByTestId('players-list')).toHaveCount(0);
    // The group key does nothing on a phone.
    await page.keyboard.press('KeyG');
    await page.waitForTimeout(200);
    await expect(page.getByTestId('players-list')).toHaveCount(0);

    const cadence = (await page.getByTestId('rpm-value').boundingBox())!;
    const heart = (await page.getByTestId('hr-zone-panel').boundingBox())!;
    const next = (await page.getByTestId('next-block').boundingBox())!;
    // Side by side, and the next section a full-width tile below both.
    expect(Math.abs(cadence.y - heart.y)).toBeLessThan(2);
    expect(next.y).toBeGreaterThanOrEqual(
      Math.max(cadence.y + cadence.height, heart.y + heart.height) - 1,
    );
    expect(next.width).toBeGreaterThan(cadence.width + heart.width);
    // Big numbers: cadence and heart rate at least 48 px.
    const size = (id: string) =>
      page
        .getByTestId(id)
        .evaluate((el) => parseFloat(getComputedStyle(el.parentElement!).fontSize));
    // Without a cadence sensor the target sits in the cadence ring (V5), a little smaller.
    const ringNumber = await page
      .getByTestId('rpm-value-number')
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(ringNumber).toBeGreaterThanOrEqual(40);
    expect(await size('live-hr')).toBeGreaterThanOrEqual(48);
    // Everything on screen.
    for (const box of [cadence, heart, next]) {
      expect(box.y + box.height).toBeLessThanOrEqual(845);
    }
    const dir = process.env.SHOTS_DIR;
    if (dir) await page.screenshot({ path: `${dir}/phone-solo-portrait.png` });
  });
});

test.describe('held sideways', () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test('one rider, no group panel in any layout', async ({ page }) => {
    await rideAlone(page);
    const root = page.locator('[data-hud="v3"]');
    for (const layout of ['classic', 'cockpit', 'column'] as const) {
      await expect(async () => {
        if ((await root.getAttribute('data-layout')) !== layout) await page.keyboard.press('KeyH');
        await expect(root).toHaveAttribute('data-layout', layout, { timeout: 500 });
      }).toPass({ timeout: 10_000 });
      await expect(root).toHaveAttribute('data-players', 'false');
      await expect(page.getByTestId('players-list')).toHaveCount(0);
    }
  });
});
