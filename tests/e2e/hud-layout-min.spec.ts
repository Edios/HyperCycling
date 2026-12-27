import { HUD_LAYOUT_EDITOR } from '../../src/client/training/hud/editor/flag';
import { expect, test } from './fixtures';
import { cellFits, cutBy, packAtMinimum, storeWith } from './hud-fit';
import { startFromSetup } from './start-from-setup';

// About the old ride screen (HUD v3), behind the `tabliczka` switch.
test.use({ oldRideScreen: true });

// R15 review: every HUD block at the editor's minimum size still shows all of its content, on a
// phone held sideways (one grid row ~25 px) and on a PC. Checked in the editor's preview, whose
// stage is shorter than the ride's, with the fullest content (a stepped block, two riders, cadence
// and heart rate). Pages build only. Set SHOTS_DIR to save the screenshots.

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
  test.skip(!HUD_LAYOUT_EDITOR, 'own HUD layouts are off for now (review v3)');
});

for (const [device, viewport] of [
  ['phone', { width: 844, height: 390 }],
  ['pc', { width: 1280, height: 800 }],
] as const) {
  test(`${device}: every block at its minimum keeps its content inside`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('./');
    await page.evaluate(
      (s) => localStorage.setItem('hypercycling.hudLayouts', s),
      storeWith(device, packAtMinimum(device)),
    );
    await page.goto('./#/hud-editor');
    await expect(page.getByTestId('hud-editor')).toHaveAttribute('data-device', device);
    const cells = page.locator('[data-testid="hud-custom-grid"] [data-block]');
    await expect(cells).toHaveCount(7);
    await page.waitForTimeout(300);
    const fits = await cellFits(page);
    for (const f of fits) {
      expect(f.overflow, `${f.block}: ${f.what} sticks out`).toBeLessThanOrEqual(2);
    }
    expect(fits.find((f) => f.block === 'power')?.ring ?? 0).toBeGreaterThanOrEqual(56);
    // The next block's length is never cut off its line (F2 review).
    expect(await cutBy(page, 'next-duration'), 'next block length').toBeNull();
    const dir = process.env.SHOTS_DIR;
    if (dir) await page.screenshot({ path: `${dir}/hud-min-${device}.png` });
  });
}

// The same minimums in a real ride (a stepped warm-up, the cadence target, no sensors): the
// ride's HUD is taller than the editor's preview, so it must fit too.
for (const [device, viewport] of [
  ['phone', { width: 844, height: 390 }],
  ['pc', { width: 1280, height: 800 }],
] as const) {
  test(`${device}: a ride with every block at its minimum keeps its content inside`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await page.goto('./');
    await page.evaluate(
      (s) => localStorage.setItem('hypercycling.hudLayouts', s),
      storeWith(device, packAtMinimum(device)),
    );
    await page.goto('./#/setup/demo-mixed');
    await startFromSetup(page);
    const screenEl = page.getByTestId('training-screen');
    await expect(async () => {
      if ((await screenEl.getAttribute('data-status')) === 'idle')
        await page.keyboard.press('Space');
      await expect(screenEl).toHaveAttribute('data-status', 'running', { timeout: 1500 });
    }).toPass({ timeout: 20_000 });
    await expect(page.locator('[data-hud="v3"]')).toHaveAttribute('data-layout', 'custom');
    await page.waitForTimeout(300);
    const fits = await cellFits(page);
    for (const f of fits) {
      expect(f.overflow, `${f.block}: ${f.what} sticks out`).toBeLessThanOrEqual(2);
    }
    expect(fits.find((f) => f.block === 'power')?.ring ?? 0).toBeGreaterThanOrEqual(56);
    // The next block's length is never cut off its line (F2 review).
    expect(await cutBy(page, 'next-duration'), 'next block length').toBeNull();
    const dir = process.env.SHOTS_DIR;
    if (dir) await page.screenshot({ path: `${dir}/hud-min-ride-${device}.png` });
  });
}
