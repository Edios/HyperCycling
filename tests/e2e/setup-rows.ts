import { expect, type Locator, type Page } from '@playwright/test';

/** The rows of the setup screen ("Ride settings"); each opens a sheet with its options. */
export type SetupRowId = 'who' | 'bike' | 'music' | 'voice' | 'signals' | 'screen';

/** Opens the sheet of one row (closing another first) and returns it. */
export async function openRow(page: Page, id: SetupRowId): Promise<Locator> {
  const sheet = page.getByTestId(`sheet-${id}`);
  if (!(await sheet.isVisible())) {
    await closeRow(page);
    await page.getByTestId(`row-${id}`).click();
    await expect(sheet).toBeVisible();
  }
  return sheet;
}

/** Closes the open sheet, if there is one: Start is behind it. */
export async function closeRow(page: Page): Promise<void> {
  const done = page.getByTestId('sheet-done');
  if (!(await done.isVisible())) return;
  await done.click();
  await expect(done).toBeHidden();
}
