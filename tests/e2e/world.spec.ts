import { expect, test } from './fixtures';

test('dev World renders the Neon Tunnel without console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('about:blank');
  const webgl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  });
  test.skip(!webgl, 'WebGL is not available in this headless browser');

  await page.goto('./#/dev/world?t=150');
  const canvas = page.getByTestId('world-canvas');
  await expect(canvas).toBeVisible();
  // the world draws into the canvas: wait until it has a backing buffer of the page size
  await expect
    .poll(() => canvas.evaluate((c: HTMLCanvasElement) => c.width), { timeout: 15_000 })
    .toBeGreaterThan(300);
  await page.waitForTimeout(1000);
  expect(errors).toEqual([]);
});

test('dev World music clock: the Scenes pulse runs on a cue sheet, the click starts it on the audio clock', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('about:blank');
  const webgl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  });
  test.skip(!webgl, 'WebGL is not available in this headless browser');
  await page.goto('./#/dev/world?music=pjanoo');
  const panel = page.getByTestId('music-clock-panel');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('music-clock-song')).toHaveValue('1');
  // the demo starts 8 s before the first drop: the part changes from intro to drop on the clock
  const pos = page.getByTestId('music-clock-position');
  await expect(pos).toHaveAttribute('data-section', 'intro');
  await expect(pos).toHaveAttribute('data-section', 'drop', { timeout: 15_000 });
  await page.getByTestId('music-clock-click').click();
  await expect(page.getByTestId('music-clock-click')).toHaveText('Stop the click');
  // every pulse peak is measured against its click; it lands within one frame
  const hit = page.getByTestId('music-clock-hit');
  await expect
    .poll(async () => Number(await hit.getAttribute('data-n')), { timeout: 30_000 })
    .toBeGreaterThanOrEqual(4);
  const max = Number(await hit.getAttribute('data-max-ms'));
  const frame = Number(await hit.getAttribute('data-frame-ms'));
  expect(max).toBeLessThanOrEqual(frame);
  // another song: the click stops, the clock follows the new sheet
  await page.getByTestId('music-clock-song').selectOption('4');
  await expect(page.getByTestId('music-clock-click')).toHaveText('Start the click');
  expect(errors).toEqual([]);
});
