import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { DEFAULT_SETTINGS } from '../../src/domain/settings';
import { seedSettings } from './seed-settings';
import { closeSheet, openPart } from './setup-parts';

// The ride setup: every setting a row with its value, a sheet behind each, and a sticky Start bar.
// Nothing here starts a ride, so no sound is ever played.

// Pages build only (like a11y.spec): the local project shares one database between parallel tests,
// and settings tests there switch the UI language and reset settings while these tests run. Here
// every test has its own storage, so the screen's defaults are what these tests see.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'pages', 'pages build only: needs its own storage');
});

async function toEnd(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
}

async function noHorizontalScroll(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
}

async function seriousViolations(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`);
}

test.describe('phone 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('three buttons with their values; each opens a sheet that fits the phone', async ({
    page,
  }) => {
    await page.goto('./#/setup/demo-mixed');
    const tiles = page.getByTestId('setup-tiles').getByRole('button');
    await expect(tiles).toHaveText([
      /Sound/,
      /Screen.*(Classic|Cockpit|Column|Top bar) · World/,
      /Devices.*Nobody picked/,
    ]);
    // The bike is one line, not a button like these, and nothing here needs scrolling.
    await expect(page.getByTestId('setup-bike')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('start')).toBeInViewport({ ratio: 1 });
    // Nothing else to press beside Start.
    await expect(page.getByTestId('start-bar').getByRole('button')).toHaveCount(1);
    for (const id of ['music', 'who', 'screen'] as const) {
      await openPart(page, id);
      const panel = (await page.getByRole('dialog').boundingBox())!;
      expect(panel.x, id).toBeGreaterThanOrEqual(0);
      expect(panel.x + panel.width, id).toBeLessThanOrEqual(390);
      expect(panel.y, id).toBeGreaterThanOrEqual(0);
      expect(panel.y + panel.height, id).toBeLessThanOrEqual(844);
      expect(await noHorizontalScroll(page), id).toBe(true);
      // Nothing cuts the sheet: its own bottom edge is what a tap there hits. Measured and hit in
      // one step, and again if the sheet was still settling.
      await expect
        .poll(
          () =>
            page.getByRole('dialog').evaluate((el) => {
              const r = el.getBoundingClientRect();
              return el.contains(document.elementFromPoint(r.x + r.width / 2, r.bottom - 4));
            }),
          { message: id },
        )
        .toBe(true);
    }
    // The focus returns to the button.
    await closeSheet(page);
    await expect(page.getByTestId('tile-screen')).toBeFocused();
  });

  test('Coach voice: the same setting here and in Settings', async ({ page }) => {
    await page.goto('./#/setup/demo-mixed');
    const sheet = await openPart(page, 'voice');
    await sheet.getByRole('switch', { name: 'Coach voice' }).check({ force: true });
    await sheet.getByRole('radio', { name: 'Male', exact: true }).check({ force: true });
    await expect(page.getByTestId('tile-sound')).toContainText('coach voice');
    await expect(sheet.getByRole('button', { name: 'Listen' })).toBeVisible();
    await page.goto('./#/settings?section=sound');
    const card = page.getByTestId('coach-voice');
    await expect(card.getByRole('switch', { name: 'Coach voice' })).toBeChecked();
    await expect(card.getByRole('radio', { name: 'Male', exact: true })).toBeChecked();
  });

  test('Start sits in a bar on top of the tab bar, wherever the page is scrolled', async ({
    page,
  }) => {
    await page.goto('./#/setup/demo-mixed');
    const bar = page.getByTestId('start-bar');
    await expect(bar).toBeVisible();
    const bottomOf = async (): Promise<number> => {
      const box = await bar.boundingBox();
      return Math.round((box?.y ?? 0) + (box?.height ?? 0));
    };
    // The bottom tab bar is there as on every other screen (owner, U01), Start right above it, and
    // the top bar has a back arrow.
    const tabs = page.getByTestId('app-tabs');
    await expect(tabs).toBeVisible();
    await expect(tabs.getByRole('link')).toHaveCount(5);
    await expect(page.getByTestId('app-back')).toBeVisible();
    const tabsBox = (await tabs.boundingBox())!;
    expect(Math.round(tabsBox.y + tabsBox.height)).toBe(page.viewportSize()!.height);
    const bottom = Math.round(tabsBox.y);
    expect(Math.abs((await bottomOf()) - bottom)).toBeLessThanOrEqual(1);

    await page.evaluate(() => window.scrollTo(0, 0));
    expect(Math.abs((await bottomOf()) - bottom)).toBeLessThanOrEqual(1);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    expect(Math.abs((await bottomOf()) - bottom)).toBeLessThanOrEqual(1);
    await expect(bar.getByRole('button', { name: 'Ride' })).toBeInViewport();
    expect(await noHorizontalScroll(page)).toBe(true);

    // A tab leaves the setup for its screen.
    await page.getByTestId('nav-plan').click();
    await expect(page).toHaveURL(/#\/plan$/);
  });

  test('the back arrow returns to the list the setup was opened from (audit A9)', async ({
    page,
  }) => {
    await page.goto('./#/freestyle');
    await expect(page.getByTestId('app-tabs')).toBeVisible();
    await page.evaluate(() => {
      location.hash = '#/setup/demo-mixed';
    });
    await expect(page.getByTestId('start-bar')).toBeVisible();
    await expect(page.getByTestId('app-tabs')).toBeVisible();
    await page.getByTestId('app-back').click();
    await expect(page).toHaveURL(/#\/freestyle$/);
    await expect(page.getByTestId('app-back')).toHaveCount(0);

    // Opened straight from a link in a new browser tab: back goes to the ride's own list.
    const fresh = await page.context().newPage();
    await fresh.goto('./#/setup/class-neon-grid-45?exp=neon-grid-45');
    await fresh.getByTestId('app-back').click();
    await expect(fresh).toHaveURL(/#\/experiences$/);
    await fresh.close();
  });

  for (const [name, route] of [
    ['Freestyle', '#/setup/demo-mixed'],
    ['Experience', '#/setup/class-neon-grid-45?exp=neon-grid-45'],
  ] as const) {
    test(`${name} setup, its buttons and its sheets, has no serious or critical axe violations`, async ({
      page,
    }) => {
      test.setTimeout(150_000);
      await page.goto(`./${route}`);
      await expect(page.getByTestId('setup-screen')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      // Axe judges target sizes by what overlaps what. With the page scrolled to the end the sticky
      // bar rests in its own place and covers nothing; higher up it always covers whatever is
      // scrolled beneath it, which depends on the font (CI vs a laptop) and is not a defect.
      await toEnd(page);
      expect(await seriousViolations(page), 'buttons').toEqual([]);
      for (const id of ['music', 'who', 'screen'] as const) {
        await openPart(page, id);
        // Half way through its fade-in the sheet's text is pale: contrast is read once it is open.
        await page.evaluate(() =>
          Promise.all(
            document
              .getAnimations()
              .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
              .map((a) => a.finished.catch(() => undefined)),
          ),
        );
        expect(await seriousViolations(page), id).toEqual([]);
      }
    });
  }
});

test('Experience: music is on by default, said on its button; the check waits in the sheet', async ({
  page,
}) => {
  await page.goto('./#/setup/class-neon-grid-45?exp=neon-grid-45');
  await expect(page.getByTestId('setup-experience')).toBeVisible();
  const row = page.getByTestId('tile-sound');
  await expect(row).toContainText(/YouTube|Spotify|Auto/);
  await expect(page.getByTestId('start')).toBeEnabled();
  await expect(page.getByTestId('exp-check')).toHaveCount(0);
  await openPart(page, 'music');
  await expect(page.getByTestId('exp-check-notrun')).toBeVisible();
  await page.getByRole('switch', { name: 'Music in this ride' }).uncheck({ force: true });
  await expect(row).toContainText('No music');
});

test('a manual-knob bike is never asked for watts when adding a rider', async ({ page }, info) => {
  await seedSettings(page, info, null, {
    equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: false },
    bikeSetupDone: true,
  });
  await page.goto('./#/setup/demo-mixed');
  await openPart(page, 'who');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByLabel('Name')).toBeVisible();
  await expect(page.getByLabel('FTP (W)', { exact: true })).toHaveCount(0);
  await page.getByLabel('Name').fill('Kasia');
  await page.getByRole('button', { name: 'Add rider' }).click();
  const chip = page.getByTestId('part-who').getByRole('button', { name: 'Kasia' });
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(chip).not.toContainText(' W');
  await expect(page.getByTestId('setup-bike')).toContainText('Manual knob');
});

/**
 * Presses Tab through the whole page and returns every focused control that sits under the sticky
 * Start bar (WCAG 2.4.11 Focus Not Obscured).
 */
async function obscuredByBar(page: Page): Promise<string[]> {
  const bad: string[] = [];
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press('Tab');
    const hit = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      const bar = document.querySelector('[data-testid="start-bar"]');
      if (!el || !bar || el === document.body || bar.contains(el)) return null;
      const a = el.getBoundingClientRect();
      const b = bar.getBoundingClientRect();
      // On a wide screen the bar stands in a column, with other controls beside it.
      const overlap =
        a.right <= b.left || a.left >= b.right
          ? 0
          : Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const label =
        el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30) ?? el.tagName;
      return overlap > 1
        ? `${el.tagName} "${label}" under the bar by ${Math.round(overlap)}px`
        : null;
    });
    if (hit) bad.push(hit);
  }
  return bad;
}

for (const vp of [
  { name: 'phone', width: 390, height: 844, mobile: true },
  { name: 'laptop', width: 1280, height: 800, mobile: false },
  { name: 'phone landscape', width: 844, height: 390, mobile: true },
]) {
  test.describe(`focus and the Start bar, ${vp.name}`, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.mobile,
      isMobile: vp.mobile,
    });

    for (const [name, route] of [
      ['Freestyle', '#/setup/demo-mixed'],
      ['Experience', '#/setup/class-neon-grid-45?exp=neon-grid-45'],
    ] as const) {
      test(`${name}: no focused control ends up under the bar`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.goto(`./${route}`);
        await expect(page.getByTestId('setup-tiles')).toBeVisible();
        expect(await obscuredByBar(page)).toEqual([]);
      });
    }
  });
}

test.describe('on-screen keyboard (short viewport)', () => {
  test.use({ viewport: { width: 390, height: 400 }, hasTouch: true, isMobile: true });

  test('the bar steps aside while a name is typed, and comes back', async ({ page }) => {
    await page.goto('./#/setup/demo-mixed');
    const bar = page.getByTestId('start-bar');
    await expect(bar).toBeVisible();
    const who = await openPart(page, 'who');
    await who.getByRole('button', { name: 'Add', exact: true }).click();
    const name = page.getByLabel('Name');
    await expect(name).toBeFocused();
    await expect(bar).toBeHidden();
    await name.fill('Kasia');
    await expect(name).toBeInViewport();
    await closeSheet(page);
    await expect(bar).toBeVisible();
  });
});

test.describe('Polish labels', () => {
  test.use({ locale: 'pl-PL', viewport: { width: 390, height: 844 } });

  test('the button labels are never cut off', async ({ page }) => {
    await page.goto('./#/setup/demo-mixed');
    const rows = page.getByTestId('setup-tiles');
    await expect(rows.getByRole('button')).toHaveText([/Dźwięk/, /Ekran/, /Sprzęt/]);
    for (const width of [390, 360, 320]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await noHorizontalScroll(page), `${width}px`).toBe(true);
      const cut = await rows
        .locator('button > span')
        .evaluateAll((spans) =>
          spans.filter((s) => s.scrollWidth > s.clientWidth + 1).map((s) => s.textContent),
        );
      expect(cut, `${width}px`).toEqual([]);
    }
  });
});

test.describe('"Fix it" leads to the field', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('a missing YouTube link: its sheet opens on the link field', async ({ page }, info) => {
    await seedSettings(page, info, null, {
      lastSession: { background: 'youtube', hud: 'immersive', playerIds: [], music: false },
    });
    await page.goto('./#/setup/demo-mixed');
    const bar = page.getByTestId('start-bar');
    await bar.getByRole('button', { name: 'Fix it' }).click();
    const link = page.getByLabel('YouTube link');
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport();
  });
});
