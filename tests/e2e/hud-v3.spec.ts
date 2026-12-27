import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { startFromSetup } from './start-from-setup';
import { openPart } from './setup-parts';

// About the old ride screen (HUD v3), behind the `tabliczka` switch.
test.use({ oldRideScreen: true, smallWorld: false });

// HUD v3 (redesign R8): the five zones on a phone (portrait and landscape) and a PC, over each
// background (Basic, World, Experience, YouTube), with ERG on and off. A smart trainer is ridden
// alone (review v3): two riders picked with a trainer connected leave one, and no group panel. A
// group ride (strap only, no trainer) is checked on Basic and YouTube, on and off.
// Fake trainer and strap from the e2e build hook, a stub YouTube player. Pages build only (its own
// IndexedDB per test). Set SHOTS_DIR to save the screenshots for the PR.

declare global {
  interface Window {
    __pump?: ReturnType<typeof setInterval>;
  }
}

const DEVICES = {
  'phone-portrait': { width: 390, height: 844 },
  'phone-landscape': { width: 844, height: 390 },
  pc: { width: 1280, height: 800 },
} as const;
type Device = keyof typeof DEVICES;
type Background = 'basic' | 'world' | 'experience' | 'youtube';

/** Default layout per background on a landscape screen (owner review 28.11). */
const DEFAULT_LAYOUT: Record<Background, 'classic' | 'cockpit' | 'column'> = {
  basic: 'classic',
  world: 'cockpit',
  experience: 'cockpit',
  youtube: 'column',
};

// A stub YouTube player: a painted landscape stands in for the video, so the shots show glass
// panels over a picture.
const FAKE_API = `
window.YT = {
  Player: function (el, opts) {
    var frame = document.createElement('div');
    frame.setAttribute('data-testid', 'fake-yt-player');
    frame.style.cssText = 'position:absolute;inset:0;background:linear-gradient(#6f9fc6 0%,#c9dce8 44%,#62804c 44.2%,#2e4a26 100%)';
    el.appendChild(frame);
    var target = { playVideo: function () {}, pauseVideo: function () {}, mute: function () {},
      unMute: function () {}, destroy: function () {} };
    setTimeout(function () { opts.events.onReady({ target: target }); }, 50);
    return target;
  }
};
setTimeout(function () { window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady(); }, 0);
`;

test.beforeEach(({ browserName }, info) => {
  void browserName; // Playwright needs a destructured fixture argument
  test.skip(info.project.name !== 'pages', 'HUD v3 runs once, on the Pages build');
});

async function webgl(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  });
}

async function addRider(page: Page, name: string, ftp: string): Promise<void> {
  await openPart(page, 'who');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const form = page.getByTestId('add-player-form');
  await form.getByLabel('Name').fill(name);
  const ftpField = form.getByLabel('FTP (W)', { exact: true });
  await ftpField.fill(ftp);
  // Enter submits: on a short screen the focused field moves the layout, and a click on
  // "Add rider" can miss the button while it moves.
  await ftpField.press('Enter');
  // Saved and picked: the form closes once the rider is stored.
  await expect(form).toBeHidden();
}

async function pick(page: Page, name: RegExp): Promise<void> {
  const chip = (await openPart(page, 'who')).getByRole('button', { name });
  if ((await chip.getAttribute('aria-pressed')) !== 'true') await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
}

/**
 * The strap (and with `trainer` the smart trainer) on, two riders picked, the background chosen;
 * the training screen is open (idle).
 */
