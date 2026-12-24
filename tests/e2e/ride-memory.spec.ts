import { expect, test } from './fixtures';

// The second ride opens with the first one's choices. Start opens the ride screen on its own Start
// button, which is not pressed, so no sound is ever played.

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'pages', 'pages build only: needs its own storage');
});

test('the second ride has the same choices', async ({ page }) => {
  await page.goto('./#/setup/demo-mixed');
  const coach = page.getByRole('switch', { name: 'On-screen cues' });
  await expect(coach).toBeChecked();
  await coach.click();
  await page.getByRole('button', { name: 'World', exact: true }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page).toHaveURL(/#\/train/);

  await page.goto('./#/setup/demo-mixed');
  await page.reload();
  await expect(page.getByRole('switch', { name: 'On-screen cues' })).not.toBeChecked();
  await expect(
    page.getByRole('button', { name: 'World', exact: true, pressed: true }),
  ).toBeVisible();
});
