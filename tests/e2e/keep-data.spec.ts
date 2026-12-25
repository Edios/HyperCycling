import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';
import { startFromSetup } from './start-from-setup';

// The data lives in the browser only in the pages build; the local server has its own backups.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'pages', 'pages build only: data in the browser');
});

/** Four rides as an older version stored them, with nothing remembered about copies. */
async function seedRides(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('spinning-tutor');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('sessionLogs', 'readwrite');
          for (let day = 1; day <= 4; day++) {
            const at = `2026-01-0${day}T10:00:00.000Z`;
            tx.objectStore('sessionLogs').put({
              id: `old-${day}`,
              workoutId: 'demo-mixed',
              startedAt: at,
              endedAt: at,
              riddenSec: 1800,
              completed: true,
              playerIds: [],
              config: { background: 'basic', hud: 'solo', playerIds: [], music: false },
            });
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
}

async function rideAndEnd(page: Page): Promise<void> {
  await page.goto('./#/setup/demo-mixed');
  await startFromSetup(page);
  const training = page.getByTestId('training-screen');
  await page.keyboard.press('Space');
  await expect(training).toHaveAttribute('data-status', 'countdown');
  await page.clock.runFor(3200);
  await expect(training).toHaveAttribute('data-status', 'running');
  await page.clock.runFor(5000);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').getByRole('button', { name: 'End and see summary' }).click();
  await expect(page.getByTestId('summary-screen')).toBeVisible();
}

test('the fifth ride without a copy offers one, and Settings remembers the export', async ({
  page,
}, info) => {
  await page.clock.install();
  await seedSettings(page, info, null);
  await seedRides(page);
  await rideAndEnd(page);
  const reminder = page.getByTestId('backup-reminder');
  await expect(reminder).toContainText('Rides since the last copy: 5');
  const download = page.waitForEvent('download');
  await reminder.getByRole('button', { name: 'Save a copy' }).click();
  expect((await download).suggestedFilename()).toMatch(/^hypercycling-.*\.json$/);
  await expect(reminder).toContainText('Copy saved');

  await page.goto('./#/settings?section=data');
  await expect(page.getByTestId('last-export')).toBeVisible();
  await expect(page.getByTestId('data-lasting')).toBeVisible();

  // The next ride is the first without a copy: no reminder.
  await rideAndEnd(page);
  await expect(page.getByTestId('summary-back')).toBeVisible();
  await page.clock.runFor(1000);
  await expect(reminder).toHaveCount(0);
});