async function openRide(page: Page, bg: Background, trainer: boolean): Promise<void> {
  await page.route('https://www.youtube.com/iframe_api', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_API }),
  );
  await page.goto('./');
  await page.waitForFunction(() => window.__hcBle !== undefined);
  await page.evaluate(() => {
    const hook = window.__hcBle!;
    const fake = hook.installFake({
      trainer: new hook.FakeTrainer({ noiseW: 0, freeRidePowerW: 180, powerTimeConstantMs: 300 }),
      hr: new hook.FakeHrSensor({ bpm: () => 148 }),
    });
    window.__pump = setInterval(() => fake.pump(Date.now()), 500);
    location.hash = '#/setup/demo-mixed';
  });
  const setup = page.getByTestId('setup-screen');
  await openPart(page, 'bike');
  if (trainer) await setup.getByRole('button', { name: 'Connect trainer' }).click();
  await setup.getByRole('button', { name: 'Connect strap' }).click();
  await expect(setup.getByText('148 bpm')).toBeVisible();
  if (bg === 'experience') {
    // The sensors stay connected across screens; the riders are added on the Experience's setup.
    await page.evaluate(() => {
      location.hash = '#/setup/class-neon-grid-45?exp=neon-grid-45';
    });
    await expect(page.getByTestId('setup-experience')).toHaveText('Experience');
    await openPart(page, 'music');
    const music = page.getByRole('switch', { name: 'Music in this ride' });
    await music.setChecked(false);
  }
  await addRider(page, 'Ania', '250');
  await addRider(page, 'Tomek', '300');
  await pick(page, /Ania/);
  await pick(page, /Tomek/);
  if (bg === 'world') {
    await openPart(page, 'screen');
    await page.getByRole('button', { name: /^World/ }).click();
  }
  if (bg === 'youtube') {
    await openPart(page, 'screen');
    await page.getByRole('button', { name: /YouTube/ }).click();
    const link = page.getByLabel('YouTube link');
    await link.fill('https://youtu.be/dQw4w9WgXcQ');
    // A phone hides the sticky Start while the keyboard (a focused field) is up.
    await link.blur();
  }
  if (trainer) {
    // Solo: the last pick replaced the first, and there is no group switch.
    const who = await openPart(page, 'who');
    await expect(who.getByRole('button', { name: /Ania/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(page.getByTestId('solo-note')).toHaveAttribute('data-solo', 'trainer');
    if (bg !== 'experience') await openPart(page, 'screen');
    await expect(page.getByRole('switch', { name: 'Show riders' })).toHaveCount(0);
  } else if (bg !== 'experience') {
    await openPart(page, 'screen');
    const riders = page.getByRole('switch', { name: 'Show riders' });
    if (!(await riders.isChecked())) await riders.click();
  }
  await startFromSetup(page);
  await expect(page.getByTestId('training-screen')).toBeVisible();
}

async function run(page: Page): Promise<void> {
  await expect(async () => {
    await page.keyboard.press('Space');
    await expect(page.getByTestId('training-screen')).toHaveAttribute(
      'data-status',
      /countdown|running/,
      {
        timeout: 1000,
      },
    );
  }).toPass({ timeout: 15_000 });
  await expect(page.getByTestId('training-screen')).toHaveAttribute('data-status', 'running', {
    timeout: 10_000,
  });
}

type Box = { x: number; y: number; width: number; height: number };

function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Every zone is on screen, and none covers the coach's reserved plate. */
async function checkGeometry(page: Page, device: Device): Promise<void> {
  const { width, height } = DEVICES[device];
  const zones = page.locator('[data-hud="v3"] [data-zone]');
  const count = await zones.count();
  expect(count).toBeGreaterThanOrEqual(4);
  // All boxes in one go: the rows move for a moment (a cue comes, the controls go), and a plate
  // measured before that and a zone measured after it overlap although they never do on screen.
  const { coach, boxes } = await zones.evaluateAll((els) => {
    const rect = (el: Element | null): Box | null => {
      const r = el?.getBoundingClientRect();
      return r && r.width > 0 && r.height > 0
        ? { x: r.x, y: r.y, width: r.width, height: r.height }
        : null;
    };
    type Box = { x: number; y: number; width: number; height: number };
    return {
      coach: rect(document.querySelector('[data-testid="coach-slot"]')),
      boxes: els.map((el) => ({ name: el.getAttribute('data-zone'), box: rect(el) })),
    };
  });
  expect(coach).not.toBeNull();
  for (const { name, box } of boxes) {
    expect(box, `zone ${name}`).not.toBeNull();
    expect(box!.x, `zone ${name} left`).toBeGreaterThanOrEqual(-1);
    expect(box!.y, `zone ${name} top`).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width, `zone ${name} right`).toBeLessThanOrEqual(width + 1);
    expect(box!.y + box!.height, `zone ${name} bottom`).toBeLessThanOrEqual(height + 1);
    // A few pixels of a tilted Cockpit wing may reach the plate's edge, never its middle.
    expect(overlap(box!, coach!), `zone ${name} over the coach`).toBeLessThan(
      coach!.width * coach!.height * 0.05,
    );
  }
}

async function shot(page: Page, info: { outputPath(n: string): string }, name: string) {
  await page.waitForTimeout(500);
  const dir = process.env.SHOTS_DIR;
  await page.screenshot({ path: dir ? `${dir}/${name}.png` : info.outputPath(`${name}.png`) });
}

/** H cycles the other layouts on a landscape screen; a phone in portrait keeps its one. */
async function otherLayouts(
  page: Page,
  device: Device,
  layout: string,
  info: { outputPath(n: string): string },
  tag: string,
): Promise<void> {
  const root = page.locator('[data-hud="v3"]');
  if (device !== 'phone-portrait') {
    for (const next of ['classic', 'cockpit', 'column'] as const) {
      if (next === layout) continue;
      await expect(async () => {
        await page.keyboard.press('KeyH');
        await expect(root).toHaveAttribute('data-layout', next, { timeout: 500 });
      }).toPass({ timeout: 10_000 });
      await checkGeometry(page, device);
      if (device === 'pc') await shot(page, info, `${tag}-${device}-${next}`);
    }
  } else {
    // A phone in portrait has no layout choice: Classic, Cockpit and Column all draw the one
    // portrait layout.
    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press('KeyH');
      await page.waitForTimeout(200);
      if ((await page.getByTestId('focus-layer').count()) > 0) continue;
      await expect(root).toHaveAttribute('data-layout', 'portrait');
    }
  }
}

