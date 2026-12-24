import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { expect, test } from './fixtures';

// The safe self-update, against a real service worker: an own static server over the Pages e2e
// build, which can start serving a "newer" sw.js (same files, another version).

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs on the pages build only');
});

const ROOT = path.resolve('dist/e2e-pages');
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

let server: Server;
let url: string;
let release = '';

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const rel = new URL(req.url!, 'http://x').pathname.slice(1) || 'index.html';
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    if (rel === 'sw.js') {
      const source = readFileSync(file, 'utf8');
      res.end(
        release ? source.replace(/(const (?:VERSION|CACHE) = '[^']*)/g, `$1${release}`) : source,
      );
    } else {
      createReadStream(file).pipe(res);
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});

test.afterAll(() => {
  server.closeAllConnections();
  server.close();
});

test('a new version waits while a second tab is open, then the app updates itself once', async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  await context.addInitScript(() => localStorage.setItem('hypercycling.e2e.sw', '1'));
  await page.goto(`${url}#/freestyle`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
  const second = await context.newPage();
  await second.goto(`${url}#/`);

  release = '-next';
  await page.bringToFront();
  await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
  await expect(page.getByTestId('update-notice')).toBeVisible();
  // "Back in the app" is a calm moment, but the second tab blocks the update.
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await comeBack();
  await page.waitForTimeout(1000);
  await expect(page.getByTestId('update-notice')).toBeVisible();

  await second.close();
  await comeBack();
  await expect(page.getByTestId('updated')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('update-notice')).toHaveCount(0);
  const caches_ = await page.evaluate(() => caches.keys());
  // The previous cache stays for pages that still run that version.
  expect(caches_.filter((k) => k.startsWith('hc-'))).toEqual([
    expect.not.stringContaining('-next'),
    expect.stringContaining('-next'),
  ]);
});
