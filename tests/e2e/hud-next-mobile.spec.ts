import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { startFromSetup } from './start-from-setup';
import { openPart } from './setup-parts';

// About the old ride screen (HUD v3), behind the `tabliczka` switch.
test.use({ oldRideScreen: true });

// F2 (owner): the Next block on a phone is read from the saddle. In portrait and held sideways, in
// every layout: its effort ring and lines at least as big as the block time's label, the next
// effort clearly visible, the RPM unit shown, nothing cut and nothing over the ring, the clock or
// the coach. Pages build only. Set SHOTS_DIR to save the screenshots.

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
});

async function startRide(page: Page, sensors: boolean): Promise<void> {
  await page.goto('./');
  if (sensors) {
    await page.waitForFunction(() => window.__hcBle !== undefined);
    await page.evaluate(() => {
      const hook = window.__hcBle!;
      const fake = hook.installFake({
        trainer: new hook.FakeTrainer({ noiseW: 0, freeRidePowerW: 180, powerTimeConstantMs: 300 }),
        hr: new hook.FakeHrSensor({ bpm: () => 148 }),
      });
      setInterval(() => fake.pump(Date.now()), 500);
    });
  }
  await page.evaluate(() => {
    location.hash = '#/setup/demo-mixed';
  });
  const setup = page.getByTestId('setup-screen');
  if (sensors) {
    await openPart(page, 'bike');
    await setup.getByRole('button', { name: 'Connect trainer' }).click();
    await setup.getByRole('button', { name: 'Connect strap' }).click();
    await expect(setup.getByText('148 bpm')).toBeVisible();
  }
  await startFromSetup(page);
  const screenEl = page.getByTestId('training-screen');
  await expect(async () => {
    if ((await screenEl.getAttribute('data-status')) === 'idle') await page.keyboard.press('Space');
    await expect(screenEl).toHaveAttribute('data-status', 'running', { timeout: 1500 });
  }).toPass({ timeout: 20_000 });
}

interface NextCheck {
  timeLabel: number;
  ring: number;
  effort: number;
  lines: number[];
  unit: string;
  cadenceUnit: string;
  overflow: number;
  overlaps: string[];
}

function measure(page: Page): Promise<NextCheck> {
  return page.evaluate(() => {
    const px = (el: Element | null | undefined) =>
      el ? parseFloat(getComputedStyle(el).fontSize) : 0;
    const shown = (el: Element | null | undefined) =>
      !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
    const next = document.querySelector('[data-testid="next-block"]')!;
    const nb = next.getBoundingClientRect();
    const timeLabel = document.querySelector('[data-zone="time"]')!.firstElementChild;
    const ringBox = next.querySelector('b');
    const name = next.querySelector('[data-testid="next-rpm"]')?.parentElement;
    const unit = next.querySelector('[data-testid="next-rpm"] + small');
    const cadenceUnit = document.querySelector('[data-testid="rpm-value"] small');
    let overflow = 0;
    for (const el of next.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || getComputedStyle(el).display === 'none') continue;
      overflow = Math.max(
        overflow,
        nb.top - r.top,
        r.bottom - nb.bottom,
        nb.left - r.left,
        r.right - nb.right,
      );
    }
    const overlaps: string[] = [];
    for (const id of ['effort-group', 'block-timer', 'coach-slot']) {
      const o = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
      if (!o) continue;
      const w = Math.min(o.right, nb.right) - Math.max(o.left, nb.left);
      const h = Math.min(o.bottom, nb.bottom) - Math.max(o.top, nb.top);
      if (w > 1 && h > 1) overlaps.push(id);
    }
    return {
      timeLabel: px(timeLabel),
      ring: ringBox?.parentElement?.getBoundingClientRect().height ?? 0,
      effort: px(ringBox),
      lines: [px(next.querySelector('[data-testid="next-duration"]')), px(name)],
      unit: shown(unit) ? (unit!.textContent ?? '') : '',
      cadenceUnit: shown(cadenceUnit)
        ? getComputedStyle(cadenceUnit!).textTransform + ':' + cadenceUnit!.textContent
        : '',
      overflow: Math.round(overflow),
      overlaps,
    };
  });
}

async function check(page: Page, name: string): Promise<void> {
  const m = await measure(page);
  expect(m.ring, `${name}: next ring`).toBeGreaterThanOrEqual(40);
  expect(m.effort, `${name}: next effort`).toBeGreaterThanOrEqual(15);
  for (const l of m.lines) expect(l, `${name}: next line`).toBeGreaterThanOrEqual(m.timeLabel);
  expect(m.unit, `${name}: next rpm unit`).toBe('rpm');
  expect(m.cadenceUnit, `${name}: cadence unit`).toBe('uppercase:rpm');
  expect(m.overflow, `${name}: next content cut`).toBeLessThanOrEqual(2);
  expect(m.overlaps, `${name}: next over`).toEqual([]);
  const dir = process.env.SHOTS_DIR;
  if (dir) await page.screenshot({ path: `${dir}/next-${name}.png` });
}

for (const sensors of [false, true]) {
  test(`portrait 390x844${sensors ? ' with sensors' : ''}: the next block reads from the saddle`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await startRide(page, sensors);
    await expect(page.locator('[data-hud="v3"]')).toHaveAttribute('data-layout', 'portrait');
    await check(page, `portrait${sensors ? '-sensors' : ''}`);
  });
}

test('held sideways 844x390: the next block reads from the saddle in every layout', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 844, height: 390 });
  await startRide(page, true);
  const hud = page.locator('[data-hud="v3"]');
  for (const layout of ['classic', 'cockpit', 'column'] as const) {
    await expect(async () => {
      if ((await hud.getAttribute('data-layout')) !== layout) await page.keyboard.press('KeyH');
      await expect(hud).toHaveAttribute('data-layout', layout, { timeout: 500 });
    }).toPass({ timeout: 10_000 });
    await check(page, `landscape-${layout}`);
  }
});
