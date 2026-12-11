import { expect, test } from './fixtures';

test('Cue Studio: edit a sheet, see the checks live, add a moment, start a new sheet', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  // the tool works without the YouTube player (times are then typed, not tapped)
  await page.route(/youtube(-nocookie)?\.com/, (route) => route.abort());
  // reachable from the /dev previews page on every build
  await page.goto('./#/dev');
  await page.getByTestId('dev-link-cue').click();
  await expect(page.getByTestId('cue-studio')).toBeVisible();

  // Pjanoo's sheet passes cue:check as it is
  await page.getByTestId('cue-song').selectOption({ label: 'Eric Prydz – Pjanoo (sheet)' });
  await expect(page.getByTestId('cue-checks-ok')).toBeVisible();
  const json = page.getByTestId('cue-json');
  await expect(json).toHaveValue(/"title": "Pjanoo"/);

  // a wrong tempo is caught at once
  await page.getByTestId('cue-bpm').fill('131');
  await expect(page.getByTestId('cue-checks')).toContainText('tempo 131 but the hints say 126');
  await page.getByTestId('cue-bpm').fill('125.99');
  await expect(page.getByTestId('cue-checks-ok')).toBeVisible();

  // a moment on the beat makes it a schema 2 sheet
  await page.getByTestId('cue-add-moment').click();
  await expect(page.getByTestId('cue-moments').locator('li')).toHaveCount(1);
  await expect(json).toHaveValue(/"schemaVersion": 2/);
  await expect(json).toHaveValue(/"events": \[/);

  // a song without a sheet starts a new one from its uploads
  const newOption = page
    .getByTestId('cue-song')
    .locator('option', { hasText: '(new sheet)' })
    .first();
  await page.getByTestId('cue-song').selectOption({ label: (await newOption.textContent()) ?? '' });
  await expect(json).toHaveValue(/"method": "tap"/);
  await expect(page.getByTestId('cue-recording').locator('option')).not.toHaveCount(0);
  expect(errors).toEqual([]);
});
