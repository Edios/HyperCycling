import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { startFromSetup } from './start-from-setup';
import { openPart } from './setup-parts';

// About the old ride screen (HUD v3), behind the `tabliczka` switch.
test.use({ oldRideScreen: true, smallWorld: false });

// Sessions autosave to the shared local database, so the local projects would collide with each
// other; the pages build has its own IndexedDB per test and runs this on its own.

async function requireWebgl(page: Page): Promise<void> {
  await page.goto('about:blank');
  const webgl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  });
  test.skip(!webgl, 'WebGL is not available in this headless browser');
}

async function startWorld(page: Page, withPlayer: boolean): Promise<void> {
  await page.goto('./#/setup/demo-mixed');
  await openPart(page, 'screen');
  await page.getByRole('button', { name: /^World/ }).click();
  // HUD v3: World opens in Cockpit (the perspective meets in the middle of the screen).
  await expect(page.getByRole('radio', { name: 'Cockpit' })).toBeChecked();
  if (withPlayer) {
    // Two riders: the riders zone is for group rides.
    for (const [name, ftp] of [
      ['Mirek', '250'],
      ['Ania', '190'],
    ] as const) {
      await openPart(page, 'who');
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      const form = page.getByTestId('add-player-form');
      await form.getByLabel('Name').fill(name);
      await form.getByLabel('FTP (W)', { exact: true }).fill(ftp);
      await form.getByRole('button', { name: 'Add rider' }).click();
    }
    for (const name of [/Mirek/, /Ania/]) {
      const chip = (await openPart(page, 'who')).getByRole('button', { name });
      if ((await chip.getAttribute('aria-pressed')) !== 'true') await chip.click();
    }
    await openPart(page, 'screen');
    const riders = page.getByRole('switch', { name: 'Show riders' });
    await expect(riders).toBeEnabled();
    if (!(await riders.isChecked())) await riders.click();
    await expect(riders).toBeChecked();
  }
  await startFromSetup(page);
  await expect(page.getByTestId('training-screen')).toBeVisible();
}

