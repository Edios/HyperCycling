import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

const SHOTS = process.env.SHOTS_DIR;

for (const [name, size] of [
  ['desktop', { width: 1280, height: 720 }],
  ['phone', { width: 390, height: 844 }],
] as const) {
  test(`Experience tab (${name}): featured ride, grid with chips, folded scenario, Start`, async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.setViewportSize(size);
    await seedSettings(page, info, null);
    await page.goto('./#/plan');
    const link = page.getByTestId('nav-experience');
    await expect(link).not.toHaveAttribute('aria-current', 'page');
    const box = await link.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(size.width);
    await link.click();
    await expect(page.getByTestId('experience-picker')).toBeVisible();
    await expect(link).toHaveAttribute('aria-current', 'page');

    // The promoted ride on top.
    const featured = page.getByTestId('experience-featured');
    await expect(featured).toContainText('Neon Grid 45');
    await expect(page.getByTestId('experience-featured-facts')).toHaveText(
      'effort up to 9/10 · 11 songs · 45 min',
    );

    // The grid: rides, then the coming-soon ones dimmed.
    const grid = page.getByTestId('experience-grid');
    await expect(grid.getByTestId('experience-card')).toHaveCount(6);
    const soon = grid.locator('[data-soon]');
    await expect(soon).toHaveCount(3);
    expect(Number(await soon.first().evaluate((el) => getComputedStyle(el).opacity))).toBeLessThan(
      1,
    );
    const chips = page.getByRole('group', { name: 'Filter the scenarios' });
    await chips.getByRole('button', { name: 'Up to 30 min' }).click();
    await expect(grid.getByTestId('experience-card')).toHaveCount(2);
    await chips.getByRole('button', { name: 'All' }).click();
    await expect(grid.getByTestId('experience-card')).toHaveCount(6);

    // Pick Neon Grid 30: the details stay folded until opened, the header says what is inside.
    await grid.locator('[data-experience="neon-grid-30"]').click();
    await expect(grid.locator('[data-experience="neon-grid-30"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const details = page.getByTestId('experience-details');
    await expect(details).not.toHaveAttribute('open', '');
    await expect(details.locator('summary')).toContainText('Inside: chapters, songs, effort');
    const scenario = page.getByTestId('experience-scenario');
    await expect(scenario).toBeHidden();
    await details.locator('summary').click();
    await expect(scenario).toBeVisible();
    await expect(scenario.locator('li')).toHaveCount(7);
    await expect(scenario.locator('li').first()).toContainText(/\d+:\d\d/);
    await expect(scenario.locator('li').first()).toContainText(/\d\/10/);
    await expect(scenario.getByTestId('scenario-cue').first()).not.toHaveText(/^@/);
    const sbox = await scenario.boundingBox();
    expect(sbox!.x + sbox!.width).toBeLessThanOrEqual(size.width);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/experience-${name}.png`, fullPage: true });

    // A coming-soon scenario has no Start.
    await grid.locator('[data-experience="storm"]').click();
    await expect(page.getByTestId('experience-soon-note')).toBeVisible();
    await expect(page.getByTestId('experience-start')).toHaveCount(0);

    // Start keeps the existing flow: Setup for the chosen ride.
    await grid.locator('[data-experience="neon-grid-30"]').click();
    await page.getByTestId('experience-start').click();
    await expect(page).toHaveURL(/#\/setup\/class-neon-grid-30\?exp=neon-grid-30/);
    expect(errors).toEqual([]);
  });
}
