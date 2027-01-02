import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { openPart } from './setup-parts';

// Bike setup (review v3 V9): first the bike, then only what fits it. One test per bike kind:
// the bike chosen in Settings decides the card, the questions and which devices the ride setup
// offers. Pages build only (the UI is the same in both builds).

declare global {
  interface Window {
    __fakeBt?: { pump(nowMs: number): void };
  }
}

// A fresh profile: the plain knob bike without watts.
test.use({ meteredBike: false });

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs on the pages build only');
});

async function openWithFake(page: Page, hash: string): Promise<void> {
  // In place before the app renders: installed later, a fast first render has already settled on
  // "no Bluetooth in this browser" and never offers a device.
  await page.addInitScript(() => localStorage.setItem('hypercycling.e2e.fakeBluetooth', '{}'));
  await page.goto('./');
  await page.waitForFunction(() => window.__hcBle?.fake !== undefined);
  await page.evaluate((h) => {
    const fake = window.__hcBle!.fake!;
    window.__fakeBt = fake;
    setInterval(() => fake.pump(Date.now()), 500);
    location.hash = h;
  }, hash);
}

async function chooseBike(page: Page, kind: 'knob' | 'knobPower' | 'smart'): Promise<void> {
  await page.getByTestId('bike-redo').click();
  await page.getByTestId(`bike-kind-${kind}`).click();
  await page.getByTestId('bike-next').click();
  const details = page.getByTestId('bike-details');
  await expect(details).toBeVisible();
  if (kind === 'smart') await expect(page.getByTestId('bike-cadence')).toHaveCount(0);
  else await expect(page.getByTestId('bike-cadence')).toBeVisible();
  if (kind === 'knob') await expect(page.getByTestId('bike-ftp')).toHaveCount(0);
  else await expect(page.getByTestId('bike-ftp-unknown')).toBeVisible();
  await page.getByTestId('bike-next').click();
  await expect(page.getByTestId('bike-wizard')).toBeHidden();
  await expect(page.getByTestId('bike-card')).toHaveAttribute('data-kind', kind);
}

test('knob bike: no trainer anywhere, only the heart rate strap', async ({ page }) => {
  await openWithFake(page, '#/settings?section=equipment');
  await expect(page.getByTestId('bike-card')).toHaveAttribute('data-kind', 'knob');
  await chooseBike(page, 'knob');
  const devices = page.getByTestId('equipment-devices');
  await expect(devices.getByTestId('device-hr')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connect trainer' })).toHaveCount(0);
  await page.getByTestId('equipment-diagnostics').locator('summary').click();
  await expect(page.getByTestId('trainer-test-open')).toHaveCount(0);

  await page.evaluate(() => (location.hash = '#/setup/demo-mixed'));
  await openPart(page, 'bike');
  const setup = page.getByTestId('setup-screen').getByTestId('devices');
  await expect(setup.getByTestId('device-hr')).toBeVisible();
  await expect(setup.getByTestId('device-trainer')).toHaveCount(0);
  await expect(page.getByTestId('trainer-test-link')).toHaveCount(0);
});

test('knob + power meter: the trainer row is offered for the meter', async ({ page }) => {
  await openWithFake(page, '#/settings?section=equipment');
  await chooseBike(page, 'knobPower');
  await expect(page.getByTestId('bike-card')).toContainText('Bike with a power meter');
  await page.evaluate(() => (location.hash = '#/setup/demo-mixed'));
  await openPart(page, 'bike');
  const setup = page.getByTestId('setup-screen').getByTestId('devices');
  await expect(setup.getByRole('button', { name: 'Connect trainer' })).toBeVisible();
});

test('smart trainer: connect it on the setup, the test link is there', async ({ page }) => {
  await openWithFake(page, '#/settings?section=equipment');
  await chooseBike(page, 'smart');
  await page.evaluate(() => (location.hash = '#/setup/demo-mixed'));
  await openPart(page, 'bike');
  const trainer = page.getByTestId('setup-screen').getByTestId('device-trainer');
  await trainer.getByRole('button', { name: 'Connect trainer' }).click();
  await expect(trainer).toHaveAttribute('data-status', 'connected');
  await expect(page.getByTestId('trainer-test-link')).toBeVisible();
});
