import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { startFromSetup } from './start-from-setup';
import { openPart } from './setup-parts';

// The big coach cue of an Experience ride must never overlap the control buttons or the timeline
// (owner report: on a phone in portrait the text ran over both). Pages build only.

const PORTRAIT = [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];
const LANDSCAPE = [{ width: 915, height: 412 }];
// Wider screens keep the full, unclipped text (a regression here cut the cue off at 1024x768 and
// on a portrait tablet, which is wider than the phone breakpoint).
const WIDE = [
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
];
// The longest real cues (pl.ts / en.ts), forced into the overlay so every run measures the worst case.
const LONGEST = [
  'Za 10 s: zmniejsz opór → wysiłek 7',
  'In 10 s: reduce resistance → effort 7',
  'Dodaj jeden stopień, RPM 90.',
];

async function startExperience(page: Page): Promise<void> {
  await page.goto('./#/setup/class-neon-grid-45?exp=neon-grid-45');
  await startFromSetup(page);
  await expect(page.getByTestId('training-screen')).toBeVisible();
  await expect(async () => {
    if ((await page.getByTestId('training-screen').getAttribute('data-status')) === 'idle')
      await page.keyboard.press('Space');
    await expect(page.getByTestId('training-screen')).toHaveAttribute('data-status', 'running', {
      timeout: 1500,
    });
  }).toPass({ timeout: 20_000 });
}

interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** Box of the cue text itself (its glyph lines), plus the boxes of everything it must not cover. */
async function measure(page: Page, force?: string) {
  return page.evaluate((forced) => {
    const cue = document.querySelector<HTMLElement>('[data-testid="coach-overlay"]');
    if (!cue) return null;
    if (forced) cue.textContent = forced;
    // Measure the resting layout: the entrance scales and the exit slides the text on purpose.
    cue.getAnimations().forEach((a) => a.cancel());
    const range = document.createRange();
    range.selectNodeContents(cue);
    const r = range.getBoundingClientRect();
    const box = (e: Element): Box => {
      const b = e.getBoundingClientRect();
      return { top: b.top, bottom: b.bottom, left: b.left, right: b.right };
    };
    const lineHeight = parseFloat(getComputedStyle(cue).lineHeight);
    // The text itself: the plate behind it may be taller.
    const lines = Math.round(r.height / lineHeight);
    const blockers = [
      ...document.querySelectorAll('[data-testid="training-screen"] button'),
      ...document.querySelectorAll('[data-testid="timeline"]'),
      ...document.querySelectorAll('[data-g]'),
    ]
      .filter((e) => !e.contains(cue) && e.getBoundingClientRect().width > 0)
      .map((e) => ({
        name: e.getAttribute('data-g') ?? e.getAttribute('data-testid') ?? e.tagName,
        ...box(e),
      }));
    return {
      text: { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
      lines,
      vw: window.innerWidth,
      blockers,
    };
  }, force);
}

/** Skips blocks until a cue shows (they fire at block starts), then measures it. */
async function nextCue(page: Page, force?: string) {
  let m: Awaited<ReturnType<typeof measure>> = null;
  await expect(async () => {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(500);
    m = await measure(page, force);
    expect(m).not.toBeNull();
  }).toPass({ timeout: 40_000, intervals: [100] });
  return m!;
}

for (const size of [...PORTRAIT, ...LANDSCAPE, ...WIDE]) {
  test(`Experience coach cue does not overlap controls at ${size.width}x${size.height}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'pages', 'runs on the pages build only');
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await startExperience(page);
    // The natural cue, then each of the longest texts.
    for (const force of [undefined, ...LONGEST]) {
      const m = await nextCue(page, force);
      await page.screenshot({ path: `test-results/coach-${size.width}x${size.height}.png` });
      const label = force ?? 'natural cue';
      // Two lines is the phone rule; wide screens only need the whole text to show without overlap.
      if (size.width <= 760) expect(m.lines, `${label}: at most two lines`).toBeLessThanOrEqual(2);
      expect(m.text.left).toBeGreaterThanOrEqual(-1);
      expect(m.text.right).toBeLessThanOrEqual(m.vw + 1);
      const hits = m.blockers
        .filter(
          (b) =>
            Math.min(b.right, m.text.right) - Math.max(b.left, m.text.left) > 1 &&
            Math.min(b.bottom, m.text.bottom) - Math.max(b.top, m.text.top) > 1,
        )
        .map((b) => `${b.name} ${JSON.stringify(b)} vs text ${JSON.stringify(m.text)}`);
      expect(hits, `${label}: cue overlaps`).toEqual([]);
    }
  });
}

// Audit A1 review: on a short phone held upright (360x640) the coach plate lies over the ring
// panel; it must never cover the knob command ("Turn up"), which it often announces itself.
test('knob bike at 360x640: the coach cue never covers the knob command', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'pages', 'runs on the pages build only');
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('./#/setup/demo-mixed');
  await startFromSetup(page);
  const screenEl = page.getByTestId('training-screen');
  await expect(async () => {
    if ((await screenEl.getAttribute('data-status')) === 'idle') await page.keyboard.press('Space');
    await expect(screenEl).toHaveAttribute('data-status', 'running', { timeout: 1500 });
  }).toPass({ timeout: 20_000 });
  let checked = 0;
  for (let i = 0; i < 12 && checked < 3; i += 1) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(500);
    const boxes = await page.evaluate(() => {
      const cue = document.querySelector<HTMLElement>('[data-testid="coach-overlay"]');
      const cmd = document.querySelector<HTMLElement>('[data-testid="resistance-command"]');
      if (!cue || !cmd) return null;
      cue.getAnimations().forEach((a) => a.cancel());
      const range = document.createRange();
      range.selectNodeContents(cue);
      const a = range.getBoundingClientRect();
      const b = cmd.getBoundingClientRect();
      return {
        x: Math.min(a.right, b.right) - Math.max(a.left, b.left),
        y: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
      };
    });
    if (!boxes) continue;
    checked += 1;
    expect(boxes.x > 1 && boxes.y > 1, 'cue over the knob command').toBe(false);
  }
  expect(checked, 'a cue and a knob command were on screen together').toBeGreaterThan(0);
});

// HUD audit: in Klasyczny the controls fade in over the coach plate, so a woken bar lay over the
// command ("In 5 s: add resistance") the rider was about to follow.
for (const size of [
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 844, height: 390 },
]) {
  test(`Classic at ${size.width}x${size.height}: the woken control bar never covers the coach cue`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'pages', 'runs on the pages build only');
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await page.goto('./#/setup/demo-mixed');
    await openPart(page, 'screen');
    await page.getByRole('button', { name: /Basic/ }).last().click();
    await startFromSetup(page);
    const screenEl = page.getByTestId('training-screen');
    await expect(async () => {
      if ((await screenEl.getAttribute('data-status')) === 'idle')
        await page.keyboard.press('Space');
      await expect(screenEl).toHaveAttribute('data-status', 'running', { timeout: 1500 });
    }).toPass({ timeout: 20_000 });
    await expect(page.locator('[data-hud]')).toHaveAttribute('data-layout', 'classic');
    let checked = 0;
    for (let i = 0; i < 12 && checked < 2; i += 1) {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(500);
      await page.mouse.move(3, 3);
      await page.mouse.move(9, 9);
      await expect(page.getByTestId('controls')).toHaveAttribute('data-hidden', 'false');
      const hits = await page.evaluate(() => {
        const cue = document.querySelector<HTMLElement>('[data-testid="coach-overlay"]');
        if (!cue) return null;
        cue.getAnimations().forEach((a) => a.cancel());
        const range = document.createRange();
        range.selectNodeContents(cue);
        const text = range.getBoundingClientRect();
        return [...document.querySelectorAll('[data-testid="controls"] button')]
          .filter((b) => {
            const r = b.getBoundingClientRect();
            return (
              r.width > 0 &&
              Math.min(r.right, text.right) - Math.max(r.left, text.left) > 1 &&
              Math.min(r.bottom, text.bottom) - Math.max(r.top, text.top) > 1
            );
          })
          .map((b) => b.getAttribute('aria-label'));
      });
      if (hits === null) continue;
      checked += 1;
      expect(hits, 'buttons over the cue').toEqual([]);
    }
    expect(checked, 'a cue was on screen with the bar woken').toBeGreaterThan(0);
  });
}
