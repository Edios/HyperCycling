import { expect, test } from './fixtures';

// The static description pages: served as their own documents, also once the service worker
// controls the site.

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'the public site is the pages build');
});

test('the description pages, robots.txt and the sitemap are served', async ({ page, request }) => {
  await page.goto('./about/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Indoor cycling workouts in your browser',
  );
  await page.getByRole('link', { name: 'Polski' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Trening na rowerze stacjonarnym w przeglądarce',
  );
  for (const file of ['robots.txt', 'sitemap.xml']) {
    const res = await request.get(new URL(`/${file}`, page.url()).href);
    expect(res.ok(), file).toBe(true);
    expect(await res.text(), file).toContain('hypercycling.app');
  }
});

test('the service worker leaves the description pages alone', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hypercycling.e2e.sw', '1'));
  await page.goto('./#/freestyle');
  await page.evaluate(async () => void (await navigator.serviceWorker.ready));
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
  const response = await page.goto('./about/');
  expect(response?.fromServiceWorker()).toBe(false);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Indoor cycling workouts in your browser',
  );
  const cached = await page.evaluate(async () => {
    const found: string[] = [];
    for (const key of await caches.keys()) {
      const cache = await caches.open(key);
      found.push(...(await cache.keys()).map((r) => new URL(r.url).pathname));
    }
    return found;
  });
  expect(cached.filter((p) => /^\/(about|o-aplikacji)/.test(p))).toEqual([]);
});
