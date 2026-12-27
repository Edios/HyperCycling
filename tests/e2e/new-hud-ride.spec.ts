import type { Page, TestInfo } from '@playwright/test';
import type { Settings } from '../../src/domain/settings';
import { expect, test } from './fixtures';
import { hudFindings } from './hud-checks';
import { seedRiders } from './hud-ride';
import { rideToTheEnd } from './ride-clock';
import { rideKeysReady } from './ride-keys';
import { closeSheet, openPart } from './setup-parts';
import { seedSettings } from './seed-settings';
import { shrinkWorld } from './tiny-world';

// The new ride HUD as everyone gets it (no switch set): whole simulated rides on phones, a tablet
// and a PC, and a smart trainer on a phone held sideways. Pages build only. SHOTS_DIR saves the
// screens (and then draws the World for real).

const SHOTS = process.env.SHOTS_DIR;
test.use({ smallWorld: !SHOTS });

const PHONES_SIDEWAYS = [
  [844, 390],
  [740, 360],
  [667, 375],
] as const;
const SCREENS = [[390, 844], ...PHONES_SIDEWAYS, [1180, 820], [820, 1180], [1440, 900]] as const;
const isPhone = (w: number, h: number): boolean => Math.min(w, h) <= 500;

type Ride = 'basic' | 'strap' | 'experience' | 'group' | 'trainer' | 'trainer-experience';
const NAMES = 'Ania Bartek Celina Darek Ewa Filip Gosia Hubert Iza Aleksandra-Maria'.split(' ');

async function openRide(page: Page, info: TestInfo, ride: Ride): Promise<void> {
  const trainer = ride.startsWith('trainer');
  const experience = ride.endsWith('experience');
  const names = ride === 'group' ? NAMES : ['Ania'];
  const sensors = trainer || ride === 'strap';
  if (sensors)
    await page.addInitScript(() =>
      localStorage.setItem(
        'hypercycling.e2e.fakeBluetooth',
        JSON.stringify({
          trainer: { noiseW: 0, freeRidePowerW: 180, powerTimeConstantMs: 300 },
          hrBpm: 148,
        }),
      ),
    );
  await page.clock.install();
  await seedSettings(page, info, null, {
    ...(ride === 'group' || trainer
      ? { equipment: { showsWatts: true } as Settings['equipment'] }
      : { equipment: { showsWatts: false } as Settings['equipment'] }),
  });
  await seedRiders(
    page,
    names.map((name, i) => ({ id: `rider-${i}`, name, ftp: 160 + i * 15, hrMax: 185 })),
  );
  await page.reload();
  if (sensors) {
    await page.waitForFunction(() => window.__hcBle?.fake !== undefined);
    await page.evaluate(() => {
      const fake = window.__hcBle!.fake!;
      setInterval(() => fake.pump(Date.now()), 500);
    });
  }
  await page.evaluate(
    (hash) => (location.hash = hash),
    experience ? '#/setup/class-neon-grid-30?exp=neon-grid-30' : '#/setup/demo-mixed',
  );
  const setup = page.getByTestId('setup-screen');
  if (sensors) await openPart(page, 'bike');
  if (trainer) await setup.getByRole('button', { name: 'Connect trainer', exact: true }).click();
  if (sensors) {
    await setup.getByRole('button', { name: 'Connect strap', exact: true }).click();
    await expect(setup.getByText('148').first()).toBeVisible();
  }
  if (['basic', 'strap', 'trainer'].includes(ride))
    await (await openPart(page, 'screen')).getByRole('button', { name: /Basic/ }).click();
  // A phone with one rider in the app rides with them: nobody to pick.
  const who = await openPart(page, 'who');
  for (const name of names) {
    if (names.length === 1 && (await who.count()) === 0) break;
    const chip = who.getByRole('button', { name: new RegExp(name) });
    if ((await chip.getAttribute('aria-pressed')) !== 'true') await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
  }
  if (experience) {
    const music = await openPart(page, 'music');
    await music.getByRole('switch', { name: 'Music in this ride' }).setChecked(false);
  }
  await closeSheet(page);
  await page.getByTestId('start').click();
  const screen = page.getByTestId('training-screen');
  await expect(screen).toBeVisible();
  await rideKeysReady(page);
  if (ride === 'group')
    await page.getByTestId('lobby').locator('..').getByRole('button', { name: 'Start' }).click();
  else {
    await page.clock.runFor(200);
    await expect(page.getByTestId('countdown-card')).toBeVisible();
    await shot(page, `${ride}-countdown`);
    await page.getByRole('button', { name: 'Start now' }).click();
  }
  await expect(screen).toHaveAttribute('data-status', 'running');
}

