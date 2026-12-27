import type { Page } from '@playwright/test';
import type { Settings } from '../../src/domain/settings';
import { expect, test } from './fixtures';
import { startFromSetup } from './start-from-setup';
import { openPart } from './setup-parts';

// The second ride opens with the first one's choices. Start opens the ride screen on its own Start
// button, which is not pressed, so no sound is ever played.

/** Whether any bike's memory with the coach cues off is committed to the browser's storage. */
function storedCoachOff(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      new Promise<boolean>((resolve, reject) => {
        const open = indexedDB.open('spinning-tutor');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const get = db.transaction('singletons').objectStore('singletons').get('settings');
          get.onerror = () => reject(get.error);
          get.onsuccess = () => {
            db.close();
            const memories = (get.result as Settings | undefined)?.rideMemory;
            resolve(Object.values(memories ?? {}).some((ride) => ride.coach === false));
          };
        };
      }),
  );
}

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'pages', 'pages build only: needs its own storage');
});

test('the second ride has the same choices', async ({ page }) => {
  await page.goto('./#/setup/demo-mixed');
  await openPart(page, 'signals');
  const coach = page.getByRole('switch', { name: 'On-screen cues' });
  await expect(coach).toBeChecked();
  await coach.click();
  await openPart(page, 'screen');
  await page.getByRole('button', { name: 'World', exact: true }).click();
  await startFromSetup(page);
  await expect(page).toHaveURL(/#\/train/);
  // The save is not awaited by Start: a reload right away could cut it off.
  await expect.poll(() => storedCoachOff(page)).toBe(true);

  await page.goto('./#/setup/demo-mixed');
  await page.reload();
  await openPart(page, 'signals');
  await expect(page.getByRole('switch', { name: 'On-screen cues' })).not.toBeChecked();
  await openPart(page, 'screen');
  await expect(
    page.getByRole('button', { name: 'World', exact: true, pressed: true }),
  ).toBeVisible();
});
