import { expect, test } from './fixtures';
import {
  matchMusicInSetup,
  playerProblems,
  showPlayer,
  startRunningWithMusic,
  stubYoutube,
  wakeControls,
} from './music-player';
import { startFromSetup } from './start-from-setup';
import { openPart } from './setup-parts';

// About the old ride screen (HUD v3), behind the `tabliczka` switch.
test.use({ oldRideScreen: true });

// HUD audit: a tablet held upright (768 x 1024) gets the portrait HUD - the one a phone upright
// has - so the numbers are read at a size that suits the screen; a laptop and a TV keep their
// layouts. Pages build only.

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
});

for (const [name, size, layout] of [
  ['tablet upright', { width: 768, height: 1024 }, 'portrait'],
  ['tablet sideways', { width: 1024, height: 768 }, 'classic'],
  ['laptop', { width: 1280, height: 800 }, 'classic'],
] as const) {
  test(`${name}: the ride draws the ${layout} HUD`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('./#/setup/demo-mixed');
    await startFromSetup(page);
    const screenEl = page.getByTestId('training-screen');
    await expect(screenEl).toBeVisible();
    await expect(async () => {
      if ((await screenEl.getAttribute('data-status')) === 'idle')
        await page.keyboard.press('Space');
      await expect(screenEl).toHaveAttribute('data-status', 'running', { timeout: 1500 });
    }).toPass({ timeout: 20_000 });
    await expect(page.locator('[data-hud="v3"]')).toHaveAttribute('data-layout', layout);
    // Nothing runs off the screen.
    const overflow = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - innerWidth,
      y: document.documentElement.scrollHeight - innerHeight,
    }));
    expect(overflow.x).toBeLessThanOrEqual(1);
    expect(overflow.y).toBeLessThanOrEqual(1);
  });
}

test('tablet upright: a chosen Focus stays Focus', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto('./#/setup/demo-mixed');
  await openPart(page, 'screen');
  const dialog = page.getByRole('dialog', { name: 'Screen' });
  await dialog.getByText('Top bar', { exact: true }).click();
  await startFromSetup(page);
  await expect(page.getByTestId('training-screen')).toBeVisible();
  await expect(page.locator('[data-hud="v3"]')).toHaveAttribute('data-layout', 'focus');
});

// The music player takes a column on a tablet upright. With the knob command and the HR target the
// ring shrank to 89 px with the word "Effort" lying over its numeral (HUD audit, #248). Test mode's
// freestyle ride with music is that case: a knob bike, a strap, matched songs, ten times faster.
for (const [width, height, minRing] of [
  [768, 1024, 150],
  [800, 1280, 150],
  [600, 960, 120],
] as const) {
  test(`${width} x ${height} with the music player: a readable ring, nothing over anything`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width, height });
    await stubYoutube(page);
    // Test mode has a storage of its own: the address asks for the old screen there too.
    await page.goto('./?tabliczka=0#/settings?section=testMode');
    await page.getByTestId('test-mode-enter').click();
    await page.getByTestId('scenario-start-freestyleMusic').click();
    await expect(page.getByTestId('setup-screen')).toBeVisible();
    await startRunningWithMusic(page);
    // On a tablet, as on a phone, the player is shown only by the rider's word.
    await showPlayer(page);
    await expect(page.locator('[data-hud="v3"]')).toHaveAttribute('data-layout', 'portrait');
    // The knob command is what takes the ring's room.
    await expect(page.getByTestId('resistance-command')).toBeVisible({ timeout: 90_000 });

    // Read from the saddle, and the word inside the ring stays under the number.
    const ring = (await page.getByTestId('effort-ring-box').boundingBox())!;
    expect(ring.width, 'ring width').toBeGreaterThanOrEqual(minRing);
    const gap = await page.evaluate(() => {
      const text = (q: string): DOMRect => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector(q)!);
        return range.getBoundingClientRect();
      };
      // A new effort rolls the number in from 38 % of the ring away (EffortRing), and the knob
      // command this test waits for comes with a new effort: measure the number where it lands.
      // Finished and read in one go, so no later roll can start in between.
      const ringBox = document.querySelector('[data-testid="effort-ring-box"]')!;
      for (const animation of ringBox.getAnimations({ subtree: true })) animation.finish();
      const numeral = text('[data-testid="effort-value-number"]');
      const word = text('[data-testid="effort-ring-word"]');
      // The display numeral's line box is taller than its digits: allow its descender.
      return word.top - (numeral.bottom - numeral.height * 0.15);
    });
    expect(gap, 'the ring word clears the numeral').toBeGreaterThanOrEqual(0);

    await wakeControls(page);
    expect(await playerProblems(page)).toEqual([]);
  });
}

// Owner: on a tablet, as on a phone, the music player is not shown until the rider asks for it.
for (const [name, size, touch] of [
  ['a touch tablet upright', { width: 768, height: 1024 }, true],
  ['a touch tablet sideways', { width: 1024, height: 768 }, true],
  ['a tablet-sized upright window', { width: 800, height: 1280 }, false],
] as const) {
  test.describe(name, () => {
    test.use({ viewport: size, hasTouch: touch, isMobile: touch });
    test('the music plays with the player hidden', async ({ page }) => {
      test.setTimeout(90_000);
      await stubYoutube(page);
      await matchMusicInSetup(page, 'tempo-30');
      await startRunningWithMusic(page);
      await expect(page.getByTestId('music-dock')).toHaveAttribute('data-visible', 'false');
      // The corner label names the song instead, and covers no tile and not the axis.
      await expect(page.getByTestId('now-playing')).toBeVisible();
      const covered = await page.evaluate(() => {
        const a = document.querySelector('[data-testid="now-playing"]')!.getBoundingClientRect();
        return [
          ...document.querySelectorAll('[data-hud="v3"] [data-zone], [data-testid="timeline"]'),
        ]
          .filter((el) => {
            const b = el.getBoundingClientRect();
            return (
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
            );
          })
          .map((el) => el.getAttribute('data-zone') ?? el.getAttribute('data-testid'));
      });
      expect(covered, 'under the song label').toEqual([]);
    });
  });
}

test('a laptop keeps the music player shown', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await stubYoutube(page);
  await matchMusicInSetup(page, 'tempo-30');
  await startRunningWithMusic(page);
  await expect(page.getByTestId('music-dock')).toHaveAttribute('data-visible', 'true');
});
