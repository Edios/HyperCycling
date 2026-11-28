import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

const SHOTS = process.env.SHOTS_DIR;

const TABS = [
  { id: 'nav-home', url: /#\/$/, screen: 'home' },
  { id: 'nav-plan', url: /#\/plan$/, screen: 'app-shell' },
  { id: 'nav-freestyle', url: /#\/freestyle$/, screen: 'app-shell' },
  { id: 'nav-experience', url: /#\/experiences$/, screen: 'experience-picker' },
  { id: 'nav-music', url: /#\/music$/, screen: 'placeholder-page' },
  { id: 'nav-editor', url: /#\/editor\/new$/, screen: 'editor-screen' },
] as const;

for (const [name, size, place] of [
  ['phone 360', { width: 360, height: 740 }, 'bottom'],
  ['phone 390', { width: 390, height: 844 }, 'bottom'],
  ['pc 1280', { width: 1280, height: 800 }, 'left'],
  ['pc 1440', { width: 1440, height: 900 }, 'left'],
] as const) {
  test(`app shell (${name}): six tabs on the ${place}, switching, back and forward`, async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.setViewportSize(size);
    await seedSettings(page, info, null);
    await page.goto('./#/');

    const nav = page.getByTestId('app-tabs');
    await expect(nav).toBeVisible();
    const box = (await nav.boundingBox())!;
    if (place === 'bottom') {
      expect(Math.round(box.y + box.height)).toBe(size.height);
      expect(box.width).toBe(size.width);
    } else {
      expect(box.x).toBe(0);
      expect(box.width).toBeLessThan(140);
    }

    // All six fit, none is cut: inside the viewport, the label not shortened.
    for (const tab of TABS) {
      const link = page.getByTestId(tab.id);
      const b = (await link.boundingBox())!;
      expect(b.x, tab.id).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, tab.id).toBeLessThanOrEqual(size.width);
      expect(b.y + b.height, tab.id).toBeLessThanOrEqual(size.height);
      const cut = await link
        .locator('span')
        .evaluate((el) => el.scrollWidth > el.clientWidth + 0.5);
      expect(cut, `${tab.id} label is truncated`).toBe(false);
    }

    // The top bar: logo, help, avatar and cog on one row.
    const logo = (await page.getByTestId('app-logo').boundingBox())!;
    for (const id of ['nav-how-it-works', 'nav-profile', 'nav-settings']) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(Math.abs(b.y + b.height / 2 - (logo.y + logo.height / 2)), id).toBeLessThan(4);
      expect(b.x + b.width, id).toBeLessThanOrEqual(size.width);
    }

    // Each tab opens its screen and is the only one marked current.
    for (const tab of TABS) {
      await page.getByTestId(tab.id).click();
      await expect(page).toHaveURL(tab.url);
      await expect(page.getByTestId(tab.screen).first()).toBeVisible();
      await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
      await expect(page.getByTestId(tab.id)).toHaveAttribute('aria-current', 'page');
    }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/app-shell-${name.replace(' ', '-')}.png` });

    // Back and forward walk the tabs.
    await page.goBack();
    await expect(page).toHaveURL(/#\/music$/);
    await expect(page.getByTestId('nav-music')).toHaveAttribute('aria-current', 'page');
    await page.goBack();
    await expect(page).toHaveURL(/#\/experiences$/);
    await page.goForward();
    await expect(page).toHaveURL(/#\/music$/);

    // The cog and the avatar lead out of the tabs; no tab is lit there.
    await page.getByTestId('nav-settings').click();
    await expect(page.getByTestId('settings-screen')).toBeVisible();
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(0);
    await page.getByTestId('nav-profile').click();
    await expect(page.getByTestId('players-screen')).toBeVisible();

    // A deep link lands on its tab.
    await page.goto('./#/plans');
    await expect(page.getByTestId('nav-plan')).toHaveAttribute('aria-current', 'page');
    expect(errors).toEqual([]);
  });
}

test('the ride hides the app shell', async ({ page }, info) => {
  test.skip(info.project.name !== 'local', 'the dev ride list is in the local build');
  await page.goto('./?dev#/dev');
  await expect(page.getByTestId('app-tabs')).toHaveCount(0);
  const row = page.getByTestId('workout-row').filter({ hasText: 'Demo mix' });
  await row.getByRole('button', { name: 'Ride', exact: true }).click();
  await expect(page.getByTestId('training-screen')).toBeVisible();
  await expect(page.getByTestId('app-tabs')).toHaveCount(0);
  await expect(page.getByTestId('app-bar')).toHaveCount(0);
});
