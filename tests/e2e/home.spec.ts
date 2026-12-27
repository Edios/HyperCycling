import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

const SHOTS = process.env.SHOTS_DIR;

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/** Stores plan progress through whichever storage the project's build uses. */
async function seedProgress(page: Page, info: TestInfo, progress: object): Promise<void> {
  if (info.project.name.startsWith('local')) {
    const res = await page.request.put('/api/plan-progress/build-form', { data: progress });
    expect(res.ok()).toBe(true);
    return;
  }
  await page.evaluate(
    (value) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('spinning-tutor');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('planProgress', 'readwrite');
          tx.objectStore('planProgress').put(value);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    progress,
  );
}

// The local server keeps one database per worker: drop the seeded progress so the next test starts
// the plan afresh.
test.afterEach(async ({ page }, info) => {
  if (info.project.name.startsWith('local')) {
    await page.request.delete('/api/plan-progress/build-form');
  }
});

test('start without a plan: greeting, an empty "for today", modes, new in Experience, month', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await seedSettings(page, info, null);
  await page.goto('./#/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /^Good (morning|afternoon|evening)$/,
  );
  const today = page.getByTestId('home-today');
  await expect(today).toHaveAttribute('data-state', 'none');
  await expect(today.getByRole('link', { name: 'Build my plan' })).toHaveAttribute(
    'href',
    '#/plans/wizard',
  );
  await expect(page.locator('a[data-tile]')).toHaveCount(3);
  // The Plan tile's caption, as the owner chose it (29.11).
  await expect(page.locator('[data-tile="plan"]')).toContainText('Step by step to your goal');
  await expect(page.getByTestId('home-new-experience')).toContainText('New in Experience');
  await expect(page.getByTestId('home-month')).toContainText('No rides yet this month');
  await expect(
    page.getByTestId('home-footer').getByRole('link', { name: 'GetSongBPM' }),
  ).toHaveAttribute('href', 'https://getsongbpm.com');
  await shot(page, `home-fresh-${info.project.name}`);

  await page.getByTestId('home-new-experience').getByRole('link').click();
  await expect(page).toHaveURL(/#\/experiences$/);
  await page.getByTestId('app-logo').click();
  await expect(page).toHaveURL(/#\/$/);
  await page.locator('[data-tile="free"]').click();
  await expect(page).toHaveURL(/#\/freestyle$/);
  expect(errors).toEqual([]);
});

test('active plan: "for today" shows the next ride, Ride opens its setup', async ({
  page,
}, info) => {
  await seedSettings(page, info, 'build-form');
  await page.goto('./#/');
  await expect(page.getByTestId('home-week')).toContainText(/Week 1 of \d+ · 0 of 2 rides done/);
  const today = page.getByTestId('home-today');
  await expect(today).toHaveAttribute('data-state', 'next');
  await expect(today).toContainText('For today · plan, week 1 of');
  await shot(page, `home-plan-${info.project.name}`);
  await page.getByTestId('home-ride').click();
  await expect(page).toHaveURL(/#\/setup\/[^?]+\?plan=build-form&week=1&slot=progres/);
});

test('a plan ride done today shows "Done today" instead of Ride', async ({ page }, info) => {
  await seedSettings(page, info, 'build-form');
  await seedProgress(page, info, {
    id: 'build-form',
    planId: 'build-form',
    startedAt: new Date(Date.now() - 86_400_000).toISOString(),
    settings: { sessionMinutes: 45, difficulty: 0, layout: 'progresFreestyle', startWeek: 1 },
    entries: [
      {
        week: 1,
        slot: 'progres',
        workoutId: 'sweet-spot-2x10',
        status: 'done',
        at: new Date().toISOString(),
      },
    ],
  });
  // A fresh load reads the stored progress; the logo then leads to Start.
  await page.reload();
  await page.getByTestId('app-logo').click();
  const today = page.getByTestId('home-today');
  await expect(today).toHaveAttribute('data-state', 'done');
  await expect(page.getByTestId('home-done-today')).toHaveText('✓ Done today');
  await expect(page.getByTestId('home-ride')).toHaveCount(0);
  await expect(page.getByTestId('home-week')).toContainText('1 of 2 rides done');
});

test('launch: Start, or the last tab when reopened within 30 minutes', async ({ page }, info) => {
  await seedSettings(page, info, null);
  // Using the app: the shell remembers the tab.
  await page.goto('./#/');
  await page.getByTestId('nav-freestyle').click();
  await expect(page).toHaveURL(/#\/freestyle$/);
  // The URL changes at once, but the tab is stored when the shell renders it (the router renders
  // in a transition, which a busy machine delays): reopening before that landed back on Start.
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('hc.lastTab')))
    .toContain('"path":"/freestyle"');
  // Reopened at the app's own address a moment later: back on Freestyle.
  await page.goto('./');
  await expect(page).toHaveURL(/#\/freestyle$/);
  await expect(page.getByTestId('nav-freestyle')).toHaveAttribute('aria-current', 'page');
  // Last used 31 minutes ago: Start.
  // (Set before the app starts: leaving the page would stamp the time again.)
  await page.addInitScript(() =>
    localStorage.setItem(
      'hc.lastTab',
      JSON.stringify({ path: '/freestyle', at: Date.now() - 31 * 60_000 }),
    ),
  );
  await page.goto('./');
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.getByTestId('nav-home')).toHaveAttribute('aria-current', 'page');
});

test('phone: one column, no horizontal scroll, Ride across the card', async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedSettings(page, info, 'build-form');
  await page.goto('./#/');
  await expect(page.getByTestId('home-ride')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const card = (await page.getByTestId('home-today').boundingBox())!;
  // Ride and its gear are one shape.
  const ride = (await page.getByTestId('home-ride').locator('..').boundingBox())!;
  expect(ride.width).toBeGreaterThan(card.width * 0.8);
  await shot(page, `home-phone-${info.project.name}`);
});

test('footer: project info, source code, privacy and about links', async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedSettings(page, info, null);
  await page.goto('./#/');
  const footer = page.getByTestId('home-footer');
  await expect(footer).toContainText('AGPL-3.0');
  await expect(footer.getByRole('link', { name: 'Source code' })).toHaveAttribute(
    'href',
    'https://github.com/Edios/HyperCycling',
  );
  await footer.getByRole('link', { name: 'Privacy' }).click();
  await expect(page.getByTestId('about-legal')).toBeInViewport();
});

test('GetSongBPM link is in the static HTML source (no JS needed)', async ({ request }) => {
  const res = await request.get('./');
  expect(res.ok()).toBe(true);
  expect(await res.text()).toContain('<a href="https://getsongbpm.com"');
  expect(await res.text()).toContain('https://github.com/Edios/HyperCycling');
});
