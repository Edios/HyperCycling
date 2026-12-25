import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

/** The active plan as it is stored (HTTP API or IndexedDB), not as the screen shows it. */
async function storedPlan(page: Page, info: TestInfo): Promise<string | undefined> {
  if (info.project.name.startsWith('local')) {
    const res = await page.request.get('/api/settings');
    return ((await res.json()) as { activePlanId?: string }).activePlanId;
  }
  return page.evaluate(
    () =>
      new Promise<string | undefined>((resolve, reject) => {
        const open = indexedDB.open('spinning-tutor');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const get = db.transaction('singletons').objectStore('singletons').get('settings');
          get.onerror = () => reject(get.error);
          get.onsuccess = () => {
            db.close();
            resolve((get.result as { activePlanId?: string } | undefined)?.activePlanId);
          };
        };
      }),
  );
}

test('Leave plan asks first, then drops the plan', async ({ page }, info) => {
  await seedSettings(page, info, 'build-form');
  const open = page.getByRole('button', { name: 'Leave plan' });
  await open.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Stay on the plan' }).click();
  await page.reload();
  await open.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Leave plan' }).click();
  await expect(page.getByTestId('plan-empty')).toBeVisible();
  // The screen changes at once and saves in the background: a reload before the save would lose it.
  await expect.poll(() => storedPlan(page, info)).toBeUndefined();
  await page.reload();
  await expect(page.getByTestId('plan-empty')).toBeVisible();
});

test('Clear all data needs two confirmations and then empties the app', async ({ page }) => {
  await page.goto('./#/players');
  const form = page.getByTestId('add-player-form');
  await form.getByLabel('Name').fill('Ola');
  await form.getByLabel('FTP (W)', { exact: true }).fill('200');
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Ola').first()).toBeVisible();

  await page.goto('./#/settings?section=data');
  await page.getByRole('button', { name: 'Clear all data' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export data first' }).click();
  await download;
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await page.goto('./#/players');
  await expect(page.getByText('Ola').first()).toBeVisible();

  await page.goto('./#/settings?section=data');
  await page.getByRole('button', { name: 'Clear all data' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  const reloaded = page.waitForEvent('load');
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await reloaded;
  await page.goto('./#/players');
  await expect(page.getByText('Ola')).toHaveCount(0);
});