test('World: canvas renders under the HUD, H cycles layouts, G toggles players', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'pages', 'runs on the pages build only');
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  await requireWebgl(page);
  await page.setViewportSize({ width: 1920, height: 1080 });

  await startWorld(page, true);
  const canvas = page.getByTestId('world-canvas');
  await expect(canvas).toBeVisible();
  await expect
    .poll(() => canvas.evaluate((c: HTMLCanvasElement) => c.width), { timeout: 15_000 })
    .toBeGreaterThan(300);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('training-screen')).toHaveAttribute('data-status', 'running', {
    timeout: 8000,
  });
  const shot = async (name: string): Promise<void> => {
    await page.waitForTimeout(600);
    await page.screenshot({ path: info.outputPath(`${name}.png`) });
  };

  // A group ride: every HUD v3 layout but Focus shows the riders. H: Cockpit → Column → Focus →
  // Classic.
  await expect(page.getByTestId('layout-cockpit')).toBeVisible();
  await expect(page.getByTestId('players-list')).toBeVisible();
  await shot('cockpit-players');
  await page.keyboard.press('KeyH');
  await expect(page.getByTestId('layout-column')).toBeVisible();
  await expect(page.getByTestId('players-list')).toBeVisible();
  await shot('column-players');
  await page.keyboard.press('KeyH');
  await expect(page.getByTestId('layout-focus')).toBeVisible();
  await expect(page.getByTestId('players-list')).toHaveCount(0);
  await page.keyboard.press('KeyH');
  await expect(page.getByTestId('layout-players')).toBeVisible();
  await shot('classic-players');
  await page.keyboard.press('KeyH');
  await expect(page.getByTestId('layout-cockpit')).toBeVisible();

  // G hides the riders.
  await page.keyboard.press('KeyG');
  await expect(page.getByTestId('players-list')).toHaveCount(0);
  await shot('cockpit');
  await page.keyboard.press('KeyH');
  await expect(page.getByTestId('layout-column')).toBeVisible();
  await shot('column');
  // Column: the effort numeral is at least 96 px at 1920x1080 and the panel packs upward.
  const numPx = await page
    .getByTestId('effort-value-number')
    .evaluate((n) => parseFloat(getComputedStyle(n).fontSize));
  expect(numPx).toBeGreaterThanOrEqual(96);
  await page.keyboard.press('KeyH');
  await expect(page.getByTestId('layout-focus')).toBeVisible();
  await shot('focus');
  await page.keyboard.press('KeyH');
  await expect(page.getByTestId('layout-solo')).toBeVisible();
  await shot('classic');
  await page.keyboard.press('KeyH');
  await expect(page.getByTestId('layout-cockpit')).toBeVisible();

  // A hard block: the floor (group P) is the timeline with the current block marked.
  for (let i = 0; i < 12; i += 1) {
    const effort = Number(
      (await page.getByTestId('effort-value-number').textContent())?.trim() ?? '0',
    );
    if (effort >= 8) break;
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(150);
  }
  await expect(page.getByTestId('timeline')).toHaveAttribute('data-g', 'P');
  await expect(page.getByTestId('timeline').locator('[data-state="current"]')).toHaveCount(1);
  await shot('cockpit-high-effort');

  // Phone portrait has one layout: the timeline sits at the bottom, not mid-screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('layout-portrait')).toBeVisible();
  await page.waitForTimeout(400);
  const floor = (await page.getByTestId('timeline').boundingBox())!;
  expect(floor.y + floor.height).toBeGreaterThan(844 - 24);
  const phoneNum = await page
    .getByTestId('effort-value-number')
    .evaluate((n) => parseFloat(getComputedStyle(n).fontSize));
  // A knob bike's big command (audit A1) shares the panel: the ring gives a little (was 64).
  expect(phoneNum).toBeGreaterThanOrEqual(56);
  await page.keyboard.press('KeyG');
  await expect(page.getByTestId('players-list')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Phone: riders zone lists every rider with their target, unclipped and clear of the others', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'pages', 'runs on the pages build only');
  test.setTimeout(120_000);
  await requireWebgl(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#/setup/demo-mixed');
  await openPart(page, 'screen');
  await page.getByRole('button', { name: /^World/ }).click();
  for (const [name, ftp] of [
    ['Mirek', '250'],
    ['Ania', '190'],
    ['Bartek', '300'],
  ] as const) {
    await openPart(page, 'who');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const form = page.getByTestId('add-player-form');
    await form.getByLabel('Name').fill(name);
    await form.getByLabel('FTP (W)', { exact: true }).fill(ftp);
    await form.getByRole('button', { name: 'Add rider' }).click();
  }
  await openPart(page, 'screen');
  const toggle = page.getByRole('switch', { name: 'Show riders' });
  await expect(toggle).toBeEnabled();
  if (!(await toggle.isChecked())) await toggle.click();
  await startFromSetup(page);
  await expect(page.getByTestId('training-screen')).toBeVisible();

  const list = page.getByTestId('players-list');
  await expect(list).toBeVisible();
  // HUD v3: who rides and how many watts, nothing else (owner review 28.11).
  for (const name of ['Mirek', 'Ania', 'Bartek']) await expect(list).toContainText(name);
  await expect(list.locator('li b')).toHaveCount(3);
  for (const watts of await list.locator('li b').allTextContents()) {
    expect(watts).toMatch(/^\d+ W$/);
  }
  await expect(list).not.toContainText('FTP');

  const box = (await list.boundingBox())!;
  expect(box.height).toBeGreaterThan(24);
  const fits = await list.evaluate((el) => {
    const ul = el.querySelector('ul')!;
    return {
      panel: el.scrollHeight <= el.clientHeight + 1,
      listOk: ul.scrollHeight <= ul.clientHeight + 1 || getComputedStyle(ul).overflowY === 'auto',
    };
  });
  expect(fits.panel).toBe(true);
  expect(fits.listOk).toBe(true);
  for (const name of ['Mirek', 'Ania', 'Bartek']) {
    const r = (await list.getByText(name, { exact: true }).boundingBox())!;
    expect(r.y).toBeGreaterThanOrEqual(box.y - 1);
    expect(r.y + r.height).toBeLessThanOrEqual(box.y + box.height + 1);
  }
  for (const zone of ['power', 'time', 'cadence', 'next']) {
    const other = page.locator(`[data-hud="v3"] [data-zone="${zone}"]`).first();
    if ((await other.count()) === 0) continue;
    const o = (await other.boundingBox())!;
    const overlap = !(o.y + o.height <= box.y + 0.5 || o.y >= box.y + box.height - 0.5);
    expect(overlap, `riders overlap the ${zone} zone`).toBe(false);
  }
});

const GEOMETRY_VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 915, height: 412 },
  { width: 844, height: 390 },
  { width: 740, height: 360 },
  { width: 667, height: 375 },
  { width: 568, height: 320 },
];

const LAYOUT_TESTIDS = [
  'layout-solo',
  'layout-players',
  'layout-cockpit',
  'layout-column',
  'layout-focus',
  'layout-portrait',
];

