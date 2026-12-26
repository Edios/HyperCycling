import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// A really fresh profile: the plain default bike, no stored settings, people or rides.
test.use({ meteredBike: false, viewport: { width: 390, height: 844 } });

async function freshStart(page: Page): Promise<void> {
  await page.goto('./#/');
  await expect(page.getByTestId('first-visit')).toBeVisible();
}

async function cleanRider(page: Page, local: boolean): Promise<void> {
  if (!local) return;
  for (const name of ['players', 'session-logs', 'plan-progress']) {
    const res = await page.request.get(`/api/${name}`);
    for (const row of (await res.json()) as { id: string }[]) {
      await page.request.delete(`/api/${name}/${encodeURIComponent(row.id)}`);
    }
  }
}

// The local server keeps one database per worker: a rider made here must not reach the next test.
test.beforeEach(async ({ page }, info) => {
  await cleanRider(page, info.project.name.startsWith('local'));
});
test.afterEach(async ({ page }, info) => {
  await cleanRider(page, info.project.name.startsWith('local'));
});

test('indoor bike: one tap and Start is there, never asked again', async ({ page }) => {
  await freshStart(page);
  await page.getByTestId('first-bike-knob').click();
  await expect(page.getByTestId('home-today')).toBeVisible();
  await expect(page.getByTestId('start-bike')).toHaveAttribute('data-kind', 'knob');
  await page.reload();
  await expect(page.getByTestId('home-today')).toBeVisible();
  await expect(page.getByTestId('first-visit')).toHaveCount(0);
});

test('bike with a power meter: an unknown FTP takes 100 / 150 / 200 W', async ({ page }) => {
  await freshStart(page);
  await page.getByTestId('first-bike-knobPower').click();
  await page.getByTestId('first-ftp-unknown').click();
  for (const w of [100, 150, 200]) {
    await expect(page.getByTestId(`first-ftp-${w}`)).toContainText(`${w} W`);
  }
  await expect(page.getByText('You can change it later.')).toBeVisible();
  await page.getByTestId('first-ftp-150').click();
  await expect(page.getByTestId('start-bike')).toHaveAttribute('data-kind', 'knobPower');
  await page.goto('./#/profile');
  await expect(page.locator('main, [data-testid="app-frame"]').first()).toContainText('150');
});

test('smart trainer: connect or later, then FTP; the bike changes from the top of Start', async ({
  page,
}) => {
  await freshStart(page);
  await page.getByTestId('first-bike-smart').click();
  await page.getByTestId('first-connect-next').click();
  await page.getByTestId('first-ftp').fill('210');
  await page.getByTestId('first-ftp-next').click();
  const bike = page.getByTestId('start-bike');
  await expect(bike).toHaveAttribute('data-kind', 'smart');
  await bike.click();
  // Someone with an FTP is not asked for it again.
  await page.getByTestId('first-bike-knobPower').click();
  await expect(bike).toHaveAttribute('data-kind', 'knobPower');
});
