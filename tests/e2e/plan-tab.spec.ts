import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

// Thursday 26 November 2026, evening: the default two-ride week rides Monday and Thursday.
const THURSDAY = new Date(2026, 10, 26, 18, 0);

test.beforeEach(async ({ page }) => {
  // Only the date is fixed; timers keep running so the app behaves normally.
  await page.clock.setFixedTime(THURSDAY);
});

test('Plan tab: week calendar with day states, details and the week progress', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  // The plan is started now, on Thursday (no stored progress): Monday's ride was before it.
  await seedSettings(page, info, 'build-form');

  const cal = page.getByRole('group', { name: 'This week' });
  await expect(cal.getByRole('button')).toHaveCount(7);
  await expect(page.getByTestId('plan-day-0')).toHaveAttribute('data-state', 'rest');
  await expect(page.getByTestId('plan-day-3')).toHaveAttribute('data-state', 'today');
  await expect(page.getByTestId('plan-day-3')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('plan-day-6')).toHaveAttribute('data-state', 'rest');

  // The "last ride" line is gone.
  await expect(page.getByText(/^Last:/)).toHaveCount(0);

  const progress = page.getByTestId('week-progress');
  await expect(progress.getByTestId('week-rides')).toHaveText('0 of 2 rides');
  await expect(progress.getByTestId('week-missed')).toHaveCount(0);

  // A rest day: no ride offered.
  await page.getByTestId('plan-day-6').click();
  const detail = page.getByTestId('plan-day-detail');
  await expect(detail).toContainText('Recovery is training too');
  await expect(detail.getByRole('button')).toHaveCount(0);

  // A ride day before the plan started: not missed; View still opens the setup for that slot.
  await page.getByTestId('plan-day-0').click();
  await expect(detail).toContainText('before the plan started');
  await expect(detail).not.toContainText('missed');
  await detail.getByTestId('plan-day-open').click();
  await expect(page.getByTestId('setup-screen')).toBeVisible();
  await expect(page).toHaveURL(/slot=progres/);
  await page.goBack();

  // Today: Ride settings opens the setup for today's slot, Ride rides it.
  await expect(page.getByTestId('plan-day-detail')).toBeVisible();
  const ride = page.getByTestId('plan-day-detail').getByTestId('plan-day-open');
  await expect(ride).toHaveText('Ride');
  await page.getByTestId('plan-day-settings').click();
  await expect(page.getByTestId('setup-screen')).toBeVisible();
  await expect(page).toHaveURL(/week=1&slot=freestyle/);
  await expect(page.getByTestId('nav-plan')).toHaveAttribute('aria-current', 'page');
  await page.goBack();
  await ride.click();
  await expect(page.getByTestId('training-screen')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Plan tab on a phone: compact calendar with the progress below it', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, info, 'build-form');
  const cal = page.getByRole('group', { name: 'This week' });
  await expect(cal).toBeVisible();
  const calBox = await cal.boundingBox();
  const progressBox = await page.getByTestId('week-progress').boundingBox();
  expect(calBox && progressBox).toBeTruthy();
  // All seven days fit the width, and the progress card sits below the calendar.
  expect(calBox!.width).toBeLessThanOrEqual(390);
  expect(progressBox!.y).toBeGreaterThan(calBox!.y + calBox!.height);
  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(pageWidth).toBeLessThanOrEqual(390);
});

test('Plan tab on a PC: the week progress sits in the right column', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSettings(page, info, 'build-form');
  const calBox = await page.getByRole('group', { name: 'This week' }).boundingBox();
  const progressBox = await page.getByTestId('week-progress').boundingBox();
  expect(calBox && progressBox).toBeTruthy();
  expect(progressBox!.x).toBeGreaterThan(calBox!.x + calBox!.width);
});
