import type { Locator, Page } from '@playwright/test';
import { rideKeysReady } from './ride-keys';
import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

/**
 * The settings of a ride are the three sheets of the setup (Sound, Screen, Devices), each a button
 * of the control bar. The ride goes on beside them: the time and the effort stay in sight, Pause
 * and Next stay one tap away, and a change works at once. Polish, as the owner rides.
 *
 * SHOTS_DIR=<dir> also saves a picture of every step.
 */
const SIZES = [
  [390, 844],
  [360, 640],
  [844, 390],
  [667, 375],
  [768, 1024],
  [1440, 900],
] as const;

async function shot(page: Page, name: string): Promise<void> {
  const dir = process.env.SHOTS_DIR;
  if (!dir) return;
  const { width, height } = page.viewportSize()!;
  await page.screenshot({ path: `${dir}/${width}x${height}-${name}.png` });
}

/** Which of the live numbers the sheet lies over: the time and the effort must stay in sight. */
async function covered(sheet: Locator): Promise<string[]> {
  return sheet.evaluate((el) => {
    const s = el.getBoundingClientRect();
    return ['block-timer', 'effort-value-number'].filter((id) => {
      const live = document.querySelector(`[data-testid="${id}"]`)!;
      // The digits themselves, not the tile round them.
      const texts = document.createTreeWalker(live, NodeFilter.SHOW_TEXT);
      while (texts.nextNode() && !/\d/.test(texts.currentNode.textContent ?? ''));
      const range = document.createRange();
      range.selectNodeContents(texts.currentNode);
      const b = range.getBoundingClientRect();
      return (
        Math.min(b.right, s.right) - Math.max(b.left, s.left) > 1 &&
        Math.min(b.bottom, s.bottom) - Math.max(b.top, s.top) > 1
      );
    });
  });
}

for (const [width, height] of SIZES) {
  const phone = Math.min(width, height) <= 500;
  const over = phone || height > width; // the sheet lies over the control bar
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: over });

    test('the three sheets during a ride', async ({ page }, info) => {
      test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
      test.setTimeout(120_000);
      await page.clock.install();
      await seedSettings(page, info, null, { lang: 'pl', bikeSetupDone: true });
      await page.reload();
      await page.evaluate(() => (location.hash = '#/setup/demo-mixed'));
      await page.getByTestId('start').click();
      await rideKeysReady(page);
      await page.clock.runFor(200);
      await page.getByRole('button', { name: 'Ruszam od razu' }).click();
      const ride = page.getByTestId('training-screen');
      await expect(ride).toHaveAttribute('data-status', 'running');
      await page.clock.runFor(1000);

      const controls = page.getByTestId('controls');
      const open = async (id: 'sound' | 'screen' | 'devices') => {
        await page.mouse.move(width / 2, 5);
        await page.mouse.move(width / 2 + 9, 9);
        await expect(controls).toHaveAttribute('data-hidden', 'false');
        await page.clock.runFor(500);
        if (id === 'sound') await shot(page, 'pasek');
        await page.getByTestId(`ride-${id}`).click();
        const sheet = page.getByTestId(`sheet-${id}`);
        await expect(sheet).toBeVisible();
        await page.clock.runFor(4000); // longer than the bar stays awake
        await shot(page, id);
        return sheet;
      };

      // Every button is a thumb wide and holds its caption.
      await page.mouse.move(20, 20);
      const bad = await controls.getByRole('button').evaluateAll((els) =>
        els
          .filter((b) => {
            const r = b.getBoundingClientRect();
            const c = b.querySelector('span')!.getBoundingClientRect();
            return r.width > 0 && (r.width < 47.5 || c.left < r.left || c.right > r.right);
          })
          .map((b) => b.getAttribute('aria-label')),
      );
      expect(bad).toEqual([]);
      const rows = await controls.getByRole('button').evaluateAll((els) => [
        ...new Set(
          els
            .map((b) => b.getBoundingClientRect())
            .filter((r) => r.width > 0)
            .map((r) => Math.round(r.top + r.height / 2)),
        ),
      ]);
      expect(rows, 'one row of buttons').toHaveLength(1);

      for (const [id, name] of [
        ['sound', 'Dźwięk'],
        ['screen', 'Ekran'],
        ['devices', 'Sprzęt'],
      ] as const) {
        const sheet = await open(id);
        await expect(sheet.getByRole('heading', { level: 2 })).toHaveText(name);
        const box = (await sheet.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(box.y + box.height).toBeLessThanOrEqual(height);
        await expect.poll(() => covered(sheet), name).toEqual([]);
        // Nothing in it is wider than the sheet.
        expect(
          await sheet.evaluate((el) =>
            [el, ...el.querySelectorAll<HTMLElement>('div, label, button')]
              .filter(
                (e) =>
                  e.scrollWidth > e.clientWidth + 1 &&
                  getComputedStyle(e).overflowX !== 'visible' &&
                  e.clientWidth > 1,
              )
              .map((e) => e.textContent?.slice(0, 40)),
          ),
        ).toEqual([]);

        // One of each on the page, whether in the bar or in the sheet over it.
        await page.getByRole('button', { name: 'Pauza', exact: true }).click();
        await expect(ride).toHaveAttribute('data-status', 'paused');
        await page.getByRole('button', { name: 'Wznów', exact: true }).click();
        await expect(ride).toHaveAttribute('data-status', 'running');
        await page.getByRole('button', { name: 'Dalej: następny blok' }).click({ trial: true });

        if (id === 'screen') {
          // In every layout, picked right here.
          for (const layout of [
            'Klasyczny',
            'Kokpit',
            'Kolumna',
            'Pasek na górze',
            'Pasek na dole (eksperyment)',
          ]) {
            await sheet.getByRole('radio', { name: layout }).check({ force: true });
            await page.clock.runFor(500);
            await shot(page, `screen-${layout}`);
            await expect.poll(() => covered(sheet), `Ekran, ${layout}`).toEqual([]);
          }
          const axis = page.getByTestId('timeline');
          for (const [choice, mode] of [
            ['Cała jazda', 'fixed'],
            ['Podąża za jazdą', 'follow'],
          ] as const) {
            await sheet.getByRole('radio', { name: choice }).check({ force: true });
            await expect(axis).toHaveAttribute('data-mode', mode);
          }
        }
        if (id === 'sound') {
          await sheet.getByRole('switch', { name: 'Wycisz wszystko' }).check();
          await expect(page.getByTestId('ride-sound')).toHaveAttribute('aria-label', /wyciszony/);
        }
        await sheet.getByRole('button', { name: 'Zamknij' }).click();
        await expect(sheet).toBeHidden();
      }

      await page.keyboard.press('Space');
      await expect(ride).toHaveAttribute('data-status', 'paused');
      await page.getByRole('button', { name: 'Koniec jazdy' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    });
  });
}
