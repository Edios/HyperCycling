import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { startFromSetup } from './start-from-setup';
import { openPart } from './setup-parts';

// About the old ride screen (HUD v3), behind the `tabliczka` switch.
test.use({ oldRideScreen: true, smallWorld: false });

// HUD v3 style checks over World (pages build only: sessions autosave to the shared local
// database). The zones, backgrounds and devices are in hud-v3.spec.ts.

// Every test starts its own World scene (software WebGL in CI: ~20 s each) and shares nothing, so
// they run in parallel workers (and spread over the CI shards) instead of one after another.
test.describe.configure({ mode: 'parallel' });

async function startOverlay(page: Page): Promise<void> {
  await page.goto('./#/setup/demo-mixed');
  await openPart(page, 'screen');
  await page.getByRole('button', { name: /^World/ }).click();
  await startFromSetup(page);
  await expect(page.getByTestId('training-screen')).toBeVisible();
  await expect(async () => {
    if ((await page.getByTestId('training-screen').getAttribute('data-status')) === 'idle')
      await page.keyboard.press('Space');
    await expect(page.getByTestId('training-screen')).toHaveAttribute('data-status', 'running', {
      timeout: 1500,
    });
  }).toPass({ timeout: 30_000 });
}

async function showLayout(page: Page, id: string): Promise<void> {
  for (let i = 0; i < 6 && (await page.getByTestId(id).count()) === 0; i += 1) {
    await page.keyboard.press('KeyH');
    // The layout switches on the next render: return as soon as it is the one asked for.
    await page
      .getByTestId(id)
      .waitFor({ state: 'attached', timeout: 150 })
      .catch(() => undefined);
  }
  await expect(page.getByTestId(id)).toBeVisible();
}

/**
 * Reads until two reads 150 ms apart agree and returns the last one. If it never settles (an
 * animation that keeps running) it gives up after 6 s and returns what it has, as the sleep loops
 * it replaces did. The budget is generous on purpose: under load a single read can take a while.
 */
async function settled<T>(read: () => Promise<T>): Promise<T> {
  let previous: string | undefined;
  let stable = 0;
  let last: T | undefined;
  await expect
    .poll(
      async () => {
        last = await read();
        const now = JSON.stringify(last);
        const same = now === previous;
        previous = now;
        stable = same ? stable + 1 : 0;
        return stable >= 3;
      },
      { intervals: [150], timeout: 6000 },
    )
    .toBe(true)
    .catch(() => undefined);
  return last ?? (await read());
}

/** Ink box of the effort numeral, the word under it in the ring, and the name below the ring. */
async function ringMetrics(page: Page) {
  return page.evaluate(async () => {
    const num = document.querySelector('[data-testid="effort-value-number"]') as HTMLElement;
    const cs = getComputedStyle(num);
    // Canvas text metrics need the numeral's font loaded, or they describe the fallback font.
    await document.fonts.load(`${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`);
    // A new block rolls the numeral in from below. On a busy machine the frame clock stands on the
    // first frame for longer than any wait for two equal reads, so the roll is finished, not awaited.
    for (const roll of num.closest('[data-testid="effort-ring"]')!.getAnimations({ subtree: true }))
      roll.finish();
    const range = document.createRange();
    range.selectNodeContents(num);
    const r = range.getBoundingClientRect();
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const m = ctx.measureText(num.textContent ?? '');
    const baseline = r.top + m.fontBoundingBoxAscent;
    const inkBottom = baseline + m.actualBoundingBoxDescent;
    const box = (id: string) =>
      (document.querySelector(`[data-testid="${id}"]`) as HTMLElement).getBoundingClientRect();
    const word = box('effort-ring-word');
    const ring = box('effort-ring');
    return {
      effort: num.textContent,
      ringW: ring.width,
      numBottom: inkBottom,
      labelTop: word.top,
      labelBottom: word.bottom,
      ringBottom: ring.bottom,
      nameTop: box('effort-name').top,
    };
  });
}

