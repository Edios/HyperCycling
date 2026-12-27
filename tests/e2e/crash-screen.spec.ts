import { expect, test } from './fixtures';
import { rideKeysReady } from './ride-keys';

test('a screen whose code does not load shows a friendly page; Refresh brings it back', async ({
  page,
}) => {
  await page.goto('./#/dev');
  await expect(page.getByTestId('dev-link-cue')).toBeVisible();
  await page.route(/CueStudio.*\.js/, (route) => route.abort());
  await page.getByTestId('dev-link-cue').click();
  const crash = page.getByTestId('crash-screen');
  await expect(crash.getByRole('heading', { name: 'Something went wrong' })).toBeVisible();
  await expect(page.getByText(/Unexpected Application Error|Hey developer/)).toHaveCount(0);

  await page.unroute(/CueStudio.*\.js/);
  await crash.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByTestId('cue-studio')).toBeVisible();
});

test('a crash in the middle of a ride keeps the ride: refresh, Resume, same block', async ({
  page,
}) => {
  await page.goto('./?dev#/dev');
  const row = page.getByTestId('workout-row').filter({ hasText: 'Demo mix' });
  await row.getByRole('button', { name: 'Ride', exact: true }).click();
  const training = page.getByTestId('training-screen');
  await rideKeysReady(page);
  await page.keyboard.press('Space');
  await expect(training).toHaveAttribute('data-status', 'running', { timeout: 15_000 });
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('block-counter')).toContainText('block 2 of');

  // The ride screen formats its clock with padStart on every change: make that throw.
  await page.evaluate(() => {
    String.prototype.padStart = () => {
      throw new Error('broken on purpose');
    };
  });
  const crash = page.getByTestId('crash-screen');
  await expect(crash).toContainText('Your ride is paused and saved');
  await crash.getByRole('button', { name: 'Refresh and resume the ride' }).click();

  const prompt = page.getByTestId('resume-prompt');
  await expect(prompt).toBeVisible();
  await expect(page.getByTestId('resume-progress')).toContainText('Block 2 of');
  await prompt.getByRole('button', { name: 'Resume' }).click();
  await expect(training).toHaveAttribute('data-status', 'paused');
  await expect(page.getByTestId('block-counter')).toContainText('block 2 of');

  await page.keyboard.press('Escape');
  await page.getByRole('dialog').getByRole('button', { name: 'End and see summary' }).click();
  // The skipped two-minute warm-up is not in the time ridden.
  await expect(page.getByTestId('summary-ridden')).toHaveText(/^0:\d\d$/);
});
