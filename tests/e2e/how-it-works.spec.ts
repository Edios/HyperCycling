import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

const SHOTS = process.env.SHOTS_DIR;

async function shot(page: import('@playwright/test').Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

test('menu shows How it works and the page opens without console errors', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  await seedSettings(page, info, null);
  await page.goto('./#/');
  const link = page.getByTestId('nav-how-it-works');
  await expect(link).toBeVisible();
  await expect(link).toHaveAccessibleName('How it works');
  await link.click();
  await expect(page).toHaveURL(/#\/how-it-works/);
  await expect(page.getByTestId('how-it-works')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('You pedal');
  // Plan, Freestyle, Experience and Editor also name a tab in "Find your way" (R14).
  for (const name of ['Plan', 'Freestyle', 'Experience', 'Editor', 'Open source (AGPL-3.0)']) {
    await expect(page.getByRole('heading', { level: 3, name }).first()).toBeVisible();
  }
  await expect(page.getByRole('link', { name: 'See the code on GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/Edios/HyperCycling',
  );
  await expect(link).toHaveAttribute('aria-current', 'page');
  await shot(page, `how-it-works-${info.project.name}`);
  await page.getByRole('link', { name: 'Choose a ride' }).click();
  await expect(page).toHaveURL(/#\/$/);
  expect(errors).toEqual([]);
});

test('page has no horizontal scroll on a phone, portrait and landscape', async ({ page }, info) => {
  await seedSettings(page, info, null);
  for (const size of [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(size);
    await page.goto('./#/how-it-works');
    await expect(page.getByTestId('how-it-works')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${size.width}x${size.height}`).toBeLessThanOrEqual(0);
    await shot(page, `how-it-works-${size.width}x${size.height}-${info.project.name}`);
  }
});

test('top bar keeps the logo and its three icon links on one row on small phones', async ({
  page,
}, info) => {
  await seedSettings(page, info, null);
  for (const size of [
    { width: 390, height: 844 },
    { width: 360, height: 740 },
    { width: 320, height: 568 },
  ]) {
    await page.setViewportSize(size);
    await page.goto('./#/how-it-works');
    await expect(page.getByTestId('how-it-works')).toBeVisible();
    const label = `${size.width}x${size.height}`;
    const logo = await page.getByTestId('app-logo').boundingBox();
    const help = await page.getByTestId('nav-how-it-works').boundingBox();
    const tabs = await page.getByTestId('app-tabs').boundingBox();
    const bar = await page.getByTestId('app-bar').boundingBox();
    expect(logo && help && tabs && bar, label).toBeTruthy();
    // The help link sits on the logo row in the one-row top bar; the tabs are at the bottom.
    expect(Math.abs(help!.y + help!.height / 2 - (logo!.y + logo!.height / 2)), label).toBeLessThan(
      4,
    );
    expect(bar!.height, label).toBeLessThan(70);
    expect(tabs!.y, label).toBeGreaterThan(bar!.y + bar!.height);
    expect(help!.x + help!.width, label).toBeLessThanOrEqual(size.width);
  }
});

// R14: the guide for the app frame of redesign v3: the six tabs, a ride in three steps and a
// short tour of Start (never opened by itself, only from "Show me around").
test('the guide shows the six tabs and a ride in three steps, then tours Start', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await seedSettings(page, info, null);
  await page.goto('./#/');
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.getByTestId('tour-bubble')).toHaveCount(0);

  await page.goto('./#/how-it-works');
  const tabs = page.getByTestId('guide-tabs');
  await expect(tabs.locator('li[data-tab]')).toHaveCount(6);
  for (const name of ['Start', 'Plan', 'Freestyle', 'Experience', 'Music', 'Editor']) {
    await expect(tabs.getByRole('heading', { level: 3, name, exact: true })).toBeVisible();
  }
  const ride = page.getByTestId('guide-ride');
  for (const name of ['Before the ride', 'During', 'After']) {
    await expect(ride.getByRole('heading', { level: 3, name })).toBeVisible();
  }
  await shot(page, `guide-v3-${info.project.name}`);

  await page.getByTestId('guide-tour').click();
  await expect(page.getByTestId('home')).toBeVisible();
  // The parameter is used once.
  await expect(page).toHaveURL(/#\/$/);
  const bubble = page.getByTestId('tour-bubble');
  await expect(bubble).toBeVisible();
  const titles = [
    'Today’s ride',
    'Three ways to ride',
    'The six tabs',
    'How it works',
    'Your profile',
    'Settings',
  ];
  for (const [i, title] of titles.entries()) {
    await expect(page.getByTestId('tour-count')).toHaveText(`Step ${i + 1} of ${titles.length}`);
    await expect(bubble.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByTestId('tour-ring')).toBeVisible();
    await page.getByTestId('tour-next').click();
  }
  await expect(bubble).toHaveCount(0);
  // Seen: a reload of Start does not bring it back.
  await page.reload();
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.getByTestId('tour-bubble')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the tour of Start works on a phone, with the tabs at the bottom', async ({ page }, info) => {
  await seedSettings(page, info, null);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#/?tour=app');
  const bubble = page.getByTestId('tour-bubble');
  await expect(bubble).toBeVisible();
  for (let i = 0; i < 2; i += 1) await page.getByTestId('tour-next').click();
  await expect(page.getByTestId('tour-count')).toHaveText('Step 3 of 6');
  await expect(page.getByTestId('tour-ring')).toBeVisible();
  await expect(page.getByTestId('tour-next')).toBeInViewport();
  await page.getByTestId('tour-skip').click();
  await expect(bubble).toHaveCount(0);
  await shot(page, `guide-tour-phone-${info.project.name}`);
});
