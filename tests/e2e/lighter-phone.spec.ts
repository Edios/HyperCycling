import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';
import { startFromSetup } from './start-from-setup';

// Lighter phone layouts (UI audit N-01, N-03, N-04): the ride HUD in portrait, the fixed bars in
// landscape and the editor header. Pages build only (rides autosave to the shared local database).

async function startExperience(page: Page): Promise<void> {
  await page.goto('./#/setup/class-neon-grid-45?exp=neon-grid-45');
  await startFromSetup(page);
  await expect(page.getByTestId('training-screen')).toBeVisible();
}

test.describe('HUD on a phone in portrait (390x844)', () => {
  // About the old ride screen (HUD v3), behind the `tabliczka` switch.
  test.use({ viewport: { width: 390, height: 844 }, oldRideScreen: true });

  test('the controls are one row of big buttons under the NEXT bar, above the chart', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'pages', 'runs on the pages build only');
    await startExperience(page);
    const controls = page.getByTestId('controls');
    await expect(controls).toBeVisible();
    // Previous block is left out on a phone.
    await expect(page.getByRole('button', { name: 'Previous block' })).toBeHidden();
    const boxes = await controls.getByRole('button').evaluateAll((els) =>
      els
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0)
        .map((r) => ({ top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width })),
    );
    expect(boxes.length).toBeGreaterThanOrEqual(4);
    // One row: every button starts within 3 px of the first; all stay on screen and a thumb wide.
    for (const b of boxes) {
      expect(Math.abs(b.top - boxes[0]!.top)).toBeLessThanOrEqual(3);
      expect(b.left).toBeGreaterThanOrEqual(0);
      expect(b.right).toBeLessThanOrEqual(390);
      expect(b.w).toBeGreaterThanOrEqual(44);
    }
    // The chart (timeline) starts below the controls.
    const chart = await page.getByTestId('timeline').boundingBox();
    expect(chart).not.toBeNull();
    expect(Math.max(...boxes.map((b) => b.bottom))).toBeLessThanOrEqual(chart!.y + 2);
  });

  test('NEXT sits under the ring and the cadence, a full-width tile (HUD v3, review v3)', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'pages', 'runs on the pages build only');
    await startExperience(page);
    const ring = await page.getByTestId('effort-ring-box').boundingBox();
    const next = await page.getByTestId('next-block').boundingBox();
    const cadence = await page.getByTestId('rpm-value').boundingBox();
    expect(ring).not.toBeNull();
    expect(next).not.toBeNull();
    expect(cadence).not.toBeNull();
    // Under the ring and the cadence, not beside them; a slim full-width row, not a column.
    expect(next!.y).toBeGreaterThanOrEqual(ring!.y + ring!.height - 4);
    expect(next!.y).toBeGreaterThanOrEqual(cadence!.y + cadence!.height - 1);
    expect(next!.height).toBeLessThan(ring!.height * 0.6);
    expect(next!.width).toBeGreaterThan(390 * 0.8);
  });

  test('a toast stacks above the controls, not over the chart', async ({ page }, info) => {
    test.skip(info.project.name !== 'pages', 'runs on the pages build only');
    await startExperience(page);
    const top = await page.getByTestId('controls').boundingBox();
    expect(top).not.toBeNull();
    const stackBottom = await page
      .getByTestId('toast-stack')
      .evaluate((el) => parseFloat(getComputedStyle(el).bottom));
    // The stack's bottom edge is above the top of the controls (viewport height 844).
    expect(844 - stackBottom).toBeLessThanOrEqual(top!.y);
  });
});

test.describe('fixed bars on a phone in landscape (844x390)', () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test('the app bar and the Start bar leave most of the height to the content', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'pages', 'runs on the pages build only');
    await page.goto('./#/setup/class-neon-grid-45?exp=neon-grid-45');
    const startBar = page.getByTestId('start-bar');
    await expect(startBar).toBeVisible();
    const bar = await page.locator('header, [data-testid="app-bar"]').first().boundingBox();
    const start = await startBar.boundingBox();
    expect(bar).not.toBeNull();
    expect(start).not.toBeNull();
    // Together under a quarter of the screen (they were a third).
    expect(bar!.height + start!.height).toBeLessThanOrEqual(390 * 0.27);
  });

  test('Start shows the "For today" card and its action without scrolling', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'pages', 'runs on the pages build only');
    await page.goto('./#/');
    // A fresh rider has no plan: the card offers to build one or pick one.
    const today = page.getByTestId('home-today');
    await expect(today).toHaveAttribute('data-state', 'none');
    await expect(today.getByRole('heading', { level: 2 })).toBeInViewport({ ratio: 0.9 });
    await expect(today.getByRole('link', { name: 'Build my plan' })).toBeInViewport({ ratio: 0.9 });
    // The three ways to ride stay one short scroll below.
    await expect(page.locator('a[data-tile]')).toHaveCount(3);
  });

  test('with a plan, Ride on the "For today" card is reachable without scrolling', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'pages', 'runs on the pages build only');
    await seedSettings(page, info, 'build-form');
    await page.goto('./#/');
    await expect(page.getByTestId('home-today')).toHaveAttribute('data-state', 'next');
    await expect(page.getByTestId('home-ride')).toBeInViewport({ ratio: 0.9 });
  });
});

test.describe('editor header on a phone (390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('back, name over the sums, undo and Save share one row', async ({ page }, info) => {
    test.skip(info.project.name !== 'pages', 'runs on the pages build only');
    await page.goto('./#/editor/new');
    await expect(page.getByTestId('editor-screen')).toBeVisible();
    const name = await page.getByRole('textbox', { name: /name/i }).first().boundingBox();
    const save = await page.getByRole('button', { name: 'Save', exact: true }).boundingBox();
    const header = await page.locator('[data-testid="editor-screen"] header').boundingBox();
    expect(name).not.toBeNull();
    expect(save).not.toBeNull();
    expect(header).not.toBeNull();
    expect(Math.abs(name!.y - save!.y)).toBeLessThanOrEqual(12);
    expect(name!.width).toBeGreaterThanOrEqual(130);
    expect(header!.height).toBeLessThanOrEqual(70);
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    // The editor has the whole screen: no tabs, its own way back.
    await expect(page.getByTestId('app-tabs')).toBeHidden();
    await page.getByRole('link', { name: '‹ Workouts' }).click();
    await expect(page.getByTestId('app-tabs')).toBeVisible();
    await page.goBack();
    // No orphan "Music" label over an empty lane.
    await expect(page.getByTestId('editor-center').getByText('Music', { exact: true })).toHaveCount(
      0,
    );
  });
});
