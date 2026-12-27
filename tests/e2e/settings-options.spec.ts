import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * Every option of the Settings screen, by group: none may get lost when the screen changes. The
 * names are what a rider reads; `see` is for a row that is text or a test id, not a control.
 */
type Option =
  | { role: 'radio' | 'switch' | 'button' | 'link' | 'slider' | 'textbox'; name: string | RegExp }
  | { see: string }
  | { text: string | RegExp };

const radios = (...names: string[]): Option[] => names.map((name) => ({ role: 'radio', name }));

const OPTIONS: Record<string, Option[]> = {
  profile: [
    { role: 'textbox', name: 'FTP (W)' },
    { role: 'textbox', name: /^Weight \(kg\)/ },
    { role: 'textbox', name: /^Max heart rate/ },
    { role: 'button', name: /FTP test guide/ },
    { role: 'switch', name: 'Show heart-rate zones' },
    ...Array.from({ length: 10 }, (_, i): Option => ({
      role: 'textbox',
      name: `% FTP for level ${i + 1}`,
    })),
    { role: 'button', name: 'Restore defaults' },
  ],
  devices: [
    { see: 'bike-card' },
    { see: 'bike-redo' },
    { see: 'equipment-devices' },
    { see: 'device-hr' },
    { see: 'device-trainer' },
    { see: 'trainer-test-open' },
    { see: 'equipment-diagnostics' },
    { role: 'switch', name: 'Hide the cadence tile' },
  ],
  sound: [
    { role: 'switch', name: 'Sounds' },
    { role: 'switch', name: 'Coach cues' },
    { role: 'switch', name: 'Coach voice' },
    ...radios('Female', 'Male', 'Commands'),
    { see: 'coach-voice' },
    { role: 'slider', name: /volume/i },
    { role: 'button', name: 'Listen' },
    { role: 'switch', name: 'Music on by default' },
    { role: 'switch', name: 'Show the music player' },
    { see: 'song-library' },
    { see: 'spotify-client-id' },
    { see: 'spotify-connect' },
    { text: 'How to set up Spotify' },
    { see: 'getsongbpm-key' },
    { role: 'switch', name: /Deezer/ },
  ],
  screen: [
    ...radios('Classic', 'Cockpit', 'Column', 'Top bar', 'Bottom bar (experimental)'),
    ...radios('Follows the ride', 'Whole ride'),
    ...radios('Basic', 'World', 'YouTube video'),
    ...radios('Neon tunnel', 'Road', 'Scenes'),
    ...radios('High', 'Low', 'Automatic'),
    { role: 'slider', name: 'Effects intensity' },
  ],
  app: [
    ...radios('Polski', 'English'),
    { role: 'link', name: 'Help and guides' },
    { see: 'shortcuts-card' },
    { role: 'button', name: 'Export data' },
    { role: 'button', name: 'Import data' },
    { see: 'data-location' },
    { role: 'button', name: 'Clear recent links' },
    { role: 'button', name: /^Clear all data/ },
    { see: 'about-version' },
    { see: 'about-whats-new' },
    { see: 'about-legal' },
    { role: 'link', name: 'Source code on GitHub' },
    { role: 'link', name: 'Third-party licenses' },
    { role: 'switch', name: 'Diagnostics mode' },
    { see: 'test-mode-enter' },
  ],
};

function locate(group: Locator, option: Option): Locator {
  if ('see' in option) return group.getByTestId(option.see);
  if ('text' in option) return group.getByText(option.text);
  const exact = typeof option.name === 'string';
  return group.getByRole(option.role, { name: option.name, exact });
}

/** Sets me as a rider and a bike with every device, through the app's own screens. */
async function prepare(page: Page): Promise<void> {
  await page.goto('./#/players');
  const form = page.getByTestId('add-player-form');
  const name = `Opt-${Date.now()}`;
  await form.getByLabel('Name').fill(name);
  await form.getByLabel('FTP (W)', { exact: true }).fill('200');
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: `This is me: ${name}` }).click();
  await expect(
    page.getByRole('button', { name: `This is me: ${name}`, pressed: true }),
  ).toBeVisible();
}

