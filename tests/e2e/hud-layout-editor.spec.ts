import type { Locator, Page } from '@playwright/test';
import { HUD_LAYOUT_EDITOR } from '../../src/client/training/hud/editor/flag';
import { expect, test } from './fixtures';
import { packAtMinimum, storeWith } from './hud-fit';
import { startFromSetup } from './start-from-setup';

// About the old ride screen (HUD v3), behind the `tabliczka` switch.
test.use({ oldRideScreen: true });

// R15: the HUD layout editor. Edit a layout (keyboard on a PC, a finger on a phone held
// sideways), save it in a slot, and the ride draws it; with nothing saved the ride is unchanged.
// Pages build only (its own IndexedDB and localStorage per test). Set SHOTS_DIR to save the PR
// screenshots.

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
  // The editor is off for now (review v3); only the "off" check runs then.
  const offCheck = info.title.startsWith('editor off');
  test.skip(HUD_LAYOUT_EDITOR === offCheck, 'the editor flag decides which checks run');
});

const PC = { width: 1280, height: 800 };
const PHONE_LANDSCAPE = { width: 844, height: 390 };

async function shot(page: Page, name: string): Promise<void> {
  const dir = process.env.SHOTS_DIR;
  if (!dir) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${dir}/${name}.png` });
}

async function startRide(page: Page): Promise<void> {
  await page.goto('./#/setup/demo-mixed');
  await startFromSetup(page);
  const screenEl = page.getByTestId('training-screen');
  await expect(screenEl).toBeVisible();
  await expect(async () => {
    if ((await screenEl.getAttribute('data-status')) === 'idle') await page.keyboard.press('Space');
    await expect(screenEl).toHaveAttribute('data-status', 'running', { timeout: 1500 });
  }).toPass({ timeout: 20_000 });
}

async function openQuick(page: Page): Promise<void> {
  await expect(async () => {
    await page.mouse.move(10, 10);
    await page.mouse.move(30, 30, { steps: 2 });
    await page.getByRole('button', { name: 'Screen', exact: true }).click({ timeout: 1500 });
    await expect(page.getByTestId('sheet-screen')).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
}

const hud = (page: Page) => page.locator('[data-hud="v3"]');
const block = (page: Page, id: string) => page.getByTestId(`hud-editor-block-${id}`);

async function placement(tile: Locator) {
  return {
    x: Number(await tile.getAttribute('data-x')),
    y: Number(await tile.getAttribute('data-y')),
    w: Number(await tile.getAttribute('data-w')),
    h: Number(await tile.getAttribute('data-h')),
  };
}

/** A box once the grid's move animation has settled. */
async function settledBox(el: Locator) {
  let last = '';
  let box = await el.boundingBox();
  await expect
    .poll(async () => {
      box = await el.boundingBox();
      const now = JSON.stringify(box);
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
  return box!;
}

/** A finger drag (Chromium touch events), the way a phone moves a block. */
async function touchDrag(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  for (let s = 1; s <= 10; s++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: from.x + (dx * s) / 10, y: from.y + (dy * s) / 10 }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('editor off (review v3): no Settings entry, no route, a saved layout is not drawn', async ({
  page,
}) => {
  await page.setViewportSize(PC);
  await page.goto('./');
  await page.evaluate(
    (s) => localStorage.setItem('hypercycling.hudLayouts', s),
    storeWith('pc', packAtMinimum('pc')),
  );
  await page.goto('./#/settings?section=training');
  await expect(page.getByTestId('settings-training')).toBeVisible();
  await expect(page.getByTestId('settings-hud-own')).toHaveCount(0);
  await expect(page.getByTestId('hud-editor-open')).toHaveCount(0);
  await page.goto('./#/hud-editor');
  await expect(page.getByTestId('hud-editor')).toHaveCount(0);
  await startRide(page);
  await expect(hud(page)).toHaveAttribute('data-layout', 'classic');
  await expect(page.getByTestId('hud-custom-grid')).toHaveCount(0);
  await openQuick(page);
  await expect(page.getByTestId('quick-own-layout')).toHaveCount(0);
});

test('with nothing saved the ride is unchanged and offers no own layout', async ({ page }) => {
  await page.setViewportSize(PC);
  await startRide(page);
  await expect(hud(page)).toHaveAttribute('data-layout', 'classic');
  await expect(page.getByTestId('hud-custom-grid')).toHaveCount(0);
  await openQuick(page);
  await expect(page.getByTestId('quick-own-layout')).toHaveCount(0);
});

test('PC: edit from Settings, save, the ride uses it, the ride menu turns it off', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize(PC);
  await page.goto('./#/settings?section=training');
  await page.getByTestId('hud-editor-open').click();
  const editor = page.getByTestId('hud-editor');
  await expect(editor).toHaveAttribute('data-device', 'pc');

  // Start from Kokpit, then lift the coach and narrow it (arrows move, Shift + arrows resize).
  await editor.getByTestId('hud-editor-base').getByText('Cockpit', { exact: true }).click();
  const coach = block(page, 'coach');
  await expect(coach).toHaveAttribute('data-y', '5');
  await coach.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(() => placement(coach)).toEqual({ x: 7, y: 2, w: 9, h: 2 });
  // A block never moves onto another: the power ring stays where it is.
  const power = block(page, 'power');
  await power.focus();
  await page.keyboard.press('ArrowRight');
  await expect(power).toHaveAttribute('data-x', '0');
  await expect(page.getByTestId('hud-editor-status')).toHaveText('Not saved');
  await shot(page, 'hud-editor-pc');

  await page.getByTestId('hud-editor-save').click();
  await expect(page.getByTestId('hud-editor-status')).toHaveText(/Saved in slot 1/);
  await editor.getByRole('button', { name: 'Close' }).click();
  const own = page.getByTestId('settings-hud-own');
  await expect(own.getByRole('radio', { name: 'Slot 1' })).toBeChecked();
  await expect(own.getByRole('radio', { name: 'Slot 2' })).toBeDisabled();

  await startRide(page);
  await expect(hud(page)).toHaveAttribute('data-layout', 'custom');
  const cell = page.locator('[data-block="coach"]');
  await expect(cell).toHaveAttribute('data-place', '7,2,9,2');
  await expect(cell.getByTestId('coach-slot')).toBeAttached();
  await expect(page.getByTestId('effort-group')).toBeVisible();
  await expect(page.getByTestId('block-timer')).toBeVisible();
  await shot(page, 'hud-ride-custom-pc');

  // The ride menu: Off brings back the layout chosen above, saved on the device.
  await openQuick(page);
  const quickOwn = page.getByTestId('quick-own-layout');
  await expect(quickOwn.getByRole('radio', { name: 'Slot 1' })).toBeChecked();
  await quickOwn.getByText('Off', { exact: true }).click();
  await expect(hud(page)).toHaveAttribute('data-layout', 'classic');
  await quickOwn.getByText('Slot 1', { exact: true }).click();
  await expect(hud(page)).toHaveAttribute('data-layout', 'custom');
});

test.describe('phone held sideways', () => {
  test.use({ viewport: PHONE_LANDSCAPE, hasTouch: true, isMobile: true });

  test('a finger resizes a block, the slot is the phone one, the ride uses it', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.goto('./#/hud-editor');
    const editor = page.getByTestId('hud-editor');
    await expect(editor).toHaveAttribute('data-device', 'phone');
    await editor.getByTestId('hud-editor-slots').getByText('2', { exact: true }).click();

    // Classic fills the grid: narrow the ring, then it can move into the room it left.
    const power = block(page, 'power');
    await expect.poll(() => placement(power)).toEqual({ x: 7, y: 0, w: 10, h: 10 });
    const handle = power.locator('.react-resizable-handle-se');
    const hb = await settledBox(handle);
    const pb = await settledBox(power);
    const col = pb.width / 10;
    await touchDrag(page, { x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 }, -3 * col, 0);
    await expect.poll(() => placement(power)).toEqual({ x: 7, y: 0, w: 7, h: 10 });
    await touchDrag(page, { x: pb.x + pb.width / 4, y: pb.y + pb.height / 2 }, 3 * col, 0);
    await expect.poll(() => placement(power)).toEqual({ x: 10, y: 0, w: 7, h: 10 });
    await shot(page, 'hud-editor-phone');

    // Reset brings the base back; edit again and save.
    await page.getByTestId('hud-editor-reset').click();
    await expect.poll(() => placement(power)).toEqual({ x: 7, y: 0, w: 10, h: 10 });
    const hb2 = await settledBox(handle);
    await touchDrag(page, { x: hb2.x + hb2.width / 2, y: hb2.y + hb2.height / 2 }, -3 * col, 0);
    await expect.poll(() => placement(power)).toEqual({ x: 7, y: 0, w: 7, h: 10 });
    await page.getByTestId('hud-editor-save').click();

    const stored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('hypercycling.hudLayouts') ?? 'null'),
    );
    expect(stored.phone.active).toBe(1);
    expect(stored.pc.active).toBeNull();

    await startRide(page);
    await expect(hud(page)).toHaveAttribute('data-layout', 'custom');
    await expect(page.locator('[data-block="power"]')).toHaveAttribute('data-place', '7,0,7,10');
    await shot(page, 'hud-ride-custom-phone');
  });

  test('portrait keeps its one layout even with an own layout saved', async ({ page }) => {
    await page.goto('./#/hud-editor');
    await page.getByTestId('hud-editor-save').click();
    await page.setViewportSize({ width: 390, height: 844 });
    await startRide(page);
    await expect(hud(page)).toHaveAttribute('data-layout', 'portrait');
    await page.goto('./#/hud-editor');
    await expect(page.getByTestId('hud-editor-portrait')).toBeVisible();
  });
});
