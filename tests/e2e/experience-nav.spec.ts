import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { escapeOnShow } from './press-on-show';
import { seedSettings } from './seed-settings';

// Looks at the World as it is drawn.
test.use({ smallWorld: false });

// The way into an Experience (redesign v3): a door on the tab, then one full screen with
// the ride, its chapters and "Ride". CI has no graphics card, so the pictures here are the stills. The browser is muted.

const SHOTS = process.env.SHOTS_DIR;
const training = (page: Page) => page.getByTestId('training-screen');
const noSidewaysScroll = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Every control and line of text of the full screen is on the screen. */
async function allOnScreen(page: Page, size: { width: number; height: number }): Promise<void> {
  const boxes = await page
    .getByTestId('experience-stage')
    .locator('h1, h2, p, button, a, li')
    .evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { text: el.textContent, x: r.left, y: r.top, right: r.right, bottom: r.bottom };
      }),
    );
  for (const b of boxes) {
    expect.soft(b.x, b.text!).toBeGreaterThanOrEqual(0);
    expect.soft(b.y, b.text!).toBeGreaterThanOrEqual(0);
    expect.soft(b.right, b.text!).toBeLessThanOrEqual(size.width);
    expect.soft(b.bottom, b.text!).toBeLessThanOrEqual(size.height);
  }
}

for (const [name, size] of [
  ['desktop', { width: 1280, height: 720 }],
  ['phone', { width: 390, height: 844 }],
  ['small-phone', { width: 360, height: 640 }],
  ['phone-landscape', { width: 844, height: 390 }],
  ['small-phone-landscape', { width: 667, height: 375 }],
] as const) {
  test(`Experience (${name}): door, ride screen, ride`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.setViewportSize(size);
    await seedSettings(page, info, null, { bikeSetupDone: true });
    await page.goto('./#/plan');
    const link = page.getByTestId('nav-experience');
    await expect(link).not.toHaveAttribute('aria-current', 'page');
    await link.click();
    await expect(link).toHaveAttribute('aria-current', 'page');

    // The corridor: two doors that open, three in the making. The page itself never scrolls sideways.
    const doors = page.getByTestId('experience-card');
    await expect(doors).toHaveCount(5);
    await expect(page.locator('[data-experience="desert"]')).toContainText('30 or 52 min');
    await expect(page.locator('[data-testid="experience-card"][data-soon]')).toHaveCount(3);
    expect(await noSidewaysScroll(page)).toBe(true);
    const door = page.locator('[data-experience="neon-grid"]');
    await expect(door).toContainText('30 or 45 min, effort up to 9/10');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/experience-${name}.png` });

    // A world in the making: a note, nothing to ride, and the way back.
    await page.locator('[data-experience="storm"]').click();
    await expect(page.getByTestId('experience-soon-note')).toBeVisible();
    await expect(page.getByTestId('experience-ride')).toHaveCount(0);
    await allOnScreen(page, size);
    await page.getByTestId('experience-back').click();

    // One screen: what the ride is, its chapters with their songs, and "Ride".
    await door.click();
    await expect(page.getByTestId('experience-poster')).toBeVisible();
    await expect(page.getByTestId('experience-facts')).toContainText('5 chapters, 7 songs');
    await expect(page.getByTestId('experience-chapter')).toContainText('Grid Wake');
    await page.getByRole('button', { name: /^Chapter 3: / }).click();
    await expect(page.getByTestId('experience-chapter')).toContainText('Summit Scan');
    await expect(page.getByTestId('experience-chapter-songs').locator('li')).toHaveCount(2);
    await page.waitForTimeout(700); // the text slides in
    await allOnScreen(page, size);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/experience-chapters-${name}.png` });

    // The longest ride has the most to show.
    await page.locator('[data-variant="neon-grid-45"]').click();
    await expect(page.getByTestId('experience-facts')).toContainText('7 chapters, 11 songs');
    await page.waitForTimeout(700);
    await allOnScreen(page, size);

    // Back leads to the doors, also after another length.
    await page.goBack();
    await expect(page.getByTestId('experience-picker')).toBeVisible();
    await door.click();

    // "Ride" goes straight to the countdown; nothing stays over it.
    await page.getByTestId('experience-ride').click();
    await expect(training(page)).toHaveAttribute('data-status', /countdown|running/);
    await expect(page.getByTestId('ride-curtain')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('Experience: the keyboard alone leads from the door to the ride screen and back', async ({
  page,
}, info) => {
  await seedSettings(page, info, null);
  await page.goto('./#/experiences');
  await page.locator('[data-experience="neon-grid"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('experience-ride')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('experience-chapter')).toContainText('Light Lanes');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('experience-picker')).toBeVisible();
});

// A page opened by its address has no app page behind: "Doors" and Escape must still lead to the
// doors, also after steps that replace the history entry (`?e=`, another length).
const RIDE = './#/experiences/neon-grid-30';
const doorsCases: [string, (page: Page) => Promise<Page>][] = [
  [
    'an old ?e= link',
    async (page) => {
      await page.goto('./#/experiences?e=neon-grid-45');
      return page;
    },
  ],
  [
    'an old ?e= link in a new tab',
    async (page) => {
      const tab = await page.context().newPage();
      await tab.goto(new URL('./#/experiences?e=neon-grid-45', page.url()).href);
      return tab;
    },
  ],
  [
    'a ride link, then another length',
    async (page) => {
      await page.goto(RIDE);
      await page.locator('[data-variant="neon-grid-45"]').click();
      await expect(page).toHaveURL(/neon-grid-45$/);
      return page;
    },
  ],
  [
    'an old link to the chapters step',
    async (page) => {
      await page.goto(`${RIDE}?step=chapters`);
      return page;
    },
  ],
];
for (const [name, open] of doorsCases) {
  for (const way of ['Doors', 'Escape'] as const) {
    test(`Experience: ${way} leads to the doors after ${name}`, async ({ page }, info) => {
      await seedSettings(page, info, null);
      const tab = await open(page);
      await expect(tab.getByTestId('experience-poster')).toBeVisible();
      if (way === 'Doors') await tab.getByTestId('experience-back').click();
      else await tab.keyboard.press('Escape');
      await expect(tab).toHaveURL(/#\/experiences$/);
      await expect(tab.getByTestId('experience-picker')).toBeVisible();
    });
  }
}

test('Experience: Escape pressed as the ride screen appears is heard', async ({ page }, info) => {
  await seedSettings(page, info, null);
  await expect(page).toHaveURL(/#\/plan$/);
  await escapeOnShow(page, 'experience-poster');
  // An in-page step, so the watcher above lives to see the screen.
  await page.evaluate(() => (location.hash = '#/experiences/neon-grid-30'));
  await expect(page.getByTestId('experience-picker')).toBeVisible();
});

test('Experience: a system that asks for less motion gets still pictures only', async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seedSettings(page, info, null);
  await page.goto('./#/experiences/neon-grid-30');
  await expect(page.getByTestId('experience-stage')).toHaveAttribute('data-calm', 'true');
  await expect(page.getByTestId('experience-still').last()).toBeVisible();
  await expect(page.getByTestId('experience-clip')).toHaveCount(0);
  await expect(page.getByTestId('experience-motion')).toHaveCount(0);
});
