import { expect, test } from './fixtures';

// HUD audit: a tablet held upright (768 x 1024) gets the portrait HUD - the one a phone upright
// has - so the numbers are read at a size that suits the screen; a laptop and a TV keep their
// layouts. Pages build only.

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
});

for (const [name, size, layout] of [
  ['tablet upright', { width: 768, height: 1024 }, 'portrait'],
  ['tablet sideways', { width: 1024, height: 768 }, 'classic'],
  ['laptop', { width: 1280, height: 800 }, 'classic'],
] as const) {
  test(`${name}: the ride draws the ${layout} HUD`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('./#/setup/demo-mixed');
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    const screenEl = page.getByTestId('training-screen');
    await expect(screenEl).toBeVisible();
    await expect(async () => {
      if ((await screenEl.getAttribute('data-status')) === 'idle')
        await page.keyboard.press('Space');
      await expect(screenEl).toHaveAttribute('data-status', 'running', { timeout: 1500 });
    }).toPass({ timeout: 20_000 });
    await expect(page.locator('[data-hud="v3"]')).toHaveAttribute('data-layout', layout);
    // Nothing runs off the screen.
    const overflow = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - innerWidth,
      y: document.documentElement.scrollHeight - innerHeight,
    }));
    expect(overflow.x).toBeLessThanOrEqual(1);
    expect(overflow.y).toBeLessThanOrEqual(1);
  });
}

test('tablet upright: a chosen Focus stays Focus', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto('./#/setup/demo-mixed');
  await page.getByTestId('bar-layout').click();
  const dialog = page.getByRole('dialog', { name: 'Screen layout' });
  await dialog.getByText('Focus', { exact: true }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByTestId('training-screen')).toBeVisible();
  await expect(page.locator('[data-hud="v3"]')).toHaveAttribute('data-layout', 'focus');
});
