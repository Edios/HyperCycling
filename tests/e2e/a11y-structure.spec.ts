import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

// Landmarks, headings, names that match the visible text, and tap areas on a phone. Pages build only
// (the UI is the same in both builds).

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
});

async function violations(page: Page, rules: string[]): Promise<string[]> {
  const result = await new AxeBuilder({ page })
    .options({ runOnly: { type: 'rule', values: rules } })
    .analyze();
  return result.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
  );
}

const STRUCTURE = [
  'landmark-one-main',
  'landmark-no-duplicate-main',
  'landmark-no-duplicate-banner',
  'landmark-main-is-top-level',
  'landmark-complementary-is-top-level',
  'page-has-heading-one',
  'region',
];

for (const [hash, id] of [
  ['#/setup/demo-mixed', 'setup-screen'],
  ['#/music', 'music-page'],
  ['#/editor/demo-mixed', 'editor-screen'],
] as const) {
  test(`${hash}: one main, one banner, a heading, nothing outside landmarks`, async ({ page }) => {
    await page.goto(`./${hash}`);
    await expect(page.getByTestId(id)).toBeVisible();
    expect(await violations(page, STRUCTURE)).toEqual([]);
  });
}

test('Plan: a day is named by what it shows', async ({ page }, info) => {
  await page.clock.setFixedTime(new Date(2026, 10, 26, 18, 0)); // a Thursday
  await seedSettings(page, info, 'build-form');
  await expect(page.getByTestId('plan-day-3')).toBeVisible();
  expect(await violations(page, ['label-content-name-mismatch', 'button-name'])).toEqual([]);
  await expect(page.getByTestId('plan-day-3')).toHaveAccessibleName(/^Thu 26 .+ min ?, today$/);
  await expect(page.getByTestId('plan-day-6')).toHaveAccessibleName(/^Sun 29 ?, rest day$/);
});

/** The size of the area where a tap lands on the link, measured from its centre. */
async function tapArea(page: Page, selector: string): Promise<{ w: number; h: number }> {
  const link = page.locator(selector).first();
  await link.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  return link.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = (px: number, py: number): boolean => el.contains(document.elementFromPoint(px, py));
    const run = (dx: number, dy: number): number => {
      let n = 0;
      while (n < 400 && hit(x + dx * (n + 1), y + dy * (n + 1))) n++;
      return n;
    };
    return { w: run(-1, 0) + run(1, 0) + 1, h: run(0, -1) + run(0, 1) + 1 };
  });
}

test.describe('tap areas', () => {
  for (const vp of [
    { name: 'portrait', width: 390, height: 844 },
    { name: 'landscape', width: 844, height: 390 },
  ]) {
    test.describe(vp.name, () => {
      test.use({
        viewport: { width: vp.width, height: vp.height },
        isMobile: true,
        hasTouch: true,
      });

      for (const [hash, selector] of [
        ['#/editor/demo-mixed', '[data-testid="editor-screen"] header a[href="#/freestyle"]'],
        ['#/profile', '[data-testid="profile-no-me"] a[href="#/players"]'],
        ['#/profile', 'a[href="#/players"] >> nth=-1'],
        ['#/settings?section=profile', '[data-testid="profile-no-me"] a[href="#/players"]'],
      ] as const) {
        test(`${hash} ${selector}`, async ({ page }) => {
          await page.goto(`./${hash}`);
          await expect(page.locator(selector).first()).toBeVisible();
          const area = await tapArea(page, selector);
          // Edges fall between pixels, hence 43.
          expect(area.w).toBeGreaterThanOrEqual(43);
          expect(area.h).toBeGreaterThanOrEqual(43);
          const dir = process.env.SHOTS_DIR;
          const name = `${hash}${selector}`.replace(/\W+/g, '-');
          if (dir) await page.screenshot({ path: `${dir}/tap-${vp.name}-${name}.png` });
        });
      }
    });
  }
});
