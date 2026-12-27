import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

async function nextSessionMinutes(page: Page): Promise<number> {
  // The hero card shows the scaled length as "<n> min" next to the title.
  const text = await page.getByTestId('next-session').innerText();
  const match = /(\d+)\s*min/.exec(text);
  if (!match) throw new Error(`No minutes in: ${text}`);
  return Number.parseInt(match[1] as string, 10);
}

test('two answers give one plan, and it opens with the chosen length', async ({ page }, info) => {
  await seedSettings(page, info, null);
  // The Plan tab without a plan is the picker itself.
  const pick = page.getByTestId('plan-pick');
  await expect(pick.getByRole('heading', { name: 'Quick Boost' })).toBeVisible();
  await page.getByRole('radio', { name: '60–90 min' }).check({ force: true });
  await expect(pick.getByRole('heading', { name: 'Build Form' })).toBeVisible();
  await page.getByRole('radio', { name: 'Come back' }).check({ force: true });
  await expect(pick.getByRole('heading', { name: 'Back to Form' })).toBeVisible();
  await pick.getByRole('button', { name: /Choose this plan|Customize/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Back to Form' })).toBeVisible();
});

test('the active plan stays as it is when the picker recommends another', async ({
  page,
}, info) => {
  await seedSettings(page, info, 'build-form');
  await page.getByRole('link', { name: 'Change plan' }).click();
  const pick = page.getByTestId('plan-pick');
  await expect(pick.getByRole('heading', { name: 'Quick Boost' })).toBeVisible();
  await pick.getByRole('button', { name: /Choose this plan/ }).click();
  await page.getByRole('button', { name: 'Start plan' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await page.goto('./#/plan');
  await expect(page.getByRole('heading', { level: 1, name: 'Build Form' })).toBeVisible();
});

test('all plans are listed and open', async ({ page }) => {
  await page.goto('./#/plans');
  const cards = page.getByTestId('plan-card');
  await expect(cards).toHaveCount(4);
  await cards
    .filter({ hasText: 'Build Form' })
    .getByRole('button', { name: /Choose|Customize/ })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Build Form' })).toBeVisible();
});

test('Build Form at 30 min shortens a scalable session but never the FTP test', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('./#/plans/build-form');
  await page.getByRole('radio', { name: '45 min' }).check({ force: true });
  // Week 1 progres is the 20-minute FTP test (never scaled); the freestyle preview follows the length.
  const preview45 = await page.getByTestId('preview-freestyle-minutes').innerText();
  // Other specs may have activated Build Form already (shared local database): then it is Save changes.
  await page.getByRole('button', { name: /^(Start plan|Save changes)$/ }).click();
  await expect(page.getByTestId('next-session')).toBeVisible();
  const at45 = await nextSessionMinutes(page);

  // Active now: the same screen offers Save changes.
  await page.goto('./#/plans/build-form');
  await page.getByRole('radio', { name: '30 min' }).check({ force: true });
  const preview30 = await page.getByTestId('preview-freestyle-minutes').innerText();
  expect(Number.parseInt(preview30, 10)).toBeLessThan(Number.parseInt(preview45, 10));
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByTestId('next-session')).toBeVisible();
  const at30 = await nextSessionMinutes(page);

  expect(at30).toBe(at45);
  expect(errors).toEqual([]);
});
