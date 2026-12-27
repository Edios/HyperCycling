import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { startFromSetup } from './start-from-setup';
import { openPart } from './setup-parts';

// T1 test mode: Settings → About → Test mode switches this device to a demo profile with
// simulated devices and a ×10 ride clock. A scenario prepares the setup in one tap; the rider's
// own data (IndexedDB `spinning-tutor`, its localStorage and sessionStorage keys) is never touched.
// Pages build only (IndexedDB on both sides).

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
});

/** Players stored in an IndexedDB database of this origin (empty when it has none). */
function playerIds(page: Page, dbName: string): Promise<string[]> {
  return page.evaluate(
    (name) =>
      new Promise<string[]>((resolve, reject) => {
        const req = indexedDB.open(name);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('players')) {
            db.close();
            resolve([]);
            return;
          }
          const all = db.transaction('players').objectStore('players').getAllKeys();
          all.onsuccess = () => {
            db.close();
            resolve(all.result.map(String));
          };
          all.onerror = () => reject(all.error);
        };
      }),
    dbName,
  );
}

const seconds = (clock: string): number => {
  const [m, s] = clock.trim().split(':').map(Number);
  return (m ?? 0) * 60 + (s ?? 0);
};

test('test mode rides a demo profile at ×10 and leaves the rider data alone', async ({ page }) => {
  // The rider's own data: the real database, a localStorage key and, in sessionStorage (which
  // survives the reloads into and out of test mode), the last result and an unfinished ride.
  await page.goto('./#/profile');
  await page.evaluate(() => {
    localStorage.setItem('hypercycling.music.log', 'rider-log');
    sessionStorage.setItem('hypercycling.lastResult', 'rider-result');
    sessionStorage.setItem('hypercycling.rideBuffer', 'rider-buffer');
  });
  const riderBefore = await playerIds(page, 'spinning-tutor');
  const riderKeys = () =>
    page.evaluate(() => [
      localStorage.getItem('hypercycling.music.log'),
      sessionStorage.getItem('hypercycling.lastResult'),
      sessionStorage.getItem('hypercycling.rideBuffer'),
    ]);

  await page.goto('./#/settings?section=testMode');
  await page.getByTestId('test-mode-enter').click();
  const scenarios = page.getByTestId('scenarios-page');
  await expect(scenarios).toBeVisible();
  await expect(page.getByTestId('test-mode-badge')).toContainText('×10');
  await expect(scenarios.locator('li[data-testid^="scenario-"]')).toHaveCount(8);
  // The demo profile does not see the rider's keys.
  expect(await riderKeys()).toEqual([null, null, null]);

  // One tap: the smart trainer scenario connects the simulated trainer and strap.
  await page.getByTestId('scenario-start-smartErg').click();
  const setup = page.getByTestId('setup-screen');
  await expect(setup).toBeVisible();
  await openPart(page, 'bike');
  await expect(page.getByTestId('device-trainer-state')).toContainText(/connected/i);
  await startFromSetup(page);
  const ride = page.getByTestId('training-screen');
  await expect(async () => {
    if ((await ride.getAttribute('data-status')) === 'idle') await page.keyboard.press('Space');
    await expect(ride).toHaveAttribute('data-status', 'running', { timeout: 1500 });
  }).toPass({ timeout: 20_000 });

  // Ten times faster: three real seconds take far more than three off the block timer.
  const timer = page.getByTestId('block-timer-value').first();
  const before = seconds(await timer.innerText());
  await page.waitForTimeout(3000);
  const after = seconds(await timer.innerText());
  expect(before - after).toBeGreaterThanOrEqual(15);

  // ×1 from the badge, mid-ride: now the timer runs at real time.
  await page.getByTestId('test-mode-speed').click();
  await expect(page.getByTestId('test-mode-speed')).toHaveText('×1');
  const slowBefore = seconds(await timer.innerText());
  await page.waitForTimeout(2000);
  expect(slowBefore - seconds(await timer.innerText())).toBeLessThanOrEqual(4);

  // End the ride (the summary of the demo profile), back to the scenarios from the badge.
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').getByRole('button', { name: 'End and see summary' }).click();
  await expect(page.getByTestId('summary-status')).toBeVisible();
  await page.getByRole('link', { name: /Test mode: demo profile/ }).click();

  // The checklist and its export.
  await expect(scenarios).toBeVisible();
  await page.getByTestId('check-smartErg-c1').click();
  await expect(page.getByTestId('check-smartErg-c1')).toHaveAttribute('data-verdict', 'ok');
  await page.getByTestId('check-smartErg-c2').click();
  await page.getByTestId('check-smartErg-c2').click();
  await expect(page.getByTestId('check-smartErg-c2')).toHaveAttribute('data-verdict', 'fail');
  await page.getByTestId('note-smartErg').fill('ERG ok');
  const download = page.waitForEvent('download');
  await page.getByTestId('test-export-download').click();
  const file = await download;
  const text = await (await file.createReadStream()).toArray();
  const md = Buffer.concat(text).toString('utf8');
  expect(md).toContain('## Smart trainer in ERG, solo');
  expect(md).toContain('- ✓ The trainer connects and ERG sets the watts of the workout');
  expect(md).toContain('- ✗ Power and cadence from the trainer change live');
  expect(md).toContain('**Note:** ERG ok');

  // The demo profile lives in its own database; the rider's has no demo riders.
  expect(await playerIds(page, 'hypercycling-test-profile')).toContain('test-me');
  expect(await playerIds(page, 'spinning-tutor')).toEqual(riderBefore);

  // Off again: the rider's profile, their own keys unchanged, no badge, no Scenarios page.
  await page.getByTestId('test-mode-leave').click();
  await expect(page.getByTestId('settings-screen')).toBeVisible();
  await expect(page.getByTestId('test-mode-badge')).toHaveCount(0);
  // The test ride wrote its own last result and ride buffer; the rider's are as they were.
  expect(await riderKeys()).toEqual(['rider-log', 'rider-result', 'rider-buffer']);
  expect(await playerIds(page, 'spinning-tutor')).toEqual(riderBefore);
  await page.goto('./#/test');
  await expect(page.getByTestId('scenarios-page')).toHaveCount(0);
});
