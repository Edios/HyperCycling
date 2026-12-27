import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { matchMusicInSetup, startRunningWithMusic, stubYoutube } from './music-player';

// "Paused" on the old plain tiles lies above them and above the song label (on a phone in portrait the
// label is a strip at the same place). Pages build only (the UI is the same in both builds).

/** What covers "Paused": the topmost element at points along its middle, itself left out. */
function covering(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // The new ride screen says it in the time tile, the old one on a plate of its own.
    const tile = document.querySelector<HTMLElement>('[data-hud="v4"] [data-testid="block-timer"]');
    const paused = [
      ...(tile ?? document).querySelectorAll<HTMLElement>(tile ? 'span' : '[role="status"]'),
    ].find((el) => el.textContent?.startsWith('Paused'));
    if (!paused) return ['no "Paused" on the page'];
    // Some layers let taps through, and elementFromPoint would skip them.
    const style = document.createElement('style');
    style.textContent = '* { pointer-events: auto !important; }';
    document.head.append(style);
    // A see-through pill leaves the song title readable behind the word.
    const seeThrough = !tile && getComputedStyle(paused).backgroundColor.startsWith('rgba');
    const r = paused.getBoundingClientRect();
    const out = new Set<string>(seeThrough ? ['see-through'] : []);
    for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      for (const fy of [0.25, 0.5, 0.75]) {
        const top = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy);
        // The clock's transparent line box and the tile's own layers are not in the way.
        if (top && !paused.contains(top) && !tile?.contains(top) && !top.contains(paused)) {
          const named = top.closest<HTMLElement>('[data-testid]')?.dataset.testid;
          out.add(named ?? top.tagName);
        }
      }
    }
    style.remove();
    return [...out];
  });
}

for (const old of [false, true])
  for (const vp of [
    { name: 'pc', width: 1280, height: 720, touch: false },
    { name: 'phone portrait', width: 390, height: 844, touch: true },
    { name: 'phone landscape', width: 844, height: 390, touch: true },
  ]) {
    test.describe(`${vp.name}, ${old ? 'old' : 'new'} ride screen`, () => {
      test.use({
        oldRideScreen: old,
        viewport: { width: vp.width, height: vp.height },
        isMobile: vp.touch,
        hasTouch: vp.touch,
      });

      test('nothing covers "Paused", with music playing', async ({ page }, info) => {
        test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
        await stubYoutube(page);
        await matchMusicInSetup(page, 'demo-mixed');
        await startRunningWithMusic(page);
        const ride = page.getByTestId('training-screen');
        await expect(ride).toHaveAttribute('data-background', old ? 'basic' : 'world');
        await page.keyboard.press('Space');
        await expect(ride).toHaveAttribute('data-status', 'paused');
        const dir = process.env.SHOTS_DIR;
        const file = `paused-${old ? 'old-' : ''}${vp.name.replace(' ', '-')}.png`;
        if (dir) await page.screenshot({ path: path.join(dir, file) });
        expect(await covering(page)).toEqual([]);
      });
    });
  }
