import { expect, test } from './fixtures';
import { closeSheet, openPart } from './setup-parts';

// Lighter ride setup (UI audit N-05, N-06, N-07) and the plain mode captions on the start page.
// Pages build only (the UI is the same in both builds).

declare global {
  interface Window {
    __fakeBt?: { pump(nowMs: number): void };
  }
}

// These tests are about the real default bike: a knob without watts.
test.use({ meteredBike: false });

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs on the pages build only');
});

test('a new rider is not asked for FTP on the default bike; the field has a "?" otherwise', async ({
  page,
}) => {
  await page.goto('./#/setup/demo-mixed');
  await openPart(page, 'who');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByTestId('add-player-form')).toBeVisible();
  await expect(page.getByLabel('FTP (W)', { exact: true })).toHaveCount(0);
});

test('a connected trainer is the bike: the button says so and FTP is asked with a "?"', async ({
  page,
}) => {
  await page.goto('./');
  await page.waitForFunction(() => window.__hcBle !== undefined);
  await page.evaluate(() => {
    const fake = window.__hcBle!.installFake();
    window.__fakeBt = fake;
    setInterval(() => fake.pump(Date.now()), 500);
    location.hash = '#/setup/demo-mixed';
  });
  await expect(page.getByTestId('setup-bike')).toContainText('Manual knob');
  await openPart(page, 'bike');
  // A plain knob bike is never offered a trainer: the rider says it is a smart trainer first.
  await expect(page.getByTestId('setup-screen').getByTestId('device-trainer')).toHaveCount(0);
  await closeSheet(page);
  await page.getByTestId('setup-bike-edit').click();
  await page.getByTestId('bike-kind-smart').click();
  await page.getByTestId('bike-next').click();
  await page.getByTestId('bike-ftp-unknown').click();
  await expect(page.getByTestId('bike-wizard')).toBeHidden();
  await openPart(page, 'bike');
  const trainer = page.getByTestId('setup-screen').getByTestId('device-trainer');
  await trainer.getByRole('button', { name: 'Connect trainer' }).click();
  await expect(trainer).toHaveAttribute('data-status', 'connected');
  await expect(page.getByTestId('tile-devices')).toContainText('Trainer connected');
  await openPart(page, 'who');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByLabel('FTP (W)', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Help: FTP/ }).click();
  await expect(page.getByRole('note')).toContainText('hold for an hour');
});

test('start page captions are short and carry no counts', async ({ page }) => {
  await page.goto('./#/');
  await page.getByTestId('first-bike-knob').click();
  const tiles = page.getByTestId('home').locator('a[data-tile]');
  await expect(tiles).toHaveCount(3);
  const text = (await tiles.allInnerTexts()).join(' ');
  expect(text).not.toMatch(/\d{2,}/);
  await expect(tiles.nth(1)).toContainText('Pick a workout and ride right away');
});
