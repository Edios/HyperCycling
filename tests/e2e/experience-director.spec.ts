import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';
import { closeSheet, openPart } from './setup-parts';

// Looks at the World as it is drawn.
test.use({ smallWorld: false });

test('Desert 30: the directed ride draws and the coach says its short text', async ({
  page,
}, info) => {
  // software GL draws a few frames a second
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /World|director/i.test(msg.text())) errors.push(msg.text());
  });
  await seedSettings(page, info, null);
  await page.goto('./#/setup/class-pustynia-30?exp=pustynia-30');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Desert 30');
  await openPart(page, 'music');
  await page.getByRole('switch', { name: 'Music in this ride' }).setChecked(false);
  await closeSheet(page);
  await page.getByTestId('start').click();
  const screen = page.getByTestId('training-screen');
  await expect(screen).toBeVisible();
  await expect(page.getByTestId('world-canvas')).toBeVisible();
  await expect(async () => {
    await page.keyboard.press('Space');
    await expect(screen).toHaveAttribute('data-status', 'countdown', { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  // bar 3 of the first song, about 5 s into the ride
  await expect(page.getByTestId('coach-live')).toHaveText('Easy now, find the rhythm', {
    timeout: 45_000,
  });
  expect(errors).toEqual([]);
});

test('dev World plays every scene of the script, and the ride without it', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  // dunes with marks ahead, a canyon gate, the night; then the canyon as every rider sees it, and
  // the storm at its worst (only the longer ride has it); last, the marks and the gate in the
  // Scenes world, which follows a script too
  for (const q of [
    'exp=pustynia-30&t=530',
    'exp=pustynia-30&t=1025',
    'exp=pustynia-30&t=1800',
    'exp=pustynia-30&t=1025&director=0',
    'exp=pustynia-52&t=2420',
    'exp=pustynia-30&t=530&world=scenes',
    'exp=pustynia-30&t=1025&world=scenes',
    'exp=neon-grid-30&t=800',
    // the long rides: a dune crest, the summit gate, a standing hill under the arches
    'exp=pustynia-52&t=1020',
    'exp=neon-grid-45&t=2095',
    'exp=neon-grid-45-light&t=1075',
  ]) {
    await page.goto(`./#/dev/world?quality=low&${q}`);
    const canvas = page.getByTestId('world-canvas');
    await expect
      .poll(() => canvas.evaluate((c: HTMLCanvasElement) => c.width), { timeout: 20_000 })
      .toBeGreaterThan(300);
    await page.waitForTimeout(1000);
  }
  expect(errors).toEqual([]);
});

test('dev World draws the Cinematic picture, alone and beside the Light one', async ({ page }) => {
  test.setTimeout(240_000);
  // Software GL pays for every pixel: two worlds at 1280x720 keep the page busy for seconds per
  // frame, and on a CI runner it could not even answer within 20 s. A small window draws the same
  // picture through the same passes.
  await page.setViewportSize({ width: 480, height: 270 });
  const slow = { timeout: 30_000 };
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto('./#/dev');
  await expect(page.getByTestId('dev-link-compare=1')).toBeVisible();
  // dunes, canyon, night: each look brings its own light
  for (const [q, qualities] of [
    ['t=530&quality=cinema', ['cinema']],
    ['t=1800&quality=cinema', ['cinema']],
    ['t=1025&compare=1', ['high', 'cinema']],
    // Neon Grid: a wave of the city, the summit under the moon
    ['exp=neon-grid-30&t=335&quality=cinema', ['cinema']],
    ['exp=neon-grid-30&t=940&quality=cinema', ['cinema']],
  ] as const) {
    await page.goto(`./#/dev/world?${q.startsWith('exp=') ? '' : 'exp=pustynia-30&'}${q}`);
    const canvas = page.getByTestId('world-canvas');
    await expect(canvas).toHaveCount(qualities.length, slow);
    for (const [i, quality] of qualities.entries()) {
      // drawn at the size of the picture: the world started on this canvas
      await expect(canvas.nth(i)).toHaveJSProperty('width', 480, slow);
      await expect(canvas.nth(i)).toHaveAttribute('data-quality', quality, slow);
    }
    await page.waitForTimeout(3000);
    // still Cinematic after some frames: nothing fell back to Light
    await expect(canvas.last()).toHaveAttribute('data-quality', 'cinema', slow);
  }
  expect(errors).toEqual([]);
});

test('Desert 30: the Quality switch is remembered, and the ride starts with Cinematic', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  await seedSettings(page, info, null);
  const setup = './#/setup/class-pustynia-30?exp=pustynia-30';
  await page.goto(setup);
  await openPart(page, 'screen');
  const quality = page.getByRole('radiogroup', { name: 'Quality' });
  await expect(quality.getByRole('radio', { name: 'Auto' })).toBeChecked();
  // the test browser draws in software: Auto settles on Light by itself
  await expect(page.getByTestId('setup-experience-quality')).toContainText('Light on this device', {
    timeout: 20_000,
  });
  await quality.getByText('Cinematic').click();
  await expect(quality.getByRole('radio', { name: 'Cinematic' })).toBeChecked();
  await page.reload();
  await openPart(page, 'screen');
  await expect(quality.getByRole('radio', { name: 'Cinematic' })).toBeChecked();
  await openPart(page, 'music');
  await page.getByRole('switch', { name: 'Music in this ride' }).setChecked(false);
  await closeSheet(page);
  await page.getByTestId('start').click();
  await expect(page.getByTestId('training-screen')).toBeVisible();
  await expect(page.getByTestId('world-canvas')).toBeVisible();
});
