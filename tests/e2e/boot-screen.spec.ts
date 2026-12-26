import { expect, test } from './fixtures';

// The page before React starts (owner, 2026-12-26): no intro and no boot logo, only a plain screen
// in the app background, then the app. The text in #root stays for visitors without JavaScript.

const SHOTS = process.env.SHOTS_DIR;
const BACKGROUND = 'rgb(5, 7, 12)';

for (const colorScheme of ['dark', 'light'] as const) {
  test(`before React starts: a plain dark screen (${colorScheme} system)`, async ({
    page,
  }, info) => {
    await page.emulateMedia({ colorScheme });
    // Hold the app's scripts back: the page stays as the HTML and its stylesheet left it.
    await page.route('**/assets/*.js', (route) => route.abort());
    await page.goto('./');
    await expect(page.locator('html')).toHaveCSS('background-color', BACKGROUND);
    await expect(page.locator('#root > .boot-seo')).toBeHidden();
    await expect(page.locator('body')).toHaveText('', { useInnerText: true });
    await expect(page.locator('body svg, body img')).toHaveCount(0);
    if (SHOTS) {
      await page.screenshot({ path: `${SHOTS}/boot-${colorScheme}-${info.project.name}.png` });
    }
  });
}

test('the app replaces the boot screen, also with data of the removed intro', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hypercycling.intro.pref', 'always');
    localStorage.setItem('hypercycling.intro.last', '1');
    localStorage.setItem('hypercycling.intro.fx', '1');
  });
  const errors: Error[] = [];
  page.on('pageerror', (e) => errors.push(e));
  await page.goto('./#/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /^Good (morning|afternoon|evening)$/,
  );
  await expect(page.locator('.boot-seo')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the fallback text shows', async ({ page }, info) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'HyperCycling' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'GetSongBPM' })).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/boot-nojs-${info.project.name}.png` });
  });
});