async function zoneBoxes(page: Page, layout: string) {
  return page.evaluate((id) => {
    const out: { id: string; x: number; y: number; w: number; h: number }[] = [];
    document.querySelectorAll(`[data-testid="${id}"] [data-zone]`).forEach((el) => {
      const r = el.getBoundingClientRect();
      out.push({ id: el.getAttribute('data-zone') ?? '', x: r.x, y: r.y, w: r.width, h: r.height });
    });
    return out;
  }, layout);
}

for (const size of [
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
  { width: 915, height: 412 },
]) {
  test(`cockpit: zones stay on screen and never overlap at ${size.width}x${size.height}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'pages', 'runs on the pages build only');
    test.setTimeout(90_000);
    await page.setViewportSize(size);
    await startOverlay(page);
    await showLayout(page, 'layout-cockpit');
    // The panels settle after the viewport change and the layout switch: measure once they do.
    const boxes = await settled(() => zoneBoxes(page, 'layout-cockpit'));
    expect(boxes.length).toBeGreaterThanOrEqual(4);
    for (const b of boxes) {
      expect(b.x, b.id).toBeGreaterThanOrEqual(-0.5);
      expect(b.x + b.w, b.id).toBeLessThanOrEqual(size.width + 0.5);
      expect(b.y + b.h, b.id).toBeLessThanOrEqual(size.height + 0.5);
    }
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        const overlap =
          a.x < b.x + b.w - 0.5 &&
          b.x < a.x + a.w - 0.5 &&
          a.y < b.y + b.h - 0.5 &&
          b.y < a.y + a.h - 0.5;
        expect(overlap, `${a.id} vs ${b.id}`).toBe(false);
      }
    }
  });
}

test('cockpit: each wing is one tilted surface (the panels have no tilt of their own)', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'pages', 'runs on the pages build only');
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await startOverlay(page);
  await showLayout(page, 'layout-cockpit');
  const t = await page.evaluate(() => {
    const power = document.querySelector(
      '[data-testid="layout-cockpit"] [data-zone="power"]',
    ) as HTMLElement;
    return {
      wing: getComputedStyle(power.parentElement as HTMLElement).transform,
      child: getComputedStyle(power).transform,
    };
  });
  expect(t.wing).toMatch(/^matrix3d\(/);
  // A turn about the vertical axis: matrix3d entry 8 is the sine of the angle.
  const w = t.wing.slice('matrix3d('.length, -1).split(',').map(Number);
  expect(Math.abs(w[8] ?? 0)).toBeGreaterThan(0.1);
  expect(t.child).toBe('none');
});

for (const viewport of [
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
]) {
  for (const layout of ['layout-solo', 'layout-cockpit', 'layout-column']) {
    test(`ring word clears the numeral and the name: ${layout} at ${viewport.width}`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'pages', 'runs on the pages build only');
      test.setTimeout(90_000);
      await page.setViewportSize(viewport);
      await startOverlay(page);
      await showLayout(page, layout);
      await page.evaluate(() => document.fonts.ready);
      for (let step = 0; step < 3; step += 1) {
        const m = await settled(() => ringMetrics(page));
        const what = `effort ${m.effort} step ${step} ring ${m.ringW}`;
        expect(m.labelTop, what).toBeGreaterThanOrEqual(m.numBottom);
        expect(m.labelBottom, what).toBeLessThanOrEqual(m.ringBottom + 0.5);
        expect(m.nameTop, what).toBeGreaterThanOrEqual(m.ringBottom - 0.5);
        const before = await page.getByTestId('effort-name').textContent();
        await page.keyboard.press('ArrowRight');
        // The next block replaces the name; the metrics are read after that, once they settle.
        await expect(page.getByTestId('effort-name')).not.toHaveText(before ?? '');
      }
    });
  }
}
