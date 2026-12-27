import { expect, test } from './fixtures';

// Looks at the World as it is drawn.
test.use({ smallWorld: false });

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
  // software GL in CI draws a few frames a second: the meter needs a few pulses
  test.setTimeout(90_000);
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
    .poll(async () => Number(await hit.getAttribute('data-n')), { timeout: 45_000 })
    .toBeGreaterThanOrEqual(3);
  const max = Number(await hit.getAttribute('data-max-ms'));
  const frame = Number(await hit.getAttribute('data-frame-ms'));
  expect(max).toBeLessThanOrEqual(frame);
  // another song: the click stops, the clock follows the new sheet
  await page.getByTestId('music-clock-song').selectOption('4');
  await expect(page.getByTestId('music-clock-click')).toHaveText('Start the click');
  expect(errors).toEqual([]);
});

test('the /dev previews page is on every build, by address only, and leads to the World preview', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  // no ?dev: this is what the deployed app shows
  await page.goto('./#/dev');
  await expect(page.getByTestId('dev-index')).toBeVisible();
  await expect(page.getByTestId('dev-badge')).toHaveText('DEV');
  // the demo ride list stays a ?dev tool
  await expect(page.getByTestId('workout-row')).toHaveCount(0);
  // the music clock switch is a device flag, nothing else
  await page.getByTestId('dev-music-clock').check();
  expect(await page.evaluate(() => localStorage.getItem('hc.flag.musicClock'))).toBe('1');
  await page.getByTestId('dev-music-clock').uncheck();
  expect(await page.evaluate(() => localStorage.getItem('hc.flag.musicClock'))).toBeNull();
  await page.getByTestId('dev-link-world').click();
  await expect(page.getByTestId('dev-world')).toBeVisible();
  await expect(page.getByTestId('dev-preview-panel')).toBeVisible();
  // picking an Experience goes to the Scenes world with its chapters
  await page.getByTestId('dev-preview-experience').selectOption('neon-grid-45');
  await expect(page).toHaveURL(/exp=neon-grid-45/);
  await expect(page.getByTestId('dev-preview-chapter').locator('option')).toHaveCount(7);
  await page.getByTestId('dev-preview-chapter').selectOption({ index: 3 });
  await expect(page).toHaveURL(/t=\d+/);
  expect(errors).toEqual([]);
});

test('dev World Scene Kit: moments and transitions can be tried, and switched off', async ({
  page,
}) => {
  // software GL is slow while the page draws: the clicks need room
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('./#/dev/world?exp=neon-grid-30&world=scenes');
  const kit = page.getByTestId('dev-scene-kit');
  await expect(kit).toBeVisible();
  await expect(page.getByTestId('dev-kit-toggle')).toBeChecked();
  for (const m of ['ignite', 'lift', 'glow', 'calm'])
    await page.getByTestId(`dev-try-${m}`).click();
  for (const k of ['portal', 'break', 'dark']) await page.getByTestId(`dev-try-${k}`).click();
  await expect(page).toHaveURL(/t=\d+/);
  await page.getByTestId('dev-camera').selectOption('sway');
  await expect(page).toHaveURL(/cam=sway/);
  await page.getByTestId('dev-kit-toggle').uncheck();
  await expect(page).toHaveURL(/kit=0/);
  // the /dev page switches the ride flag for this device only
  await page.goto('./#/dev');
  await page.getByTestId('dev-scene-kit-flag').check();
  expect(await page.evaluate(() => localStorage.getItem('hc.flag.sceneKit'))).toBe('1');
  await page.getByTestId('dev-scene-kit-flag').uncheck();
  expect(await page.evaluate(() => localStorage.getItem('hc.flag.sceneKit'))).toBeNull();
  expect(errors).toEqual([]);
});

test('dev World living road: its layers and a part switch from the panel and the address', async ({
  page,
}) => {
  // software GL is slow while the page draws: the clicks need room
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('./#/dev/world?exp=neon-grid-30&world=scenes');
  await expect(page.getByTestId('dev-living-road')).toBeVisible();
  await expect(page.getByTestId('dev-road-toggle')).toBeChecked();
  await page.getByTestId('dev-road-bars').uncheck();
  await expect(page).toHaveURL(/rb=0/);
  await page.getByTestId('dev-road-variant').selectOption('aurora');
  await expect(page).toHaveURL(/rv=aurora/);
  await page.getByTestId('dev-road-part').selectOption('drop');
  await expect(page).toHaveURL(/part=drop/);
  await page.getByTestId('dev-fx-bloom').uncheck();
  await expect(page).toHaveURL(/fb=0/);
  await page.getByTestId('dev-fx-rays').uncheck();
  await expect(page).toHaveURL(/fr=0/);
  await page.getByTestId('dev-road-toggle').uncheck();
  await expect(page).toHaveURL(/road=0/);
  await expect(page.getByTestId('dev-road-width')).toHaveCount(0);
  expect(errors).toEqual([]);
});
