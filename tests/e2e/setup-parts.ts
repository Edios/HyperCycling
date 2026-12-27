import { expect, type Locator, type Page } from '@playwright/test';

/** A topic of the ride setup, and the big button whose sheet holds it. */
const SHEET_OF = {
  music: 'sound',
  voice: 'sound',
  signals: 'sound',
  screen: 'screen',
  bike: 'devices',
  who: 'devices',
} as const;

export type SetupPart = keyof typeof SHEET_OF;

/** Opens the sheet with one topic (closing another first) and returns that topic's part of it. */
export async function openPart(page: Page, part: SetupPart): Promise<Locator> {
  const id = SHEET_OF[part];
  const sheet = page.getByTestId(`sheet-${id}`);
  if (!(await sheet.isVisible())) {
    await closeSheet(page);
    await page.getByTestId(`tile-${id}`).click();
    await expect(sheet).toBeVisible();
  }
  return part === 'screen' ? sheet : sheet.getByTestId(`part-${part}`);
}

/** Closes the open sheet, if there is one: Ride is behind it. */
export async function closeSheet(page: Page): Promise<void> {
  const done = page.getByTestId('sheet-done');
  if (!(await done.isVisible())) return;
  await done.click();
  await expect(done).toBeHidden();
}