for (const device of Object.keys(DEVICES) as Device[]) {
  for (const bg of ['basic', 'world', 'experience', 'youtube'] as const) {
    test(`HUD v3 · ${bg} on ${device}: zones, ERG on and off, a trainer rides solo`, async ({
      page,
    }, info) => {
      test.setTimeout(120_000);
      const errors: string[] = [];
      page.on('pageerror', (err) => errors.push(err.message));
      await page.setViewportSize(DEVICES[device]);
      if (bg === 'world' || bg === 'experience') {
        await page.goto('about:blank');
        test.skip(!(await webgl(page)), 'WebGL is not available in this headless browser');
      }
      await openRide(page, bg, true);
      const portrait = device === 'phone-portrait';
      const layout = portrait ? 'portrait' : DEFAULT_LAYOUT[bg];
      const root = page.locator('[data-hud="v3"]');
      await expect(root).toHaveAttribute('data-layout', layout);
      await expect(root).toHaveAttribute('data-material', bg === 'basic' ? 'solid' : 'glass');
      await expect(root).toHaveAttribute('data-players', 'false');

      await run(page);
      // ERG on: watts in the ring, the power axis, "Power target 100%" with − and +.
      await expect(page.getByTestId('erg-controls')).toHaveAttribute('data-status', 'erg', {
        timeout: 10_000,
      });
      await expect(page.getByTestId('trainer-power')).toBeVisible();
      await expect(page.getByTestId('power-axis')).toBeVisible();
      await expect(page.getByTestId('erg-target')).toContainText('100%');
      await expect(page.getByTestId('erg-easier')).toBeVisible();
      await expect(page.getByTestId('erg-harder')).toBeVisible();
      // Cadence and heart rate with their bars, the next block, block time, the axis; no group.
      await expect(page.getByTestId('rpm-value')).toBeVisible();
      await expect(page.getByTestId('hr-zone-panel')).toBeVisible();
      await expect(page.getByTestId('live-hr')).toHaveText('148');
      await expect(page.getByTestId('next-block')).toBeVisible();
      await expect(page.getByTestId('block-timer')).toBeVisible();
      await expect(page.getByTestId('players-list')).toHaveCount(0);
      await expect(page.getByTestId('timeline')).toBeVisible();
      await checkGeometry(page, device);
      await shot(page, info, `${bg}-${device}-erg`);

      // ERG off: the ring keeps the watts, the ± target goes.
      await page.getByTestId('erg-toggle').click();
      await expect(page.getByTestId('erg-controls')).toHaveAttribute('data-status', 'manual', {
        timeout: 10_000,
      });
      await expect(page.getByTestId('erg-target')).toHaveCount(0);
      await expect(page.getByTestId('trainer-power')).toBeVisible();

      // G does not bring a group to a trainer ride.
      await page.keyboard.press('KeyG');
      await page.waitForTimeout(200);
      await expect(page.getByTestId('players-list')).toHaveCount(0);
      await expect(root).toHaveAttribute('data-players', 'false');

      await otherLayouts(page, device, layout, info, bg);
      expect(errors).toEqual([]);
    });
  }

  for (const bg of ['basic', 'youtube'] as const) {
    test(`HUD v3 · ${bg} on ${device}: a group ride without a trainer, group on and off`, async ({
      page,
    }, info) => {
      test.setTimeout(120_000);
      const errors: string[] = [];
      page.on('pageerror', (err) => errors.push(err.message));
      await page.setViewportSize(DEVICES[device]);
      await openRide(page, bg, false);
      const portrait = device === 'phone-portrait';
      const layout = portrait ? 'portrait' : DEFAULT_LAYOUT[bg];
      const root = page.locator('[data-hud="v3"]');
      await expect(root).toHaveAttribute('data-layout', layout);
      await expect(root).toHaveAttribute('data-players', 'true');
      await run(page);
      await expect(page.getByTestId('players-list').locator('li')).toHaveCount(2);
      await expect(page.getByTestId('hr-zone-panel')).toBeVisible();
      await expect(page.getByTestId('next-block')).toBeVisible();
      await checkGeometry(page, device);
      await shot(page, info, `${bg}-${device}-group`);

      // Group off (G): the riders zone goes, the rest stays on screen; on again for the layouts.
      await page.keyboard.press('KeyG');
      await expect(page.getByTestId('players-list')).toHaveCount(0);
      await expect(root).toHaveAttribute('data-players', 'false');
      await checkGeometry(page, device);
      await page.keyboard.press('KeyG');
      await expect(root).toHaveAttribute('data-players', 'true');

      await otherLayouts(page, device, layout, info, `${bg}-group`);
      expect(errors).toEqual([]);
    });
  }
}
