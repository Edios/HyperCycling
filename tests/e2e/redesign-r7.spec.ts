import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

// Redesign R7: the v3 look of Freestyle, Music and Editor. One spec per restyled tab.

test('freestyle (v3): rows with an effort ring and a profile strip; preview card on PC, sheet on a phone', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  // A rider whose bike is known: Ride has nothing to ask.
  await seedSettings(page, info, null);
  await page.goto('./#/freestyle');
  await expect(page.getByRole('heading', { level: 1, name: 'Workouts' })).toBeVisible();
  const row = page.getByTestId('workout-card').first();
  await expect(row).toBeVisible();
  await expect(row.getByTestId('effort-ring')).toBeVisible();
  await expect(row.getByTestId('workout-strip')).toBeVisible();
  await expect(row).toContainText(/\d+ min$/);
  // PC: the preview is a card on the right, beside the list.
  const pane = page.getByTestId('preview-pane');
  await expect(pane.getByTestId('workout-preview')).toBeVisible();
  const paneBox = (await pane.boundingBox())!;
  const rowBox = (await row.boundingBox())!;
  expect(paneBox.x).toBeGreaterThan(rowBox.x + rowBox.width - 1);
  await page.getByRole('button', { name: 'HIIT', exact: true }).click();
  await expect(page.getByRole('button', { name: 'HIIT', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Phone: no pane; a tap opens the preview in a bottom sheet, and Ride rides.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('preview-pane')).toHaveCount(0);
  await page.getByTestId('workout-card').first().click();
  const sheet = page.getByTestId('preview-sheet');
  await expect(sheet).toBeVisible();
  await expect(page.getByTestId('workout-card').first().getByTestId('workout-strip')).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
  await sheet.getByTestId('workout-ride').click();
  await expect(page.getByTestId('training-screen')).toBeVisible();
  expect(errors).toEqual([]);
});

test('music (v3): search mock-up marked "Coming later", my music by link, taste chips, Settings link', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  // The mock-up never calls YouTube or Spotify.
  const outside: string[] = [];
  page.on('request', (r) => {
    if (/youtube|spotify|googleapis/.test(r.url())) outside.push(r.url());
  });
  await page.goto('./#/music');
  await expect(page.getByTestId('music-page')).toBeVisible();
  const mock = page.getByTestId('music-search-mock');
  await expect(mock.getByTestId('music-future')).toHaveText(/coming later/i);
  await expect(mock.getByRole('button', { name: /Add$/ }).first()).toBeDisabled();

  await page.getByTestId('music-add-toggle').click();
  await page.getByTestId('soundtrack-own-link').fill('https://youtu.be/e2eSong0001');
  await page.getByTestId('soundtrack-own-title').fill('E2E Song');
  await page.getByTestId('soundtrack-own-bpm').fill('126');
  await page.getByTestId('soundtrack-own-add').click();
  const song = page.getByTestId('music-own-song');
  await expect(song).toContainText('E2E Song');
  await expect(song).toContainText('126 BPM');

  const rock = page.getByTestId('music-taste-rock');
  const before = await rock.getAttribute('aria-pressed');
  await rock.click();
  await expect(rock).not.toHaveAttribute('aria-pressed', before ?? '');

  await page.getByTestId('music-sources-link').click();
  await expect(page).toHaveURL(/#\/settings\?section=music/);
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test('editor (v3): the restyled palette still adds a block, on PC and on a phone', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./#/editor/new');
  await expect(page.getByTestId('editor-screen')).toBeVisible();
  const total = page.getByTestId('editor-total');
  const before = await total.textContent();
  await page.getByTestId('palette-steady').click();
  await expect(total).not.toHaveText(before ?? '');
  await expect(page.getByTestId('inspector')).toBeVisible();

  await page.setViewportSize({ width: 360, height: 740 });
  // On a phone the panel of the new block has the place of the add bar; closing it brings the bar.
  await page.getByTestId('close-panel').click();
  for (const kind of ['palette-steady', 'palette-interval', 'palette-ramp', 'open-recipes']) {
    const tile = page.getByTestId(kind);
    await expect(tile).toBeVisible();
    const fits = await tile.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
    expect(fits, kind).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('workout sheet on a phone: "Class card" and "Match music" are stacked and equally wide', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, info, null);
  await page.goto('./#/freestyle');
  await page.getByTestId('workout-card').filter({ hasText: 'Class: Endurance 45' }).click();
  const sheet = page.getByTestId('preview-sheet');
  await expect(sheet).toContainText('45 min');
  // The sheet slides in: two boxes measured while it still moves do not belong together.
  await sheet.evaluate((el) =>
    Promise.all(el.getAnimations().map((a) => a.finished.catch(() => undefined))),
  );
  const card = (await sheet.getByTestId('open-class-card').boundingBox())!;
  const music = (await sheet.getByTestId('workout-match-music').boundingBox())!;
  expect(music.y).toBeGreaterThanOrEqual(card.y + card.height);
  expect(Math.round(music.x)).toBe(Math.round(card.x));
  expect(Math.round(music.width)).toBe(Math.round(card.width));
  expect(card.width).toBeGreaterThan(300);
  if (process.env.SHEET_SHOT) await page.screenshot({ path: process.env.SHEET_SHOT });
});
