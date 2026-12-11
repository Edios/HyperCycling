import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

// No main page may be wider than a 390 px phone, in Polish or English. Polish names run longer, so
// a box that only overflows with them is caught here (the Plan tab was 409 px wide with a plan
// running: the hidden "(to do)" status of a long, ellipsised workout name sat past the edge).

// Thursday 26 November 2026, evening: a fixed day, so the Plan tab always shows the same week.
const THURSDAY = new Date(2026, 10, 26, 18, 0);

/** Each page with what shows once it has rendered its content (so the measure is not too early). */
const PAGES: [name: string, route: string, ready: (page: Page, plan: boolean) => Locator][] = [
  ['Start', '#/', (page) => page.getByTestId('home-today')],
  [
    'Plan',
    '#/plan',
    (page, plan) =>
      plan ? page.locator('[data-testid^="week-1-"]').first() : page.getByTestId('plan-empty'),
  ],
  ['Freestyle', '#/freestyle', (page) => page.getByTestId('workout-card').first()],
  ['Experience', '#/experiences', (page) => page.getByTestId('experience-grid')],
  ['Music', '#/music', (page) => page.getByTestId('music-mine')],
  ['Profile', '#/profile', (page) => page.getByTestId('profile-screen')],
];

/** The page's width, plus the boxes and text that reach past the right edge (for the message). */
async function measure(page: Page): Promise<{ width: number; offenders: string[] }> {
  return page.evaluate(() => {
    const limit = window.innerWidth + 0.5;
    const describe = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).split(' ')[0]}` : ''}`;
    const offenders: string[] = [];
    for (const el of document.querySelectorAll('body *')) {
      const box = el.getBoundingClientRect();
      if (box.width > 0 && box.right > limit) {
        offenders.push(`${describe(el)} right ${Math.round(box.right)}`);
      }
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const right = Math.max(0, ...Array.from(range.getClientRects(), (r) => r.right));
      if (right > limit && node.parentElement) {
        offenders.push(
          `"${node.textContent?.trim().slice(0, 40)}" in ${describe(node.parentElement)}`,
        );
      }
    }
    return { width: document.scrollingElement?.scrollWidth ?? 0, offenders: offenders.slice(0, 8) };
  });
}

for (const lang of ['pl', 'en'] as const) {
  for (const plan of [null, 'build-form']) {
    test(`phone 390 px, ${lang}, ${plan ? 'plan running' : 'no plan'}: no page is wider than the screen`, async ({
      page,
    }, info) => {
      await page.clock.setFixedTime(THURSDAY);
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, info, plan, { lang });
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      for (const [name, route, ready] of PAGES) {
        await page.goto(`./${route}`);
        await expect(ready(page, plan !== null)).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const { width, offenders } = await measure(page);
        expect(
          width,
          `${name} (${lang}) is ${width} px wide: ${offenders.join('; ')}`,
        ).toBeLessThanOrEqual(390);
      }
    });
  }
}
