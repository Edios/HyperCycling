import { expect, test } from './fixtures';
import { startFromSetup } from './start-from-setup';
import { openPart } from './setup-parts';

// Cadence coach: a ride of a cadence workout with a (simulated) trainer is judged by rhythm; the
// summary shows the share of time in the band, the best streak and a chart of cadence vs target.
// Test mode supplies the simulated trainer and the ×10 clock. Pages build only.

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
});

test('a cadence-coach ride with a trainer is scored on rhythm in the summary', async ({ page }) => {
  await page.goto('./#/settings?section=testMode');
  await page.getByTestId('test-mode-enter').click();
  await expect(page.getByTestId('scenarios-page')).toBeVisible();
  await page.getByTestId('scenario-start-cadenceCoach').click();
  await expect(page.getByTestId('setup-screen')).toBeVisible();
  await openPart(page, 'bike');
  await expect(page.getByTestId('device-trainer-state')).toContainText(/connected/i);
  await startFromSetup(page);
  const ride = page.getByTestId('training-screen');
  await expect(async () => {
    if ((await ride.getAttribute('data-status')) === 'idle') await page.keyboard.press('Space');
    await expect(ride).toHaveAttribute('data-status', 'running', { timeout: 1500 });
  }).toPass({ timeout: 20_000 });

  // With a trainer the HUD shows the live cadence (and its bar); the simulated trainer pedals on
  // the block's target.
  await expect(page.getByTestId('rpm-value-number')).toBeVisible();
  // The rhythm readout under the cadence bar follows the ride: share, streak and best streak.
  const line = page.getByTestId('rhythm-line');
  await expect(line).toBeVisible();
  await expect(page.getByTestId('rhythm-live-pct')).toHaveText(/Rhythm \d+ %/, { timeout: 15_000 });
  await page.waitForTimeout(6000);
  await expect(page.getByTestId('rhythm-live-best')).toHaveText(/best \d+:\d{2}/);

  await page.keyboard.press('Escape');
  await page.getByRole('dialog').getByRole('button', { name: 'End and see summary' }).click();
  const card = page.getByTestId('summary-rhythm');
  await expect(card).toBeVisible();
  const pct = Number((await page.getByTestId('rhythm-pct').innerText()).replace(/\D/g, ''));
  expect(pct).toBeGreaterThanOrEqual(80);
  await expect(page.getByTestId('rhythm-best')).toHaveText(/^\d+:\d{2}$/);
  await expect(page.getByTestId('rhythm-chart')).toBeVisible();
  await expect(page.getByTestId('rhythm-no-sensor')).toHaveCount(0);
});

test('without a trainer the summary says there is no rhythm score', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => {
    location.hash = '#/setup/cadence-wave';
  });
  await expect(page.getByTestId('setup-screen')).toBeVisible();
  await startFromSetup(page);
  const ride = page.getByTestId('training-screen');
  await expect(async () => {
    if ((await ride.getAttribute('data-status')) === 'idle') await page.keyboard.press('Space');
    await expect(ride).toHaveAttribute('data-status', 'running', { timeout: 1500 });
  }).toPass({ timeout: 20_000 });
  await page.waitForTimeout(2000);
  // No cadence source: the pulsing ring guides, nothing is scored, no readout.
  await expect(page.getByTestId('rhythm-line')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').getByRole('button', { name: 'End and see summary' }).click();
  await expect(page.getByTestId('rhythm-no-sensor')).toBeVisible();
  await expect(page.getByTestId('rhythm-pct')).toHaveCount(0);
});

// Review #246: in Column on a phone held sideways the rhythm line pushed the ERG intensity buttons
// out of their tile - a tap on their centre missed.
test('phone sideways, Column: the ERG buttons keep their room', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto('./#/settings?section=testMode');
  await page.getByTestId('test-mode-enter').click();
  await page.getByTestId('scenario-start-cadenceCoach').click();
  await openPart(page, 'bike');
  await expect(page.getByTestId('device-trainer-state')).toContainText(/connected/i);
  await startFromSetup(page);
  const ride = page.getByTestId('training-screen');
  await expect(async () => {
    if ((await ride.getAttribute('data-status')) === 'idle') await page.keyboard.press('Space');
    await expect(ride).toHaveAttribute('data-status', 'running', { timeout: 1500 });
  }).toPass({ timeout: 20_000 });
  const hud = page.locator('[data-hud]');
  await expect(async () => {
    if ((await hud.getAttribute('data-layout')) !== 'column') await page.keyboard.press('KeyH');
    await expect(hud).toHaveAttribute('data-layout', 'column', { timeout: 400 });
  }).toPass({ timeout: 10_000 });
  // The readout is there once there is something to say; the woken controls take its place.
  await expect(page.getByTestId('rhythm-live-pct')).toHaveText(/\d+ %/, { timeout: 15_000 });
  await expect(page.getByTestId('rhythm-line')).toBeVisible({ timeout: 10_000 });
  await page.mouse.move(300, 5);
  await page.mouse.move(309, 9);
  await expect(page.getByTestId('controls')).toHaveAttribute('data-hidden', 'false');
  await expect(page.getByTestId('rhythm-line')).toBeHidden();
  for (const id of ['erg-easier', 'erg-harder']) {
    const hit = await page.getByTestId(id).evaluate((button) => {
      const r = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
    expect(hit, `a tap on the centre of ${id}`).toBe(true);
  }
});
