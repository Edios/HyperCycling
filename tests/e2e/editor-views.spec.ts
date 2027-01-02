import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/** The editor as a trainer uses it: on a phone by thumb, on a computer from the keyboard. */

const rows = (page: Page) => page.getByTestId('block-row');

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('a warm-up, 3 × (8 min at 8, 4 min at 3) and a cool-down, by thumb only', async ({
    page,
  }) => {
    await page.goto('./#/editor/new');
    await page.getByTestId('open-recipes').tap();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Repeats: less' }).tap();
    for (let i = 0; i < 2; i++) await dialog.getByRole('button', { name: 'Work: more' }).tap();
    for (let i = 0; i < 2; i++) await dialog.getByRole('button', { name: 'Rest: more' }).tap();
    await page.getByTestId('recipe-whole').tap();
    await expect(page.getByTestId('series-times')).toHaveText('3×');
    await expect(rows(page).nth(1)).toContainText('8:00');
    await expect(rows(page).nth(2)).toContainText('4:00');
    await expect(page.getByTestId('editor-total')).toHaveText('51:00');

    // The chart, the chosen row and the whole panel are on screen together.
    await rows(page).nth(1).tap();
    await expect(page.getByTestId('editor-timeline')).toBeInViewport({ ratio: 1 });
    await expect(rows(page).nth(1)).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('block-more')).toBeInViewport({ ratio: 1 });
    await page.getByTestId('block-more').tap();
    await expect(rows(page).nth(1)).toBeInViewport({ ratio: 1 });

    // Reorder inside the series, copy, and take it back with the undo that is always there.
    await page.getByTestId('block-down').tap();
    await expect(rows(page).nth(2)).toContainText('8:00');
    await page.getByTestId('block-copy').tap();
    await expect(rows(page)).toHaveCount(5);
    await page.getByRole('button', { name: 'Undo' }).tap();
    await expect(rows(page)).toHaveCount(4);
  });

  test('a new block goes before the cool-down and nothing scrolls sideways', async ({ page }) => {
    await page.goto('./#/editor/new');
    await page.getByTestId('palette-interval').tap();
    await page.getByTestId('close-panel').tap();
    await expect(rows(page).last()).toContainText('Cool-down');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });
});

test.describe('on a computer', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('the table is filled from the keyboard and shows the same workout as the blocks', async ({
    page,
  }) => {
    await page.goto('./#/editor/new');
    await page.getByText('Table', { exact: true }).click();
    const cell = (row: number, col: string) =>
      page.getByTestId('table-row').nth(row).locator(`[data-col="${col}"]`);
    await cell(0, 'time').click();
    await page.keyboard.type('10');
    await page.keyboard.press('Enter');
    await expect(cell(1, 'time')).toBeFocused();
    await page.keyboard.type('90 s');
    await page.keyboard.press('ArrowDown');
    await expect(cell(0, 'time')).toHaveValue('10:00');
    await expect(cell(1, 'time')).toHaveValue('1:30');
    await cell(1, 'ftp').click();
    await page.keyboard.type('103');
    await page.keyboard.press('Enter');
    await expect(cell(1, 'effort')).toHaveValue('8');
    await page.keyboard.press('Control+z');
    await expect(cell(1, 'ftp')).toHaveValue('78');

    await page.getByText('Blocks', { exact: true }).click();
    await expect(rows(page).nth(0)).toContainText('10:00');
    await expect(rows(page).nth(1)).toContainText('1:30');
  });
});
