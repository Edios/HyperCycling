import type { Page, TestInfo } from '@playwright/test';
import type { Settings } from '../../src/domain/settings';
import { expect, test } from './fixtures';
import { seedRiders } from './hud-ride';
import { seedSettings } from './seed-settings';
import { tinyWorld } from './tiny-world';

// The largest group (ten riders): everybody is on the ride screen, and the waiting room's "Back"
// can be clicked whatever the HUD draws under it.

const NAMES = 'Ania Bartek Celina Darek Ewa Filip Gosia Hubert Iza Aleksandra-Maria'.split(' ');

async function openLobby(page: Page, info: TestInfo): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await tinyWorld(page);
  await seedSettings(page, info, null, {
    equipment: { showsWatts: true } as Settings['equipment'],
  });
  await seedRiders(
    page,
    NAMES.map((name, i) => ({ id: `rider-${i}`, name, ftp: 160 + i * 15 })),
  );
  await page.reload();
  await page.goto('./#/setup/demo-mixed');
  const setup = page.getByTestId('setup-screen');
  for (const name of NAMES) {
    const chip = setup.getByRole('button', { name: new RegExp(name) });
    if ((await chip.getAttribute('aria-pressed')) !== 'true') await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
  }
  await setup.getByTestId('bar-layout').click();
  await page.getByRole('dialog').getByText('Bottom bar (experimental)', { exact: true }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByTestId('lobby').getByRole('listitem')).toHaveCount(NAMES.length);
}

for (const hud of ['v3', 'v4'] as const)
  test.describe(`HUD ${hud}`, () => {
    test.use({ oldRideScreen: hud === 'v3' });
    test('the ride HUD lists all ten riders in every layout', async ({ page }, info) => {
      test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
      test.setTimeout(120_000);
      await page.setViewportSize({ width: 1280, height: 720 });
      await openLobby(page, info);
      await page.getByTestId('lobby').locator('..').getByRole('button', { name: 'Start' }).click();
      await expect(page.getByTestId('training-screen')).toHaveAttribute('data-status', 'running');
      const root = page.locator(`[data-hud="${hud}"]`);
      const cut: string[] = [];
      const seen = new Set<string>();
      // Pasek is outside the H cycle: the ride opens with it, and the first H leaves it.
      for (const layouts of [1, 4]) {
        for (const [width, height] of [
          [1280, 720],
          [1920, 1080],
          [1180, 820],
        ] as const) {
          await page.setViewportSize({ width, height });
          for (let i = 0; i < layouts; i += 1) {
            const layout = (await root.getAttribute('data-layout'))!;
            // The old Focus is one tile, without the list.
            if (hud === 'v4' || layout !== 'focus') {
              seen.add(layout);
              const lost = await page.getByTestId('players-list').evaluate((list) => {
                const box = list.getBoundingClientRect();
                const rows = [...list.querySelectorAll('li')];
                const out = rows.filter((li) => {
                  const r = li.getBoundingClientRect();
                  const inside =
                    r.top >= box.top - 2 && r.bottom <= Math.min(box.bottom, innerHeight) + 2;
                  const tall = [...li.children].every(
                    (c) => c.getBoundingClientRect().height <= r.height + 2,
                  );
                  return !inside || !tall || r.height < 14;
                });
                return [
                  ...out.map((li) => li.textContent),
                  ...(rows.length === 10 ? [] : ['missing']),
                ];
              });
              for (const name of lost) cut.push(`${width}x${height} ${layout}: ${name}`);
            }
            await info.attach(`${width}x${height}-${layout}`, {
              body: await page.screenshot(),
              contentType: 'image/png',
            });
            if (layouts === 1) continue;
            await page.keyboard.press('KeyH');
            await expect(root).not.toHaveAttribute('data-layout', layout);
          }
        }
        if (layouts === 1) await page.keyboard.press('KeyH');
      }
      expect(cut).toEqual([]);
      expect([...seen].sort()).toEqual([
        'bottom',
        'classic',
        'cockpit',
        'column',
        ...(hud === 'v4' ? ['focus'] : []),
      ]);
    });
  });

for (const [width, height] of [
  [1280, 720],
  [844, 390],
  [667, 375],
] as const)
  test(`new HUD: "Back" in the waiting room of ten can be clicked at ${width}x${height}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
    await page.setViewportSize({ width, height });
    await openLobby(page, info);
    await expect(page.locator('[data-hud="v4"]')).toBeVisible();
    await info.attach('lobby', { body: await page.screenshot(), contentType: 'image/png' });
    // A click that lands on anything else fails here.
    await page
      .getByTestId('lobby')
      .locator('..')
      .getByRole('button', { name: /back/i })
      .click({ timeout: 5_000 });
    await expect(page).toHaveURL(/#\/setup\/demo-mixed$/);
  });
