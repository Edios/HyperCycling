import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';
import { startFromSetup } from './start-from-setup';

test('a ride opens from the history and is deleted only after the confirmation', async ({
  page,
}, info) => {
  // The worker's database may hold a ride of an earlier spec.
  if (info.project.name.startsWith('local')) {
    const logs = (await (await page.request.get('/api/session-logs')).json()) as { id: string }[];
    for (const { id } of logs)
      expect((await page.request.delete(`/api/session-logs/${id}`)).ok()).toBe(true);
  }
  await page.clock.install();
  await seedSettings(page, info, null);
  await page.goto('./#/setup/demo-mixed');
  await startFromSetup(page);
  const training = page.getByTestId('training-screen');
  await page.keyboard.press('Space');
  await expect(training).toHaveAttribute('data-status', 'countdown');
  await page.clock.runFor(3200);
  await expect(training).toHaveAttribute('data-status', 'running');
  // Jumped over, not replayed: the ride opens in the World, and every frame of it would be drawn.
  await page.clock.fastForward(60_000);
  await page.clock.runFor(5000);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').getByRole('button', { name: 'End and see summary' }).click();
  await expect(page.getByTestId('summary-screen')).toBeVisible();
  const felt = page.getByTestId('summary-felt');
  await felt.getByRole('button', { name: 'Hard' }).click();
  await expect(felt).toContainText('saved');

  await page.goto('./#/profile');
  const history = page.getByTestId('profile-history');
  const rows = history.getByRole('listitem');
  // The profile reads the rides once, and the summary may still have been saving this one.
  await expect(async () => {
    try {
      await expect(rows).toHaveCount(1, { timeout: 2000 });
    } catch (err) {
      await page.reload(); // only after a wait, so it does not cut the saving short
      throw err;
    }
  }).toPass({ timeout: 15_000 });
  await rows.getByRole('button').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('ride-details')).toContainText('Ended early');
  await expect(dialog.getByTestId('ride-details')).toContainText('How hard it feltHard');

  await dialog.getByRole('button', { name: 'Delete ride' }).click();
  await dialog.getByRole('button', { name: 'Keep the ride' }).click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(rows).toHaveCount(1);

  await rows.getByRole('button').click();
  await dialog.getByRole('button', { name: 'Delete ride' }).click();
  await expect(dialog).toContainText('This cannot be undone.');
  await dialog.getByRole('button', { name: 'Delete ride' }).click();
  await expect(history).toContainText('Ride deleted.');
  await expect(rows).toHaveCount(0);

  await page.reload();
  await expect(history).toContainText('No rides yet');
});
