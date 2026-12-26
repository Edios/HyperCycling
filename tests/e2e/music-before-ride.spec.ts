import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { startRunningWithMusic, stubYoutube } from './music-player';

// Music before the ride (redesign v3, stage 7c): songs match themselves, the sheet with Automatic /
// Genres / Off, the songs view, and a browser that holds the music back until a tap. YouTube does
// not play from an IP address and the app then matches nothing by itself, so these tests open the
// Pages build through `localhost`. YouTube's API is a stub: no network, no sound.

const SHOTS = process.env.SHOTS_DIR ?? '';
const shot = async (page: Page, name: string): Promise<void> => {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
};

const ytCalls = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { __yt?: { calls: string[] } }).__yt?.calls ?? []);

async function openSetup(page: Page, baseURL: string | undefined): Promise<void> {
  await stubYoutube(page);
  await page.addInitScript(() => localStorage.setItem('hypercycling.setup.advanced', '0'));
  await page.goto(`${(baseURL ?? '').replace('127.0.0.1', 'localhost')}#/setup/music-climbs`);
  await expect(page.getByTestId('bar-music')).toHaveText(/Music: auto|Muzyka: auto/);
}

// eslint-disable-next-line no-empty-pattern -- Playwright wants the pattern
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'pages', 'runs on the pages build only');
});

for (const [locale, lang] of [
  ['en-GB', 'en'],
  ['pl-PL', 'pl'],
] as const) {
  test.describe(lang, () => {
    test.use({ locale, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test('the music sheet and the songs view fit a phone', async ({ page, baseURL }) => {
      const errors: string[] = [];
      page.on('pageerror', (err) => errors.push(err.message));
      await openSetup(page, baseURL);
      await page.getByTestId('bar-music').tap();
      const sheet = page.getByTestId('music-sheet');
      await expect(sheet).toBeVisible();
      await shot(page, `music-sheet-auto-${lang}`);
      await sheet.getByText(lang === 'pl' ? 'Gatunki' : 'Genres', { exact: true }).tap();
      await sheet.getByTestId('music-sheet-rock').tap();
      await expect(sheet.getByTestId('music-sheet-rock')).toHaveAttribute('aria-pressed', 'true');
      await expect(sheet.getByTestId('music-sheet-songs')).toBeEnabled();
      await shot(page, `music-sheet-genres-${lang}`);
      const small = await sheet
        .locator('button')
        .evaluateAll((els) =>
          els
            .map((el) => [el.textContent, el.getBoundingClientRect().height] as const)
            .filter(([, h]) => h < 43.5),
        );
      expect(small).toEqual([]);

      await sheet.getByTestId('music-sheet-songs').tap();
      await expect(
        page.getByRole('heading', {
          name: lang === 'pl' ? 'Utwory w tym treningu' : 'Songs in this ride',
        }),
      ).toBeVisible();
      await expect(page.getByTestId('soundtrack-own')).toBeAttached();
      await shot(page, `music-songs-${lang}`);
      const first = page.getByTestId('soundtrack-song').first();
      const gone = (await first.getAttribute('data-song'))!;
      await first.getByTestId('soundtrack-replace').tap();
      await expect(page.locator(`[data-song="${gone}"]`)).toHaveCount(0);
      const sideways = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(sideways).toBeLessThanOrEqual(1);
      await page.getByTestId('soundtrack-next').tap();
      await expect(page.getByTestId('bar-music')).toHaveText(
        lang === 'pl' ? 'Muzyka: gatunki' : 'Music: genres',
      );
      expect(errors).toEqual([]);
    });
  });
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('music by default, the player hidden, the song opens on YouTube, no music buttons', async ({
    page,
    baseURL,
  }) => {
    await openSetup(page, baseURL);
    await startRunningWithMusic(page);
    await expect(page.getByTestId('music-dock')).toHaveAttribute('data-visible', 'false');
    const label = page.getByTestId('now-playing');
    await expect(label).toBeVisible();
    await expect(label.getByRole('link')).toHaveAttribute(
      'href',
      /^https:\/\/www\.youtube\.com\/watch\?v=/,
    );
    await expect(label.getByRole('button')).toHaveCount(0);
    // Hidden, not stopped: the player was created and nothing paused it.
    const calls = await ytCalls(page);
    expect(calls.some((c) => c.startsWith('create:'))).toBe(true);
    expect(calls).not.toContain('pause');
    await shot(page, 'music-ride-phone');
  });

  test('a browser that blocks autoplay: the ride asks for a tap and the tap plays the song', async ({
    page,
    baseURL,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as { __ytHold: boolean }).__ytHold = true;
    });
    await openSetup(page, baseURL);
    await page.getByTestId('start').tap();
    const hint = page.getByText('Tap the screen to start the music.');
    await expect(hint).toBeVisible({ timeout: 30_000 });
    await shot(page, 'music-tap-to-play');
    const created = (await ytCalls(page)).filter((c) => /^(create|load):/.test(c));
    expect(created).toHaveLength(1); // no other recording was burnt on it
    await page.touchscreen.tap(195, 300);
    await expect(hint).toBeHidden();
    expect(await ytCalls(page)).toContain('play');
  });
});

test('a slow song: the ride waits up to 5 s with a visible count, then goes and the song joins', async ({
  page,
  baseURL,
}) => {
  await page.addInitScript(() => {
    (window as unknown as { __ytSlowMs: number }).__ytSlowMs = 19_000;
  });
  await openSetup(page, baseURL);
  await page.getByTestId('start').click(); // 10 s countdown on a big screen
  const card = page.getByTestId('countdown-card');
  await expect(card).toHaveAttribute('data-waiting', 'true', { timeout: 15_000 });
  await expect(card).toContainText('Loading music…');
  await expect(card.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await shot(page, 'music-wait');
  const screen = page.getByTestId('training-screen');
  await expect(screen).toHaveAttribute('data-status', 'running', { timeout: 8000 });
  await expect(page.getByTestId('now-playing')).toBeAttached({ timeout: 20_000 });
  const calls = await ytCalls(page);
  expect(calls.filter((c) => /^(create|load):/.test(c))).toHaveLength(1);
  expect(calls).toContain('play');
});

test('on a computer: the player shows, its caption opens the song, hiding it keeps the music', async ({
  page,
  baseURL,
}) => {
  await openSetup(page, baseURL);
  await startRunningWithMusic(page);
  const dock = page.getByTestId('music-dock');
  await expect(dock).toHaveAttribute('data-visible', 'true');
  await expect(page.getByTestId('music-player-name')).toHaveAttribute('href', /watch\?v=/);
  await shot(page, 'music-ride-pc');
  await page.getByTestId('music-player-hide').click();
  await expect(dock).toHaveAttribute('data-visible', 'false');
  await expect(page.getByTestId('now-playing').getByRole('link')).toBeVisible();
  expect(await ytCalls(page)).not.toContain('pause');
});

test('the browser’s Back from the music screens keeps the choice made before', async ({
  page,
  baseURL,
}) => {
  await openSetup(page, baseURL);
  const chip = page.getByTestId('bar-music');
  await expect(chip).toHaveText('Music: auto');
  await chip.click();
  await page.getByText('Off', { exact: true }).click();
  await page.getByTestId('music-sheet-done').click();
  await expect(chip).toHaveText('Music: off');
  await page.getByTestId('bar-more').click();
  await page.getByTestId('setup-match-music').click();
  await expect(page).toHaveURL(/#\/soundtrack\//);
  await page.goBack();
  await expect(chip).toHaveText('Music: off'); // a fresh profile alone would open with it on
});