interface PanelBox {
  g: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Every visible zone (HUD v3) or group panel (Focus) with its box, plus the riders' text fit. */
async function readPanels(page: Page): Promise<{
  panels: PanelBox[];
  riders: { name: string; ftp: boolean; ok: boolean }[];
}> {
  return page.evaluate(() => {
    const panels: PanelBox[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-zone], [data-g]'))) {
      const g = el.dataset.zone ?? el.dataset.g ?? '';
      if (!el.dataset.zone && !['W', 'C', 'M', 'R', 'P'].includes(g)) continue;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05)
        continue;
      panels.push({ g, x: r.x, y: r.y, w: r.width, h: r.height });
    }
    const riders: { name: string; ftp: boolean; ok: boolean }[] = [];
    const list = document.querySelector<HTMLElement>('[data-testid="players-list"]');
    const ul = list?.querySelector('ul');
    if (list && ul) {
      const scrolls =
        getComputedStyle(ul).overflowY === 'auto' || ul.scrollHeight <= ul.clientHeight;
      const lr = list.getBoundingClientRect();
      for (const li of Array.from(ul.querySelectorAll('li'))) {
        const name = li.querySelector('span')?.textContent ?? '';
        const ftp = li.querySelector('b');
        const rr = li.getBoundingClientRect();
        const inside = rr.bottom <= lr.bottom + 1 && rr.top >= lr.top - 1;
        // A row outside the panel is fine only when the list scrolls (it can be reached).
        riders.push({ name, ftp: ftp !== null, ok: inside || scrolls });
      }
    }
    return { panels, riders };
  });
}

test('HUD geometry: no panel intersects another at phone sizes, riders on and off', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'pages', 'runs on the pages build only');
  test.setTimeout(240_000);
  await requireWebgl(page);
  await page.setViewportSize(GEOMETRY_VIEWPORTS[1]!);
  await page.goto('./#/setup/demo-mixed');
  await openPart(page, 'screen');
  await page.getByRole('button', { name: /^World/ }).click();
  for (const [name, ftp] of [
    ['Mirek', '250'],
    ['Ania', '190'],
    ['Bartek', '300'],
  ] as const) {
    await openPart(page, 'who');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const form = page.getByTestId('add-player-form');
    await form.getByLabel('Name').fill(name);
    await form.getByLabel('FTP (W)', { exact: true }).fill(ftp);
    await form.getByRole('button', { name: 'Add rider' }).click();
  }
  await openPart(page, 'screen');
  const toggle = page.getByRole('switch', { name: 'Show riders' });
  await expect(toggle).toBeEnabled();
  if (!(await toggle.isChecked())) await toggle.click();
  await startFromSetup(page);
  await expect(page.getByTestId('training-screen')).toBeVisible();

  const problems: string[] = [];
  for (const vp of GEOMETRY_VIEWPORTS) {
    await page.setViewportSize(vp);
    for (const ridersOn of [true, false]) {
      const hasList = (await page.getByTestId('players-list').count()) > 0;
      if (hasList !== ridersOn && (ridersOn || hasList)) await page.keyboard.press('KeyG');
      // Walk the four layouts (Classic, Cockpit, Column, Focus) once per state.
      for (let step = 0; step < 4; step += 1) {
        await page.waitForTimeout(250);
        const focus = (await page.getByTestId('focus-layer').count()) > 0;
        let layout = focus ? 'focus' : '';
        for (const id of LAYOUT_TESTIDS) {
          if ((await page.getByTestId(id).count()) > 0) layout = id.replace('layout-', '');
        }
        const tag = `${vp.width}x${vp.height} ${layout} riders=${ridersOn}`;
        const { panels, riders } = await readPanels(page);
        // The next block's length is whole inside its panel (review v3: 667x375, 568x320).
        const cut = await page.evaluate(() => {
          const len = document.querySelector('[data-testid="next-duration"]');
          const panel = document.querySelector('[data-testid="next-block"]');
          if (!len || !panel) return 0;
          const a = len.getBoundingClientRect();
          const b = panel.getBoundingClientRect();
          return Math.max(b.left - a.left, a.right - b.right, b.top - a.top, a.bottom - b.bottom);
        });
        if (cut > 2) problems.push(`${tag}: next-duration ${Math.round(cut)} px out of its panel`);
        for (let i = 0; i < panels.length; i += 1) {
          const a = panels[i]!;
          if (a.x < -1 || a.y < -1 || a.x + a.w > vp.width + 1 || a.y + a.h > vp.height + 1) {
            problems.push(
              `${tag}: ${a.g} outside the screen ${Math.round(a.x)},${Math.round(a.y)} ${Math.round(a.w)}x${Math.round(a.h)}`,
            );
          }
          for (let j = i + 1; j < panels.length; j += 1) {
            const b = panels[j]!;
            const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
            const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
            if (ox > 1 && oy > 1)
              problems.push(
                `${tag}: ${a.g} overlaps ${b.g} (${Math.round(a.y)}+${Math.round(a.h)} vs ${Math.round(b.y)}+${Math.round(b.h)})`,
              );
          }
        }
        if (ridersOn && layout !== 'focus' && layout !== '') {
          const names = riders.map((r) => r.name);
          if (names.join() !== 'Mirek,Ania,Bartek') problems.push(`${tag}: riders ${names.join()}`);
          for (const r of riders) {
            if (!r.ftp) problems.push(`${tag}: ${r.name} has no watts`);
            if (!r.ok) problems.push(`${tag}: ${r.name} clipped`);
          }
        }
        await page.keyboard.press('KeyH');
      }
    }
  }
  expect(problems).toEqual([]);
});
