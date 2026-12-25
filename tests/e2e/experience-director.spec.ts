import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

test('Desert 30 with the preview on: the directed ride draws and the coach says its short text', async ({
  page,
}, info) => {
  // software GL draws a few frames a second
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /World|director/i.test(msg.text())) errors.push(msg.text());
  });
  await seedSettings(page, info, null);
  await page.goto('./?pustynia=1#/setup/class-pustynia-30?exp=pustynia-30');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Desert 30');
  await page.getByRole('switch', { name: 'Music in this ride' }).setChecked(false);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const screen = page.getByTestId('training-screen');
  await expect(screen).toBeVisible();
  await expect(page.getByTestId('world-canvas')).toBeVisible();
  await expect(async () => {
    await page.keyboard.press('Space');
    await expect(screen).toHaveAttribute('data-status', 'countdown', { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  // bar 3 of the first song, about 5 s into the ride
  await expect(page.getByTestId('coach-live')).toHaveText('Easy now, find the rhythm', {
    timeout: 45_000,
  });
  expect(errors).toEqual([]);
});

test('dev World plays every scene of the script, and the ride without it', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  // dunes with marks ahead, a canyon gate, the night; then the canyon as every rider sees it
  for (const q of ['t=530', 't=1025', 't=1800', 't=1025&director=0']) {
    await page.goto(`./#/dev/world?exp=pustynia-30&quality=low&${q}`);
    const canvas = page.getByTestId('world-canvas');
    await expect
      .poll(() => canvas.evaluate((c: HTMLCanvasElement) => c.width), { timeout: 20_000 })
      .toBeGreaterThan(300);
    await page.waitForTimeout(1000);
  }
  expect(errors).toEqual([]);
});
