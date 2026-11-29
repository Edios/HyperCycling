import { expect, test } from './fixtures';
import { cellFits, packAtMinimum, storeWith } from './hud-fit';

// R15 review: every HUD block at the editor's minimum size still shows all of its content, on a
// phone held sideways (one grid row ~25 px) and on a PC. Checked in the editor's preview, whose
// stage is shorter than the ride's, with the fullest content (a stepped block, two riders, cadence
// and heart rate). Pages build only. Set SHOTS_DIR to save the screenshots.

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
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
    const dir = process.env.SHOTS_DIR;
    if (dir) await page.screenshot({ path: `${dir}/hud-min-${device}.png` });
  });
}
