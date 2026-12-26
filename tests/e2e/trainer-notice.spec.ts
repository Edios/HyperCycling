import { DEFAULT_SETTINGS } from '../../src/domain/settings';
import { expect, test } from './fixtures';
import { seedSettings } from './seed-settings';

// A smart trainer that is not connected is named above Start, also on a phone in landscape, where
// the device rows are out of view. Pages build only (the UI is the same in both builds).

const VIEWPORTS = [
  { name: 'pc', width: 1440, height: 900, touch: false },
  { name: 'phone portrait', width: 390, height: 844, touch: true },
  { name: 'phone landscape', width: 844, height: 390, touch: true },
];

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.touch,
      hasTouch: vp.touch,
    });

    test('Start names a trainer that is not connected, and Connect connects it', async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
      await seedSettings(page, info, null, {
        resistanceMode: 'smart',
        equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: true },
      });
      await page.waitForFunction(() => window.__hcBle !== undefined);
      await page.evaluate(() => {
        const fake = window.__hcBle!.installFake();
        setInterval(() => fake.pump(Date.now()), 500);
        location.hash = '#/setup/demo-mixed';
      });
      const notice = page.getByTestId('start-notice');
      const start = page.getByTestId('start');
      await expect(notice).toContainText('Trainer not connected');
      await expect(notice).toBeInViewport({ ratio: 1 });
      await expect(start).toBeInViewport({ ratio: 1 });
      await expect(start).toBeEnabled();
      const dir = process.env.SHOTS_DIR;
      if (dir) await page.screenshot({ path: `${dir}/trainer-${vp.name.replace(' ', '-')}.png` });

      await notice.getByRole('button', { name: 'Connect' }).click();
      await expect(page.getByTestId('device-trainer')).toHaveAttribute('data-status', 'connected');
      await expect(notice).toHaveCount(0);
      await expect(start).toBeEnabled();
    });

    test('"Start anyway" rides, and the trainer is connected on the ride screen', async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
      const shot = async (name: string): Promise<void> => {
        const dir = process.env.SHOTS_DIR;
        const file = `anyway-${vp.name.replace(' ', '-')}-${name}.png`;
        if (dir) await page.screenshot({ path: `${dir}/${file}` });
      };
      await seedSettings(page, info, 'build-form', {
        resistanceMode: 'smart',
        equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: true },
      });
      await page.waitForFunction(() => window.__hcBle !== undefined);
      await page.evaluate(() => {
        const fake = window.__hcBle!.installFake();
        setInterval(() => fake.pump(Date.now()), 500);
        location.hash = '#/';
      });
      await page.getByTestId('home-ride').click();
      const anyway = page.getByRole('button', { name: 'Start anyway' });
      await expect(anyway).toBeInViewport({ ratio: 1 });
      const notices = page.getByTestId('start-notice');
      await expect(notices).toHaveCount(2); // the trainer, and nobody picked
      await expect(notices.first()).toBeInViewport({ ratio: 1 });
      await shot('setup');
      await anyway.click();
      const now = page.getByRole('button', { name: 'Start now' });
      await expect(now).toBeVisible();
      // Nothing covers "Cancel".
      await page.getByRole('button', { name: 'Cancel' }).click({ trial: true });
      await shot('countdown');
      await now.click();
      const ride = page.getByTestId('training-screen');
      await expect(ride).toHaveAttribute('data-status', 'running');
      const connect = page.getByTestId('toast-stack').getByRole('button', { name: 'Connect' });
      await expect(connect).toBeInViewport({ ratio: 1 });
      await shot('ride');
      await connect.click();
      await expect(connect).toHaveCount(0);
      await page.mouse.move(200, 200);
      await page.keyboard.press('Space'); // paused: the controls stay
      await page.getByRole('button', { name: 'Quick settings' }).click();
      await expect(page.getByTestId('device-trainer')).toHaveAttribute('data-status', 'connected');
      await shot('quick');
    });
  });
}
