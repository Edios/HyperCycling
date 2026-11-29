import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

// Redesign R11, the paths after a ride (prototype v3 "Ścieżki"): "Done" goes back to the tab the
// ride came from, "Ride again" goes straight into the countdown, Escape in a ride pauses (never
// quits) and on the summary is "Done", the pause offers "End and see summary" (saved as ended
// early) or "Leave without saving" (back to the tab), and a link to a workout only opens it.

const training = (page: Page) => page.getByTestId('training-screen');

/** Space until the countdown runs (the first key press can land before the screen listens). */
async function startCountdown(page: Page): Promise<void> {
  await expect(async () => {
    await page.keyboard.press('Space');
    await expect(training(page)).toHaveAttribute('data-status', 'countdown', { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
}

/**
 * Setup → Start → countdown → running. With the World background the countdown is jumped over
 * (`fastForward`) instead of replayed (`runFor`): `runFor` renders every World frame of those
 * 3.2 s under the fake clock, which took ~26 s and used up the test's whole time.
 */
async function rideFromSetup(page: Page, { world = false } = {}): Promise<void> {
  await expect(page.getByTestId('setup-screen')).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(training(page)).toHaveAttribute('data-status', 'idle');
  await startCountdown(page);
  await expect(training(page)).toHaveAttribute('data-background', world ? 'hyperride' : 'basic');
  if (world) await page.clock.fastForward(3200);
  else await page.clock.runFor(3200);
  await expect(training(page)).toHaveAttribute('data-status', 'running');
}

/** Escape pauses into the exit question; the ride is never left by the key alone. */
async function escapeToPause(page: Page) {
  await page.keyboard.press('Escape');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('End workout?');
  await expect(training(page)).toBeVisible();
  return dialog;
}

test('from Freestyle: Done returns to Freestyle with "done today"; Ride again counts down at once; Escape on the summary is Done', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.clock.install();
  await page.goto('./#/freestyle?w=demo-mixed');
  const preview = page.getByTestId('workout-preview');
  await expect(preview.getByRole('heading', { name: 'Demo mix' })).toBeVisible();
  await preview.getByTestId('workout-ride').click();
  await rideFromSetup(page);
  await page.clock.fastForward(3_600_000);
  await expect(page.getByTestId('summary-screen')).toBeVisible();
  await expect(page.getByTestId('summary-status')).toHaveText('Completed');

  // Ride again: the same workout and settings, straight into the countdown.
  await page.getByRole('button', { name: 'Ride again' }).click();
  await page.clock.runFor(100); // the start is deferred a tick
  await expect(training(page)).toHaveAttribute('data-status', 'countdown');
  await page.clock.runFor(3200);
  await expect(training(page)).toHaveAttribute('data-status', 'running');
  await page.clock.fastForward(3_600_000);
  await expect(page.getByTestId('summary-screen')).toBeVisible();

  // Escape on the summary is Done: back to Freestyle, where the workout shows "done today".
  await expect(page.getByRole('button', { name: 'Done · back to Freestyle' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/#\/freestyle(\?w=demo-mixed)?$/);
  await page.goto('./#/freestyle?w=demo-mixed');
  await expect(preview.getByTestId('done-today')).toBeVisible();
  expect(errors).toEqual([]);
});

test('from Plan: Escape pauses; "End and see summary" saves it as ended early; Done returns to Plan', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.clock.install();
  await seedSettings(page, info, 'build-form');
  await expect(page.getByTestId('next-session')).toBeVisible();
  await page.getByRole('button', { name: 'Ride', exact: true }).click();
  await rideFromSetup(page);
  await page.clock.runFor(20_000);

  const dialog = await escapeToPause(page);
  await expect(training(page)).toHaveAttribute('data-status', 'paused');
  await dialog.getByRole('button', { name: 'End and see summary' }).click();
  await expect(page.getByTestId('summary-screen')).toBeVisible();
  await expect(page.getByTestId('summary-status')).toHaveText('Ended early');
  // Too short to count toward the plan, so the shared plan progress stays as it was.
  await expect(page.getByTestId('count-short')).toBeVisible();
  await page.getByRole('button', { name: 'Done · back to Plan' }).click();
  await expect(page).toHaveURL(/#\/plan$/);
  expect(errors).toEqual([]);
});

test('from Experience: Escape pauses, "Leave without saving" returns to Experience with no summary', async ({
  page,
}) => {
  // The World background renders on the CPU in CI; under parallel workers this ride alone can take
  // ~25 s, so it gets the same headroom as the other World specs.
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.clock.install();
  // A link to a scenario only opens it: nothing starts.
  await page.goto('./#/experiences?e=neon-grid-45');
  const selected = page.getByTestId('experience-selected');
  await expect(selected).toHaveAttribute('data-experience', 'neon-grid-45');
  await expect(training(page)).toHaveCount(0);
  await selected.getByTestId('experience-start').click();
  await expect(page.getByTestId('setup-experience')).toHaveText('Experience');
  await page.getByRole('switch', { name: 'Music in this ride' }).setChecked(false);
  await rideFromSetup(page, { world: true });
  await page.clock.fastForward(5000); // World frames are not replayed

  const dialog = await escapeToPause(page);
  // Escape inside the question resumes; the ride goes on.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(training(page)).toHaveAttribute('data-status', 'running');

  const again = await escapeToPause(page);
  await again.getByRole('button', { name: 'Leave without saving' }).click();
  await expect(page).toHaveURL(/#\/experiences(\?e=neon-grid-45)?$/);
  await expect(page.getByTestId('summary-screen')).toHaveCount(0);
  await expect(training(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a link to a workout opens its preview on its tab and never starts a ride', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#/freestyle?w=demo-mixed');
  const sheet = page.getByTestId('preview-sheet');
  await expect(sheet.getByRole('heading', { name: 'Demo mix' })).toBeVisible();
  await expect(page.getByTestId('setup-screen')).toHaveCount(0);
  await expect(training(page)).toHaveCount(0);
});