async function shot(page: Page, name: string): Promise<void> {
  const size = page.viewportSize()!;
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${size.width}x${size.height}.png` });
}

/** Wakes the controls the way a rider does, and waits until they can be used. */
async function wakeControls(page: Page): Promise<void> {
  const { width } = page.viewportSize()!;
  await page.mouse.move(width / 2, 5);
  await page.mouse.move(width / 2 + 9, 9);
  await expect(page.getByTestId('controls')).toHaveAttribute('data-hidden', 'false');
}

for (const [width, height] of SCREENS)
  for (const ride of ['basic', 'experience', 'group', 'trainer'] as const)
    test.describe(`${width}x${height}`, () => {
      test.use({
        viewport: { width, height },
        isMobile: isPhone(width, height),
        hasTouch: Math.max(width, height) < 1200,
      });
      test(`a whole ${ride} ride: start, back and forward, pause, resume, end`, async ({
        page,
      }, info) => {
        test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
        test.setTimeout(SHOTS ? 600_000 : 180_000); // the World drawn for real is slow
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await openRide(page, info, ride);
        const root = page.locator('[data-hud]');
        await expect(root).toHaveAttribute('data-hud', 'v4');
        // Effort and cadence in one tile, on every ride.
        const duet = page.getByTestId('effort-group');
        await expect(duet).toHaveCount(1);
        await expect(duet.getByTestId('rpm-value-number')).toBeVisible();
        if (ride === 'group')
          await expect(page.getByTestId('players-list').getByRole('listitem')).toHaveCount(10);
        const upright = height > width;
        if (ride === 'experience' && isPhone(width, height))
          await expect(root).toHaveAttribute('data-layout', upright ? 'focus' : 'cockpit');
        await page.clock.runFor(1000);
        await shot(page, `${ride}-start`);

        // Next and previous block, on the buttons where they are.
        const block = async () =>
          page.evaluate(() => document.querySelector('[data-testid="next-block"]')?.textContent);
        const first = await block();
        await wakeControls(page);
        await page.getByRole('button', { name: 'Next block' }).click();
        await page.clock.runFor(100);
        await expect.poll(block).not.toBe(first);
        const back = page.getByRole('button', { name: 'Previous block' });
        if (
          (isPhone(width, height) && upright) ||
          (width === 667 && (ride === 'trainer' || ride === 'group'))
        ) {
          await expect(back).toBeHidden(); // no room there; the keyboard and remotes have it
          await page.keyboard.press('ArrowLeft');
        } else await back.click();
        await page.clock.runFor(100);
        await expect.poll(block).toBe(first);
        await page.keyboard.press('ArrowRight');
        await page.clock.runFor(1500);
        await wakeControls(page);
        await shot(page, `${ride}-controls`);
        await page.clock.runFor(12_000);
        await expect(page.getByTestId('controls')).toHaveAttribute('data-hidden', 'true');
        await shot(page, `${ride}-ride`);

        await page.keyboard.press('Space');
        await expect(page.getByTestId('training-screen')).toHaveAttribute('data-status', 'paused');
        await expect(page.getByTestId('block-timer')).toContainText('Paused');
        await page.clock.runFor(500);
        await shot(page, `${ride}-paused`);
        // Full screen has a button, also on a phone held sideways, while there is width for it.
        if (Math.min(width, height) > 500 || (width === 844 && height === 390))
          await expect(page.getByRole('button', { name: 'Full screen' })).toBeInViewport({
            ratio: 1,
          });
        // Nothing lies over the buttons of a paused ride, notes included.
        for (const name of ['Resume', 'Next block', 'Quick settings', 'Menu']) {
          const button = page.getByRole('button', { name, exact: true });
          await button.click({ trial: true });
          const box = (await button.boundingBox())!;
          expect(box.x + box.width, name).toBeLessThanOrEqual(width - 2);
        }

        if (ride === 'trainer')
          for (const id of ['erg-toggle', 'erg-easier', 'erg-harder'])
            await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 });

        await page.getByRole('button', { name: 'Menu', exact: true }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await page.clock.runFor(500);
        await shot(page, `${ride}-end`);
        await page.getByRole('button', { name: 'Back to workout' }).click();
        await page.getByRole('button', { name: 'Resume', exact: true }).click();
        await expect(page.getByTestId('training-screen')).toHaveAttribute('data-status', 'running');
        // Drawing the World in software is slow, and its picture is done with.
        await shrinkWorld(page);
        await rideToTheEnd(page);
        await expect(page.getByTestId('summary-screen')).toBeVisible();
        expect(errors).toEqual([]);
      });
    });

for (const [width, height] of PHONES_SIDEWAYS)
  test.describe(`a smart trainer on a phone held sideways, ${width}x${height}`, () => {
    test.use({ viewport: { width, height }, isMobile: true, hasTouch: true });
    test('the watts are big and whole, and the ERG buttons can be tapped in every layout', async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
      test.setTimeout(180_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openRide(page, info, 'trainer-experience');
      const root = page.locator('[data-hud="v4"]');
      const bias = page.getByTestId('erg-bias');
      await expect(page.getByTestId('erg-controls')).toHaveAttribute('data-status', 'erg');
      // An Experience opens in Cockpit here, also with a trainer.
      await expect(root).toHaveAttribute('data-layout', 'cockpit');
      const bad: string[] = [];
      const seen = new Set<string>();
      for (let i = 0; i < 4; i += 1) {
        const layout = (await root.getAttribute('data-layout'))!;
        seen.add(layout);
        await page.clock.runFor(4_000);
        await shot(page, `trainer-experience-${layout}`);
        const watts = page.getByTestId('trainer-power');
        await expect(watts).toHaveText(/^\d+$/);
        const size = await watts.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        if (size < 46) bad.push(`${layout}: watts at ${size}px`);
        await wakeControls(page);
        await page.clock.runFor(400);
        await shot(page, `trainer-experience-${layout}-controls`);
        // Real taps: they fail when anything covers the button.
        const before = Number(await bias.getAttribute('data-bias'));
        await page.getByTestId('erg-harder').tap();
        await expect(bias).toHaveAttribute('data-bias', String(before + 5));
        await page.getByTestId('erg-easier').tap();
        await expect(bias).toHaveAttribute('data-bias', String(before));
        // The coach's plate stands clear of the buttons, not only its text.
        const covered = await page.evaluate(() => {
          const cue = document
            .querySelector('[data-testid="coach-overlay"]')
            ?.getBoundingClientRect();
          if (!cue) return [];
          return [
            ...document.querySelectorAll(
              '[data-testid="controls"] button, [data-testid="erg-controls"] button',
            ),
          ]
            .filter((b) => {
              const r = b.getBoundingClientRect();
              const x = Math.min(r.right, cue.right) - Math.max(r.left, cue.left);
              const y = Math.min(r.bottom, cue.bottom) - Math.max(r.top, cue.top);
              return r.width > 0 && x > 1 && y > 1;
            })
            .map((b) => b.getAttribute('aria-label') ?? b.textContent);
        });
        if (covered.length > 0) bad.push(`${layout}: the cue covers ${covered.join(', ')}`);
        const worst = { title: 'Neon Grid 45', command: 'Turn up' };
        for (const f of await hudFindings(page, { worst, min: { numbers: 26, captions: 14 } }))
          bad.push(`${layout}: ${f.check} ${f.el} ${f.value}px`);
        await page.keyboard.press('KeyH');
        await expect(root).not.toHaveAttribute('data-layout', layout);
      }
      expect(bad).toEqual([]);
      expect([...seen].sort()).toEqual(['classic', 'cockpit', 'column', 'focus']);
    });
  });

for (const [width, height] of [[390, 844], ...PHONES_SIDEWAYS] as const)
  test.describe(`a heart rate strap and a bike with a knob, ${width}x${height}`, () => {
    test.use({ viewport: { width, height }, isMobile: true, hasTouch: true });
    test('the heart rate is there, and the cadence has one caption, above its ring', async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
      test.setTimeout(180_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openRide(page, info, 'strap');
      const root = page.locator('[data-hud="v4"]');
      const duet = page.getByTestId('effort-group');
      const bad: string[] = [];
      const seen = new Set<string>();
      for (let i = 0; i < 5; i += 1) {
        const layout = (await root.getAttribute('data-layout'))!;
        await page.clock.runFor(10_000);
        await expect(page.getByTestId('controls')).toHaveAttribute('data-hidden', 'true');
        await shot(page, `strap-${layout}`);
        seen.add(layout);
        await expect(duet.getByTestId('live-hr')).toHaveText('148');
        const dial = duet.locator('[data-duet="cadence"]');
        const caption = dial.getByText('Cadence', { exact: true });
        await expect(caption).toHaveCount(1);
        const ring = (await page.getByTestId('cadence-ring').boundingBox())!;
        const effort = (await page.getByTestId('effort-ring').boundingBox())!;
        const said = (await caption.boundingBox())!;
        expect(said.y + said.height, layout).toBeLessThan(ring.y + 1);
        if (layout !== 'cockpit') expect(Math.abs(ring.y - effort.y), layout).toBeLessThan(1);
        const worst = { title: 'Neon Grid 45', command: 'Turn up' };
        for (const f of await hudFindings(page, { worst, min: { numbers: 26, captions: 14 } }))
          bad.push(`${layout}: ${f.check} ${f.el} ${f.value}px`);
        await page.keyboard.press('KeyH');
        await page.waitForTimeout(150);
      }
      expect(bad).toEqual([]);
      expect(seen.size).toBeGreaterThanOrEqual(height > width ? 2 : 4);
    });
  });

for (const [width, height] of SCREENS)
  test.describe(`a note on the ride screen, ${width}x${height}`, () => {
    test.use({ viewport: { width, height }, isMobile: isPhone(width, height), hasTouch: true });
    test('never covers the buttons of a paused ride, in any layout', async ({ page }, info) => {
      test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
      test.setTimeout(120_000);
      await seedSettings(page, info, null, {
        resistanceMode: 'smart',
        equipment: { showsWatts: true } as Settings['equipment'],
      });
      await page.waitForFunction(() => window.__hcBle !== undefined);
      await page.evaluate(() => {
        window.__hcBle!.installFake();
        location.hash = '#/setup/demo-mixed';
      });
      await page.getByTestId('start').click();
      await page.getByRole('button', { name: 'Start now' }).click();
      const screen = page.getByTestId('training-screen');
      await expect(screen).toHaveAttribute('data-status', 'running');
      await page.keyboard.press('Space');
      await expect(screen).toHaveAttribute('data-status', 'paused');
      const root = page.locator('[data-hud="v4"]');
      const connect = page.getByTestId('toast-stack').getByRole('button', { name: 'Connect' });
      for (let i = 0; i < 4; i += 1) {
        const layout = await root.getAttribute('data-layout');
        await expect(connect).toBeInViewport({ ratio: 1 });
        await shot(page, `note-${layout}`);
        for (const name of ['Resume', 'Next block', 'Mute', 'Quick settings', 'Menu'])
          await page.getByRole('button', { name, exact: true }).click({ trial: true });
        await connect.click({ trial: true });
        // With the controls asleep the note is back at the bottom edge, off the live numbers.
        const stack = page.getByTestId('toast-stack');
        const lifted = (await stack.boundingBox())!;
        await page.getByTestId('controls').evaluate((el) => el.setAttribute('data-hidden', 'true'));
        await expect
          .poll(() =>
            page
              .getByTestId('training-screen')
              .evaluate(
                (el) =>
                  [el, ...el.querySelectorAll<HTMLElement>('*')].filter((e) =>
                    (e as HTMLElement).style.getPropertyValue('--toast-bottom'),
                  ).length,
              ),
          )
          .toBe(0);
        expect((await stack.boundingBox())!.y).toBeGreaterThanOrEqual(lifted.y - 1);
        await page
          .getByTestId('controls')
          .evaluate((el) => el.setAttribute('data-hidden', 'false'));
        await page.keyboard.press('KeyH');
        await page.waitForTimeout(150);
      }
    });
  });

test('the old ride screen is one switch away, and the choice is kept', async ({ page }, info) => {
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
  await page.goto('./?tabliczka=0#/setup/demo-mixed');
  const start = async (): Promise<void> => {
    await page.getByTestId('start').click();
    await expect(page.getByTestId('training-screen')).toBeVisible();
  };
  await start();
  await expect(page.locator('[data-hud]')).toHaveAttribute('data-hud', 'v3');
  await page.goto('./#/setup/demo-mixed');
  await page.reload();
  await start();
  await expect(page.locator('[data-hud]')).toHaveAttribute('data-hud', 'v3');
  await page.goto('./?tabliczka=1#/setup/demo-mixed');
  await start();
  await expect(page.locator('[data-hud]')).toHaveAttribute('data-hud', 'v4');
});
