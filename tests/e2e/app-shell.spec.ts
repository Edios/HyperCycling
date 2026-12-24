import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

const SHOTS = process.env.SHOTS_DIR;

const TABS = [
  { id: 'nav-home', url: /#\/$/, screen: 'home' },
  { id: 'nav-freestyle', url: /#\/freestyle$/, screen: 'app-shell' },
  { id: 'nav-experience', url: /#\/experiences$/, screen: 'experience-picker' },
  { id: 'nav-plan', url: /#\/plan$/, screen: 'app-shell' },
  { id: 'nav-profile', url: /#\/profile$/, screen: 'profile-screen' },
] as const;

for (const [name, size, place] of [
  ['phone 360', { width: 360, height: 740 }, 'bottom'],
  ['phone 390', { width: 390, height: 844 }, 'bottom'],
  ['pc 1280', { width: 1280, height: 800 }, 'left'],
  ['pc 1440', { width: 1440, height: 900 }, 'left'],
] as const) {
  test(`app shell (${name}): five tabs on the ${place}, switching, back and forward`, async ({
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
      expect(box.width).toBeLessThan(200);
    }

    // All five fit, none is cut: inside the viewport, the label not shortened.
    for (const tab of TABS) {
      const link = page.getByTestId(tab.id);
      const b = (await link.boundingBox())!;
      expect(b.x, tab.id).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, tab.id).toBeLessThanOrEqual(size.width);
      expect(b.y + b.height, tab.id).toBeLessThanOrEqual(size.height);
      const cut = await link
        .locator('span:not([data-testid])')
        .evaluate((el) => el.scrollWidth > el.clientWidth + 0.5);
      expect(cut, `${tab.id} label is truncated`).toBe(false);
    }

    // Music and Editor: under the tabs on a PC; on a phone they live in Me and Workouts.
    for (const id of ['nav-music', 'nav-editor']) {
      await expect(nav.getByTestId(id)).toHaveCount(place === 'left' ? 1 : 0);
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
    await expect(page).toHaveURL(/#\/plan$/);
    await expect(page.getByTestId('nav-plan')).toHaveAttribute('aria-current', 'page');
    await page.goBack();
    await expect(page).toHaveURL(/#\/experiences$/);
    await page.goForward();
    await expect(page).toHaveURL(/#\/plan$/);

    // Everything the old top bar and tabs led to is reachable from Me.
    for (const [row, screen, current] of [
      ['me-music', 'music-page', place === 'left' ? 'nav-music' : 'nav-profile'],
      ['nav-settings', 'settings-screen', 'nav-profile'],
      ['nav-how-it-works', 'how-it-works', 'nav-profile'],
    ] as const) {
      await page.getByTestId('nav-profile').click();
      await page.getByTestId(row).click();
      await expect(page.getByTestId(screen)).toBeVisible();
      await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
      await expect(page.getByTestId(current)).toHaveAttribute('aria-current', 'page');
    }
    if (place === 'left') {
      await page.getByTestId('nav-editor').click();
      await expect(page.getByTestId('editor-screen')).toBeVisible();
    }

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
