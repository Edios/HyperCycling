import { expect, test } from './fixtures';
import { openPart } from './setup-parts';

// The matched music is kept on the device (Soundtrack Match PR 5). Pages build only: its own
// IndexedDB per test.

async function toWizard(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('./#/freestyle');
  await page.getByRole('searchbox').fill('Climbs to Music');
  await page.getByTestId('workout-card').first().click();
  await page.getByTestId('workout-match-music').click();
  await expect(page.getByTestId('soundtrack-wizard')).toBeVisible();
}

// The screen changes before the write is done, and a reload in between drops the write: wait for the
// storage itself before reloading.
async function expectStoredPlans(
  page: import('@playwright/test').Page,
  info: import('@playwright/test').TestInfo,
  count: number,
): Promise<void> {
  await expect
    .poll(async () => {
      if (info.project.name.startsWith('local')) {
        const res = await page.request.get('/api/soundtrack-plans');
        return ((await res.json()) as unknown[]).length;
      }
      return page.evaluate(
        () =>
          new Promise<number>((resolve, reject) => {
            const open = indexedDB.open('spinning-tutor');
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const db = open.result;
              const get = db.transaction('soundtrackPlans').objectStore('soundtrackPlans').count();
              get.onsuccess = () => {
                db.close();
                resolve(get.result);
              };
              get.onerror = () => reject(get.error);
            };
          }),
      );
    })
    .toBe(count);
}

// Runs on both builds: the local one reads the plan from the server (/api, SQLite), the pages
// one from IndexedDB. No saved plan is the normal state and must not log an error.
test('a ride setup of a workout without a saved music plan logs no error in the console', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  const requests: { url: string; status: number }[] = [];
  page.on('response', (r) => {
    if (r.url().includes('soundtrack-plans')) requests.push({ url: r.url(), status: r.status() });
  });
  await page.goto('./#/setup/music-climbs');
  await expect(page.getByTestId('setup-screen')).toBeVisible();
  await openPart(page, 'music');
  await expect(page.getByTestId('setup-soundtrack')).toHaveAttribute('data-state', 'none');
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
  // On the local build the lookup is a real request and it is not a failed one.
  for (const r of requests) expect(r.status, r.url).toBeLessThan(400);
});

test('the matched music is saved on the device: it is there after a reload, until it is removed', async ({
  page,
}, info) => {
  await toWizard(page);
  await page.getByTestId('soundtrack-next').click();
  await page.getByTestId('soundtrack-next').click();
  await page.getByRole('button', { name: 'To the ride' }).click();
  await openPart(page, 'music');
  const row = page.getByTestId('setup-soundtrack');
  await expect(row).toHaveAttribute('data-state', 'ready');
  const chosen = (await row.getByRole('button', { name: /^Chosen songs/ }).textContent()) ?? '';
  expect(chosen).toMatch(/Chosen songs \(\d+\)/);
  // A reload forgets the page, not the device: the songs are found again.
  await expectStoredPlans(page, info, 1);
  await page.reload();
  await expect(page.getByTestId('setup-screen')).toBeVisible();
  await openPart(page, 'music');
  await expect(page.getByTestId('setup-soundtrack')).toHaveAttribute('data-state', 'ready');
  await expect(
    page.getByTestId('setup-soundtrack').getByRole('button', { name: /^Chosen songs/ }),
  ).toHaveText(chosen);
  await expect(page.getByRole('radio', { name: 'Automatic' })).toBeEnabled();
  // Removing (under the opened list of songs) deletes the saved plan too.
  await page.getByRole('button', { name: /^Chosen songs/ }).click();
  await page.getByTestId('setup-match-remove').click();
  await expect(page.getByTestId('setup-soundtrack')).toHaveAttribute('data-state', 'none');
  await expectStoredPlans(page, info, 0);
  await page.reload();
  await openPart(page, 'music');
  await expect(page.getByTestId('setup-soundtrack')).toHaveAttribute('data-state', 'none');
});

test('Music switched to Automatic without songs matches them, lists them and keeps them', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./#/setup/music-climbs');
  await openPart(page, 'music');
  const row = page.getByTestId('setup-soundtrack');
  await expect(row).toHaveAttribute('data-state', 'none');
  const auto = page.getByRole('radio', { name: 'Automatic' });
  await expect(auto).toBeEnabled();
  await auto.check({ force: true });
  await expect(row).toHaveAttribute('data-state', 'ready');
  await expect(auto).toBeChecked();
  const chosen = row.getByRole('button', { name: /^Chosen songs \(\d+\)$/ });
  await expect(chosen).toHaveAttribute('aria-expanded', 'false');
  await chosen.click();
  const count = Number(/\((\d+)\)/.exec((await chosen.textContent()) ?? '')?.[1]);
  expect(count).toBeGreaterThan(0);
  await expect(page.getByTestId('setup-song-list').getByRole('listitem')).toHaveCount(count);
  // Kept on the device like a plan from "Match music".
  await expectStoredPlans(page, info, 1);
  await page.reload();
  await openPart(page, 'music');
  await expect(page.getByTestId('setup-soundtrack')).toHaveAttribute('data-state', 'ready');
  // Leave the worker's database as found (the local project shares it between tests).
  await page.getByRole('button', { name: /^Chosen songs/ }).click();
  await page.getByTestId('setup-match-remove').click();
  await expect(page.getByTestId('setup-soundtrack')).toHaveAttribute('data-state', 'none');
  expect(errors).toEqual([]);
});
