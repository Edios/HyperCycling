import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { rideKeysReady } from './ride-keys';
import { startFromSetup } from './start-from-setup';
import { openPart } from './setup-parts';

// M24d: axe-core on every route and on the training screen, on a desktop and on a phone (touch,
// 390 px), with zero serious or critical violations. Pages build only (rides autosave to the shared
// local database, which would pop the resume prompt in other tests).

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 720, touch: false },
  { name: 'phone', width: 390, height: 844, touch: true },
];

const ROUTES = [
  '#/',
  '#/plan',
  '#/plans',
  '#/plans/wizard',
  '#/freestyle',
  '#/experiences',
  '#/experiences/neon-grid-30',
  '#/experiences/neon-grid-30?step=chapters',
  '#/players',
  '#/settings',
  '#/settings?section=profile',
  '#/settings?section=devices',
  '#/settings?section=sound',
  '#/settings?section=screen',
  '#/settings?section=app',
  '#/profile',
  '#/how-it-works',
  '#/whats-new',
  '#/setup/demo-mixed',
  '#/soundtrack/class-endurance-45',
  '#/editor/demo-mixed',
  '#/summary',
  '#/no-such-page',
];

async function seriousViolations(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`);
}

for (const vp of VIEWPORTS) {
  test.describe(`axe on ${vp.name}`, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.touch,
      isMobile: vp.touch,
    });

    for (const route of ROUTES) {
      test(`${route} has no serious or critical violations`, async ({ page }, info) => {
        test.skip(info.project.name !== 'pages', 'runs on the pages build only');
        test.setTimeout(90_000); // axe walks every node; the workout list has a hundred rows
        await page.goto(`./${route}`);
        await page.reload();
        await expect(page.locator('body')).not.toBeEmpty();
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(400);
        expect(await seriousViolations(page), route).toEqual([]);
      });
    }

    for (const theme of ['dark', 'light'] as const) {
      test.describe(`${theme} ride`, () => {
        // Only the old ride screen has a light theme.
        test.use({ oldRideScreen: theme === 'light' });
        test(`training screen (${theme} Basic) has no serious or critical violations`, async ({
          page,
        }, info) => {
          test.skip(info.project.name !== 'pages', 'runs on the pages build only');
          test.setTimeout(60_000);
          // The count-in's number fades out every second: its contrast is read at rest.
          await page.emulateMedia({ reducedMotion: 'reduce' });
          if (theme === 'light') {
            await page.goto('./#/settings?section=world');
            await page.getByText(/^(Jasny|Light)$/).click();
          }
          await page.goto('./#/setup/demo-mixed');
          await page.getByTestId('start').click();
          await expect(page.getByTestId('countdown-card')).toBeVisible();
          expect(await seriousViolations(page), 'countdown').toEqual([]);
          await rideKeysReady(page);
          await page.keyboard.press('Space'); // cancels the countdown: the Start prompt
          await page.waitForTimeout(600);
          expect(await seriousViolations(page), 'start overlay').toEqual([]);
          await page.keyboard.press('Space');
          await expect(page.getByTestId('training-screen')).toHaveAttribute(
            'data-status',
            'running',
            { timeout: 8000 },
          );
          await page.waitForTimeout(500);
          expect(await seriousViolations(page), 'running').toEqual([]);
        });
      });
    }

    // Both ride screens (the old one on light Basic) with everything it can show: a group of two (riders zone), a smart
    // trainer under ERG (power axis, ERG chip and power target) and a strap (heart-rate zones).
    for (const old of [true, false])
      test.describe(old ? 'old ride screen' : 'new ride screen', () => {
        test.use({ oldRideScreen: old });
        test('training screen (group ride with sensors) has no serious or critical violations', async ({
          page,
        }, info) => {
          test.skip(info.project.name !== 'pages', 'runs on the pages build only');
          test.setTimeout(90_000);
          if (old) {
            await page.goto('./#/settings?section=world');
            await page.getByText(/^(Jasny|Light)$/).click();
            await expect(page.getByRole('radio', { name: /^(Jasny|Light)$/ })).toBeChecked();
          }
          // A fresh page: the Screen group reads the devices, and the app keeps the Bluetooth it
          // found first, which has to be the fake one installed below.
          await page.goto('./#/how-it-works');
          await page.reload();
          await page.waitForFunction(() => window.__hcBle !== undefined);
          await page.evaluate(() => {
            const hook = window.__hcBle!;
            const fake = hook.installFake({
              trainer: new hook.FakeTrainer({
                noiseW: 0,
                freeRidePowerW: 180,
                powerTimeConstantMs: 300,
              }),
              hr: new hook.FakeHrSensor({ bpm: () => 148 }),
            });
            setInterval(() => fake.pump(Date.now()), 500);
            location.hash = '#/setup/demo-mixed';
          });
          const setup = page.getByTestId('setup-screen');
          await openPart(page, 'bike');
          await setup.getByRole('button', { name: 'Connect trainer' }).click();
          await setup.getByRole('button', { name: 'Connect strap' }).click();
          await expect(setup.getByText('148 bpm')).toBeVisible();
          for (const [name, ftp] of [
            ['Ania', '250'],
            ['Tomek', '300'],
          ] as const) {
            await openPart(page, 'who');
            await page.getByRole('button', { name: 'Add', exact: true }).click();
            const form = page.getByTestId('add-player-form');
            await form.getByLabel('Name').fill(name);
            await form.getByLabel('FTP (W)', { exact: true }).fill(ftp);
            await form.getByRole('button', { name: 'Add rider' }).click();
          }
          // A smart trainer is ridden alone (review v3): no group switch, one rider.
          await expect(page.getByRole('switch', { name: 'Show riders' })).toHaveCount(0);
          await startFromSetup(page);
          const screenEl = page.getByTestId('training-screen');
          await expect(screenEl).toHaveAttribute('data-theme', old ? 'light' : 'dark');
          // The key binding can land just after the screen shows: press until the ride starts.
          await expect(async () => {
            if ((await screenEl.getAttribute('data-status')) === 'idle')
              await page.keyboard.press('Space');
            await expect(screenEl).toHaveAttribute('data-status', 'running', { timeout: 1500 });
          }).toPass({ timeout: 20_000 });
          await expect(page.getByTestId('erg-controls')).toHaveAttribute('data-status', 'erg', {
            timeout: 15_000,
          });
          await expect(page.getByTestId('players-list')).toHaveCount(0);
          await expect(page.getByTestId('live-hr')).toBeVisible();
          await page.waitForTimeout(500);
          expect(await seriousViolations(page), 'running').toEqual([]);
        });
      });
  });
}

test('keyboard focus is visible on every tab stop of the start page', async ({ page }, info) => {
  test.skip(info.project.name !== 'pages', 'runs on the pages build only');
  await page.goto('./#/');
  await page.reload();
  await expect(page.locator('body')).not.toBeEmpty();
  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.press('Tab');
    const ring = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), shadow: s.boxShadow };
    });
    if (!ring) continue;
    const visible = (ring.style !== 'none' && ring.width >= 2) || ring.shadow !== 'none';
    expect(visible, `tab stop #${i + 1}`).toBe(true);
  }
});