for (const vp of [
  { name: 'phone', width: 412, height: 915 },
  { name: 'pc', width: 1366, height: 850 },
]) {
  test(`settings on a ${vp.name}: every option is in its group`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    // Chrome on Linux has no Bluetooth: the app's own fake (FAKE_BLUETOOTH_KEY) stands in.
    await page.addInitScript(() =>
      localStorage.setItem('hypercycling.e2e.fakeBluetooth', JSON.stringify({ hrBpm: 120 })),
    );
    await prepare(page);
    await page.goto('./#/settings');
    for (const [id, options] of Object.entries(OPTIONS)) {
      const head = page.getByTestId(`settings-tab-${id}`);
      if ((await head.getAttribute('aria-expanded')) === 'false') await head.click();
      const group = page.locator(`#settings-group-${id}-body`);
      await expect(group).toBeVisible();
      // Everything folded away is opened first: the options must be there, not at first sight.
      if (id === 'sound') await group.getByRole('switch', { name: 'Coach voice' }).click();
      if (id === 'app') {
        await group.getByRole('button', { name: 'Diagnostics' }).click();
        await group.getByRole('button', { name: 'Test mode' }).click();
      }
      await expect(group.locator('section').first()).toBeVisible();
      await group
        .locator('details')
        .evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)));
      for (const option of options) {
        await expect
          .soft(locate(group, option).first(), `${id}: ${JSON.stringify(option)}`)
          .toBeAttached();
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `${id} fits the width`,
      ).toBeLessThanOrEqual(vp.width);
      // Nothing runs out of the group's own frame either (a table, a long address).
      const cut = await group.evaluate((el) => {
        const right = el.getBoundingClientRect().right;
        return [...el.querySelectorAll<HTMLElement>('*')]
          .filter(
            (x) =>
              x.getBoundingClientRect().right > right + 1 ||
              (x.scrollWidth > x.clientWidth + 1 && x.tagName === 'CODE'),
          )
          .map((x) => `${x.tagName} ${x.textContent?.slice(0, 40)}`);
      });
      expect(cut, `${id} stays in its frame`).toEqual([]);
      const dir = process.env.SHOTS_DIR;
      if (dir) {
        await head.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${dir}/${vp.name}-${id}.png` });
        await page.screenshot({ path: `${dir}/all-${vp.name}-${id}.png`, fullPage: true });
      }
      if (vp.name === 'phone') await head.click(); // closed again: one group at a time in the picture
    }
  });
}

test('settings: old ?section= links open the group that holds the setting', async ({ page }) => {
  for (const [section, tab, block] of [
    ['equipment', 'devices', 'settings-equipment'],
    ['devices', 'devices', 'settings-equipment'],
    ['sound', 'sound', 'settings-sound'],
    ['music', 'sound', 'settings-music'],
    ['training', 'screen', 'settings-training'],
    ['screen', 'screen', 'settings-training'],
    ['zones', 'profile', 'zones-table'],
    ['general', 'app', 'settings-general'],
    ['data', 'app', 'settings-data'],
    ['about', 'app', 'settings-about'],
    ['diagnostics', 'app', 'settings-diagnostics'],
    ['testMode', 'app', 'test-mode-section'],
  ] as const) {
    await page.goto(`./#/settings?section=${section}`);
    await expect(page.getByTestId(`settings-tab-${tab}`)).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId(block)).toBeInViewport();
  }
});

test('settings: groups open in place on a phone and beside the list on a PC', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto('./#/settings');
  const heads = page.getByTestId(/^settings-tab-/);
  await expect(heads).toHaveCount(5);
  await expect(page.locator('[data-testid^="settings-tab-"][aria-expanded="true"]')).toHaveCount(0);
  await page.getByTestId('settings-tab-screen').click();
  const body = page.locator('#settings-group-screen-body');
  await expect(body).toBeVisible();
  const head = await page.getByTestId('settings-tab-screen').boundingBox();
  expect((await body.boundingBox())!.y).toBeGreaterThanOrEqual(head!.y + head!.height - 1);

  await page.setViewportSize({ width: 1366, height: 850 });
  await expect(page.locator('[data-testid^="settings-tab-"][aria-expanded="true"]')).toHaveCount(1);
  const wideHead = await page.getByTestId('settings-tab-screen').boundingBox();
  const wideBody = await body.boundingBox();
  expect(wideBody!.x).toBeGreaterThan(wideHead!.x + wideHead!.width);
  // Two columns of options.
  const defaults = await page.getByTestId('settings-training').boundingBox();
  const world = await page.getByTestId('settings-world').boundingBox();
  expect(world!.x).toBeGreaterThan(defaults!.x + defaults!.width);

  await page.getByTestId('settings-tab-sound').click();
  await expect(page).toHaveURL(/section=sound/);
  await expect(page.getByTestId('settings-sound')).toBeVisible();
  await expect(body).toBeHidden();
});
