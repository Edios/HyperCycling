import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// R9: the block axis follows the ride on a phone and shows all of it on a PC; the caption switch
// changes it; with a smart trainer the ghost line of actual power is drawn over the bars. Fake
// trainer from the e2e build hook. Pages build only. Set SHOTS_DIR to save the PR screenshots.

declare global {
  interface Window {
    __pump?: ReturnType<typeof setInterval>;
  }
}

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
});

async function ride(page: Page, trainer: boolean): Promise<void> {
  await page.goto('./');
  if (trainer) {
    await page.waitForFunction(() => window.__hcBle !== undefined);
    await page.evaluate(() => {
      const hook = window.__hcBle!;
      const fake = hook.installFake({
        trainer: new hook.FakeTrainer({ noiseW: 8, freeRidePowerW: 180, powerTimeConstantMs: 300 }),
      });
      window.__pump = setInterval(() => fake.pump(Date.now()), 500);
    });
  }
  await page.evaluate(() => {
    location.hash = '#/setup/class-endurance-45';
  });
  const setup = page.getByTestId('setup-screen');
  if (trainer) {
    await setup.getByRole('button', { name: 'Connect trainer' }).click();
    // The line puts watts on the effort scale: it needs the rider's FTP.
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const form = page.getByTestId('add-player-form');
    await form.getByLabel('Name').fill('Mirek');
    await form.getByLabel('FTP (W)', { exact: true }).fill('250');
    await form.getByRole('button', { name: 'Add rider' }).click();
  }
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

for (const [device, size, mode] of [
  ['phone-portrait', { width: 390, height: 844 }, 'follow'],
  ['phone-landscape', { width: 844, height: 390 }, 'follow'],
  ['pc', { width: 1280, height: 800 }, 'fixed'],
] as const) {
  test(`axis on ${device}: ${mode} by default, the caption switch changes it, ghost line with a trainer`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(size);
    await ride(page, true);
    const axis = page.getByTestId('timeline');
    await expect(axis).toHaveAttribute('data-mode', mode);
    if (mode === 'follow') {
      // A window of four minutes with the playhead a quarter in (at the start: at the left).
      await expect(axis).toHaveAttribute('data-window', /^\d+-\d+$/);
      const [a, b] = ((await axis.getAttribute('data-window')) ?? '').split('-').map(Number);
      expect(b! - a!).toBe(240);
    } else {
      await expect(axis).not.toHaveAttribute('data-window');
    }
    // The ghost line grows while riding under ERG.
    const ghost = page.getByTestId('ghost-line');
    await expect(ghost).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(async () => Number(await ghost.getAttribute('data-points')), { timeout: 15_000 })
      .toBeGreaterThanOrEqual(3);
    // The line stays inside the axis.
    const track = await axis.locator('[data-testid="timeline-bars"]').boundingBox();
    const line = await ghost.boundingBox();
    expect(line!.x).toBeGreaterThanOrEqual(track!.x - 1);
    await shot(page, `axis-${device}-${mode}`);

    // The switch in the caption: the other mode, and back. Space still pauses afterwards.
    const other = mode === 'follow' ? 'fixed' : 'follow';
    await page.getByTestId('axis-mode').click();
    await expect(axis).toHaveAttribute('data-mode', other);
    await expect(page.getByTestId('ghost-line')).toBeVisible();
    await shot(page, `axis-${device}-${other}`);
    await page.getByTestId('axis-mode').click();
    await expect(axis).toHaveAttribute('data-mode', mode);
    await page.keyboard.press('Space');
    await expect(page.getByTestId('training-screen')).toHaveAttribute('data-status', 'paused');
  });
}

test('no trainer: no ghost line, the axis still follows on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ride(page, false);
  await expect(page.getByTestId('timeline')).toHaveAttribute('data-mode', 'follow');
  await page.waitForTimeout(3000);
  await expect(page.getByTestId('ghost-line')).toHaveCount(0);
});
