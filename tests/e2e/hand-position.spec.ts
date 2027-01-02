import { expect, test } from './fixtures';
import { startRide } from './hud-ride';

/** Where the hands go: worked out for every workout, chosen in the editor, shown on the ride. */

test('a bike with a knob shows the hands on the ride', async ({ page }, info) => {
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
  await startRide(page, info, 'knob', 'en');
  const hands = page.getByTestId('hands-now');
  await expect(hands).toHaveCount(1);
  await expect(hands).toHaveAttribute('data-hands', /^[123]$/);
  await expect(hands).toHaveAccessibleName(/^Hands [123]: /);
});

test('no hands on a smart trainer', async ({ page }, info) => {
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
  await startRide(page, info, 'smart', 'en');
  await expect(page.getByTestId('hands-now')).toHaveCount(0);
});

test('a movement brings its hands, and the table changes them', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./#/editor/new');
  await page.getByTestId('open-recipes').click();
  await page.getByTestId('recipe-standingClimb').click();
  await page.getByTestId('recipe-add').click();
  await page.getByText('Table', { exact: true }).click();
  const hands = page.locator('tr[data-selected="true"] [data-col="hands"]');
  await expect(hands).toHaveText('3');
  await hands.click();
  await expect(hands).toHaveText('≈ 3');
  await hands.click();
  await expect(hands).toHaveText('1');
});
