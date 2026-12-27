import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { startFromSetup } from './start-from-setup';
import { openPart } from './setup-parts';

// About the old ride screen (HUD v3), behind the `tabliczka` switch.
test.use({ oldRideScreen: true });

// R9: the block axis follows the ride on a phone and shows all of it on a PC; a quiet icon in the
// control bar (audit A7) changes it; with a smart trainer the ghost line of actual power is drawn over the bars. Fake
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
    await openPart(page, 'bike');
    await setup.getByRole('button', { name: 'Connect trainer' }).click();
    // The line puts watts on the effort scale: it needs the rider's FTP.
    await openPart(page, 'who');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const form = page.getByTestId('add-player-form');
    await form.getByLabel('Name').fill('Mirek');
    const ftp = form.getByLabel('FTP (W)', { exact: true });
    await ftp.fill('250');
    // Enter submits; on a short screen a click on "Add rider" can land while the layout moves.
    await ftp.press('Enter');
    await expect(form).toBeHidden();
  }
  await startFromSetup(page);
  const screenEl = page.getByTestId('training-screen');
  await expect(screenEl).toBeVisible();
  await expect(async () => {
    if ((await screenEl.getAttribute('data-status')) === 'idle') await page.keyboard.press('Space');
    await expect(screenEl).toHaveAttribute('data-status', 'running', { timeout: 1500 });
  }).toPass({ timeout: 20_000 });
}

/** The axis is chosen in the Screen sheet, behind the auto-hidden control bar: wake it first. */
async function pickAxis(page: Page, name: 'Follows the ride' | 'Whole ride'): Promise<void> {
  const sheet = page.getByTestId('sheet-screen');
  await expect(async () => {
    await page.mouse.move(3, 3);
    await page.mouse.move(9, 9);
    if (!(await sheet.isVisible())) await page.getByTestId('ride-screen').click({ timeout: 1500 });
    await expect(sheet).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await sheet.getByRole('radio', { name }).check({ force: true });
  await sheet.getByRole('button', { name: 'Close' }).click();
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
  test(`axis on ${device}: ${mode} by default, the control bar icon changes it, ghost line with a trainer`, async ({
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

    // The Screen sheet: the other mode, and back. Space still pauses afterwards.
    const other = mode === 'follow' ? 'fixed' : 'follow';
    await pickAxis(page, other === 'fixed' ? 'Whole ride' : 'Follows the ride');
    await expect(axis).toHaveAttribute('data-mode', other);
    await expect(page.getByTestId('ghost-line')).toBeVisible();
    await shot(page, `axis-${device}-${other}`);
    await pickAxis(page, mode === 'fixed' ? 'Whole ride' : 'Follows the ride');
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

// Review #200: on a phone in portrait a long caption ("Class: Neon Grid 45 · block 31 of 64 ·
// 24:42 / 45:00 · remaining 20:18") must stay inside the axis panel. The mode switch has left the
// caption for the control bar (audit A7).
for (const size of [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
]) {
  test(`the axis caption fits a ${size.width} px phone with a long caption, no switch in it`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(size);
    await page.goto('./#/setup/class-neon-grid-45?exp=neon-grid-45');
    await openPart(page, 'music');
    await page.getByRole('switch', { name: 'Music in this ride' }).setChecked(false);
    await startFromSetup(page);
    const screenEl = page.getByTestId('training-screen');
    await expect(async () => {
      if ((await screenEl.getAttribute('data-status')) === 'idle')
        await page.keyboard.press('Space');
      await expect(screenEl).toHaveAttribute('data-status', 'running', { timeout: 1500 });
    }).toPass({ timeout: 20_000 });
    // Two-digit blocks of a long ride: the longest caption.
    for (let i = 0; i < 30; i += 1) await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('block-counter')).toContainText('of 64');
    await page.waitForTimeout(300);
    const axis = page.getByTestId('timeline');
    const panel = (await axis.boundingBox())!;
    expect(panel.width).toBeGreaterThan(0);
    await expect(axis.getByTestId('axis-mode')).toHaveCount(0);
    // Nothing in the caption runs past the panel's padding either.
    const overflow = await axis.evaluate((el) => {
      const right =
        el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight);
      const caption = el.firstElementChild as HTMLElement;
      return [...caption.querySelectorAll<HTMLElement>('span, b, button')]
        .filter((n) => n.getBoundingClientRect().width > 0)
        .filter((n) => n.getBoundingClientRect().right > right + 0.5)
        .map((n) => n.textContent);
    });
    expect(overflow).toEqual([]);
  });
}
