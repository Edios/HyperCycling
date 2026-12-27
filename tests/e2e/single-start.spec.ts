import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';
import { closeSheet, openPart } from './setup-parts';

/**
 * Redesign V3 stage 3b: one Start. Setup's Start counts down (3 s on a phone, 10 s on a big
 * screen) with "Start now" and "Cancel"; a group waits in the waiting room; "Ride" on the Start
 * screen goes straight on when nothing is missing.
 */
const training = (page: Page) => page.getByTestId('training-screen');
const countdown = (page: Page) => page.getByTestId('countdown');
const start = (page: Page) => page.getByTestId('start');

async function watchForSetup(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { setupDrawn: boolean };
    w.setupDrawn = false;
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="setup-screen"]')) w.setupDrawn = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
}
const setupDrawn = (page: Page): Promise<boolean> =>
  page.evaluate(() => (window as unknown as { setupDrawn: boolean }).setupDrawn);

async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.screenshot({ path: info.outputPath(`${name}.png`) });
}

async function openSetup(page: Page): Promise<void> {
  await page.goto('./#/setup/demo-mixed');
  await expect(page.getByTestId('setup-screen')).toBeVisible();
}

test.describe('computer', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test('10 s countdown; Cancel returns to setup; "Start now" rides at once', async ({
    page,
  }, info) => {
    await openSetup(page);
    await start(page).click();
    await expect(countdown(page)).toHaveText(/^(10|9)$/);
    await shot(page, info, 'pc-countdown');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(/#\/setup\/demo-mixed$/);

    await start(page).click();
    await page.getByRole('button', { name: 'Start now' }).click();
    await expect(training(page)).toHaveAttribute('data-status', 'running');
  });

  test('a group waits in the waiting room and its Start rides at once', async ({ page }, info) => {
    await openSetup(page);
    for (const [name, ftp] of [
      ['Ania', '180'],
      ['Tomek', '260'],
    ] as const) {
      await openPart(page, 'who');
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      const form = page.getByTestId('add-player-form');
      await form.getByLabel('Name').fill(name);
      const power = form.getByLabel('FTP (W)', { exact: true });
      if (await power.count()) await power.fill(ftp);
      await form.getByRole('button', { name: 'Add rider' }).click();
    }
    // Saved and picked before Start.
    await expect(page.getByTestId('tile-devices')).toContainText('Ania, Tomek');
    await closeSheet(page);
    await start(page).click();
    await expect(page.getByTestId('lobby')).toContainText('Tomek');
    await expect(training(page)).toHaveAttribute('data-status', 'idle');
    await shot(page, info, 'pc-lobby');
    await page.getByTestId('lobby').locator('..').getByRole('button', { name: 'Start' }).click();
    await expect(training(page)).toHaveAttribute('data-status', 'running');
  });
});

for (const [shape, viewport] of [
  ['portrait', { width: 390, height: 844 }],
  ['landscape', { width: 844, height: 390 }],
] as const) {
  test.describe(`phone ${shape}, Polish`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true, locale: 'pl-PL' });

    test('3 s countdown, then the ride', async ({ page }, info) => {
      await page.clock.install();
      await seedSettings(page, info, null, { lang: 'pl', bikeSetupDone: true });
      await openSetup(page);
      await page.clock.pauseAt(Date.now() + 60_000);
      await start(page).click();
      await page.clock.runFor(100);
      await expect(countdown(page)).toHaveText('3');
      await expect(page.getByRole('button', { name: 'Ruszam od razu' })).toBeInViewport();
      await expect(page.getByRole('button', { name: 'Anuluj' })).toBeInViewport();
      await shot(page, info, `phone-${shape}-countdown`);
      await page.clock.runFor(3200);
      await expect(training(page)).toHaveAttribute('data-status', 'running');
    });
  });
}

test('"Ride" on Start goes straight to the countdown; the gear opens setup', async ({
  page,
}, info) => {
  await seedSettings(page, info, 'build-form', { bikeSetupDone: true });
  await page.goto('./#/');
  await shot(page, info, 'pc-start');
  await page.getByTestId('home-ride-settings').click();
  await expect(page.getByTestId('setup-screen')).toBeVisible();
  await expect(training(page)).toHaveCount(0);

  await page.goto('./#/');
  await expect(page.getByTestId('home-ride')).toBeVisible();
  // The before-ride screen is not drawn on the way, not even for a moment.
  await watchForSetup(page);
  await page.getByTestId('home-ride').click();
  await expect(training(page)).toHaveAttribute('data-status', /countdown|running/);
  expect(await setupDrawn(page)).toBe(false);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(training(page)).toHaveCount(0);
});

test('"Ride" with a smart trainer that is not connected stays on setup', async ({ page }, info) => {
  await seedSettings(page, info, 'build-form', {
    bikeSetupDone: true,
    resistanceMode: 'smart',
  });
  await page.goto('./#/');
  await page.getByTestId('home-ride').click();
  await expect(page.getByTestId('setup-screen')).toBeVisible();
  await expect(training(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Ride anyway' }).click();
  await expect(training(page)).toBeVisible();
});

test('Cancel returns to the Experience setup also on the Lite background', async ({
  page,
}, info) => {
  await seedSettings(page, info, null, { bikeSetupDone: true });
  await page.goto('./#/experiences/neon-grid-45?step=chapters');
  await page.getByTestId('experience-settings').click();
  await expect(page.getByTestId('setup-experience')).toBeVisible();
  const url = page.url();
  expect(url).toContain('exp=neon-grid-45');
  await openPart(page, 'screen');
  await page.getByRole('switch', { name: 'Lite (weaker device)' }).check({ force: true });
  await closeSheet(page);
  await start(page).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(url);
});

test.describe('Workouts: one press from the preview', () => {
  test.use({ meteredBike: false });

  test('Ride goes to the countdown with the last settings; Cancel returns; the gear shows them', async ({
    page,
  }, info) => {
    await seedSettings(page, info, null, {
      bikeSetupDone: true,
      rideMemory: {
        knob: { background: 'basic', hud: 'column', playerIds: [], music: false, sounds: false },
      },
    });
    await page.goto('./#/freestyle?w=demo-mixed');
    await page.getByTestId('workout-ride').first().click();
    await expect(training(page)).toHaveAttribute('data-status', /countdown|running/);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(/#\/freestyle/);
    await page.getByTestId('workout-ride-settings').first().click();
    await expect(page.getByTestId('tile-screen')).toContainText('Column');
    const signals = await openPart(page, 'signals');
    await expect(signals.getByRole('switch', { name: 'Beeps' })).not.toBeChecked();
    await closeSheet(page);
    await expect(page.getByTestId('tile-sound')).toContainText('No music');
    await page.goBack();
    await expect(page).toHaveURL(/#\/freestyle/);
    await expect(training(page)).toHaveCount(0);
  });

  test('a smart trainer that is not connected stops the same press and asks', async ({
    page,
  }, info) => {
    await seedSettings(page, info, null, { bikeSetupDone: true, resistanceMode: 'smart' });
    await page.goto('./#/freestyle?w=demo-mixed');
    await page.getByTestId('workout-ride').first().click();
    await expect(page.getByRole('button', { name: 'Ride anyway' })).toBeVisible();
    await expect(page.getByTestId('start-notice').first()).toBeVisible();
    await expect(training(page)).toHaveCount(0);
  });
});
