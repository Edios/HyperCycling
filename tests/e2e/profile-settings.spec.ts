import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

async function addMe(page: Page, name: string, ftp: string): Promise<void> {
  await page.goto('./#/players');
  const form = page.getByTestId('add-player-form');
  await form.getByLabel('Name').fill(name);
  await form.getByLabel('FTP (W)', { exact: true }).fill(ftp);
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByTestId('player-row').filter({ hasText: name })).toBeVisible();
  await page.getByRole('button', { name: `This is me: ${name}` }).click();
  await expect(
    page.getByRole('button', { name: `This is me: ${name}`, pressed: true }),
  ).toBeVisible();
}

test('profile: my FTP, weight and max heart rate, W/kg, and the way to the devices', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  const name = `Me-${Date.now()}`;
  await addMe(page, name, '240');

  await page.getByTestId('nav-profile').click();
  await expect(page.getByTestId('profile-screen')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  const form = page.getByTestId('my-data');
  await expect(form.getByLabel('FTP (W)', { exact: true })).toHaveValue('240');
  await form.getByLabel(/Weight \(kg\)/).fill('80');
  await form.getByLabel(/Max heart rate/).fill('186');
  await expect(page.getByTestId('profile-wkg')).toHaveText(/3\.0 W\/kg/);
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(form.getByText('Saved.')).toBeVisible();

  // Stored on the player: a reload shows it, and Players keeps the max heart rate.
  await page.reload();
  await expect(page.getByTestId('my-data').getByLabel(/Weight \(kg\)/)).toHaveValue('80');
  await expect(page.getByTestId('profile-people')).toContainText(name);
  await page.goto('./#/players');
  await expect(page.getByTestId('player-row').filter({ hasText: name })).toContainText('186');

  // The bike and devices card opens Settings on Devices.
  await page.goto('./#/profile');
  await page.getByTestId('profile-devices').click();
  await expect(page.getByTestId('settings-screen')).toBeVisible();
  await expect(page.getByTestId('settings-tab-devices')).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('equipment-devices')).toBeVisible();
  expect(errors).toEqual([]);
});

test('settings: one section at a time, a link back to the Profile, old links still work', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./#/settings');
  await expect(page.getByTestId('settings-tab-devices')).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('settings-equipment')).toBeVisible();
  await expect(page.getByTestId('settings-general')).toHaveCount(0);

  // PC: the section list sits left of the content.
  const nav = page.getByRole('navigation', { name: 'Settings sections' });
  const navBox = await nav.boundingBox();
  const bodyBox = await page.getByTestId('settings-equipment').boundingBox();
  expect(navBox && bodyBox).toBeTruthy();
  expect(bodyBox!.x).toBeGreaterThan(navBox!.x + navBox!.width - 1);

  await page.getByTestId('settings-tab-sound').click();
  await expect(page).toHaveURL(/section=sound/);
  await expect(page.getByTestId('settings-sound')).toBeVisible();
  await expect(page.getByTestId('settings-music')).toBeVisible();
  await expect(page.getByTestId('settings-equipment')).toHaveCount(0);

  await page.getByTestId('settings-profile-hint').getByRole('link', { name: 'Profile' }).click();
  await expect(page.getByTestId('profile-screen')).toBeVisible();

  // An old single-page link opens the section holding that block.
  await page.goto('./#/settings?section=zones');
  await expect(page.getByTestId('settings-tab-screen')).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('zones-table')).toBeVisible();
});

test('settings on a phone: the sections are chips above the content', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#/settings');
  const nav = page.getByRole('navigation', { name: 'Settings sections' });
  const navBox = await nav.boundingBox();
  const bodyBox = await page.getByTestId('settings-equipment').boundingBox();
  expect(navBox && bodyBox).toBeTruthy();
  expect(bodyBox!.y).toBeGreaterThan(navBox!.y + navBox!.height - 1);
  await nav.getByRole('button', { name: 'General' }).click();
  await expect(page.getByTestId('settings-general')).toBeVisible();
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(390);
});
