import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { t } from '../../src/client/i18n';
import type { Lang } from '../../src/domain/lang';
import type { Player } from '../../src/domain/player';
import type { Settings } from '../../src/domain/settings';
import { expect } from './fixtures';
import type { WorstContent } from './hud-checks';
import { seedSettings } from './seed-settings';
import { closeSheet, openPart } from './setup-parts';

// The ride the HUD matrices measure: a real one, with fake sensors, standing still at a block with
// a target cadence.

export const DEVICES = [
  [1920, 1080],
  [1280, 720],
  [1180, 820],
  [820, 1180],
  [844, 390],
  [844, 280],
  [667, 375],
  [390, 844],
  [390, 734],
] as const;

/** `power`: one rider on a bike with watts and no trainer. */
export type Bike = 'knob' | 'group' | 'smart' | 'power';
const BIKES: Record<Bike, { metered: boolean; riders: number; trainer: boolean }> = {
  knob: { metered: false, riders: 1, trainer: false },
  group: { metered: true, riders: 10, trainer: false },
  smart: { metered: true, riders: 1, trainer: true },
  power: { metered: true, riders: 1, trainer: false },
};

/** Every workout title of the app; the longest is written into the timeline. */
function longestTitle(): string {
  const dir = path.join('src', 'content', 'workouts');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as { title?: unknown })
    .flatMap((w) => (typeof w.title === 'string' ? [w.title] : Object.values(w.title ?? {})))
    .map(String)
    .reduce((a, b) => (b.length > a.length ? b : a), '');
}

export function worstContent(lang: Lang): WorstContent {
  const commands = (
    ['training.resistanceAdd', 'training.resistanceEase', 'training.resistanceHold'] as const
  ).map((key) => t(key, undefined, lang));
  return {
    title: longestTitle(),
    command: commands.reduce((a, b) => (b.length > a.length ? b : a)),
  };
}

/** Riders straight into the Pages build's storage (adding ten by hand costs ten seconds). */
export async function seedRiders(page: Page, riders: Player[]): Promise<void> {
  await page.evaluate(
    (list) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('spinning-tutor');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('players', 'readwrite');
          for (const p of list) tx.objectStore('players').put(p);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    riders,
  );
}

export async function startRide(page: Page, info: TestInfo, bike: Bike, lang: Lang): Promise<void> {
  const { metered, riders, trainer } = BIKES[bike];
  await page.addInitScript(() => {
    localStorage.setItem(
      'hypercycling.e2e.fakeBluetooth',
      JSON.stringify({
        trainer: { noiseW: 0, freeRidePowerW: 180, powerTimeConstantMs: 300 },
        hrBpm: 148,
      }),
    );
  });
  await page.clock.install();
  await seedSettings(page, info, null, {
    lang,
    bikeSetupDone: true,
    ...(metered ? { equipment: { showsWatts: true } as Settings['equipment'] } : {}),
  });
  const names = Array.from({ length: riders }, (_, i) =>
    `Aleksandra-Małgorzata ${i + 1}`.slice(0, 24),
  );
  await seedRiders(
    page,
    names.map((name, i) => ({ id: `rider-${i}`, name, ftp: 600, hrMax: 220 })),
  );
  await page.reload();
  await page.waitForFunction(() => window.__hcBle?.fake !== undefined);
  await page.evaluate(() => {
    location.hash = '#/setup/demo-mixed';
    const fake = window.__hcBle!.fake!;
    setInterval(() => fake.pump(Date.now()), 500);
  });
  const setup = page.getByTestId('setup-screen');
  const connect = (key: 'devices.connectTrainer' | 'devices.connectHr') =>
    setup.getByRole('button', { name: t(key, undefined, lang), exact: true }).click();
  await openPart(page, 'bike');
  if (trainer) await connect('devices.connectTrainer');
  await connect('devices.connectHr');
  await expect(setup.getByText('148').first()).toBeVisible();
  const who = await openPart(page, 'who');
  for (const name of names) {
    const chip = who.getByRole('button', { name: new RegExp(`${name}(?!\\d)`) });
    if ((await chip.getAttribute('aria-pressed')) !== 'true') await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
  }
  const bottom = t('setup.layoutBottom', undefined, lang);
  await openPart(page, 'screen');
  await page.getByRole('dialog').getByText(bottom, { exact: true }).click();
  await expect(setup.getByTestId('tile-screen')).toContainText(bottom);
  await closeSheet(page);
  await page.getByRole('button', { name: t('setup.start', undefined, lang), exact: true }).click();
  const screen = page.getByTestId('training-screen');
  await expect(screen).toBeVisible();
  await expect(async () => {
    if ((await screen.getAttribute('data-status')) === 'idle') await page.keyboard.press('Space');
    await expect(screen).toHaveAttribute('data-status', 'running', { timeout: 1500 });
  }).toPass({ timeout: 30_000 });
  // On to a block with a target cadence, so the cadence is on screen.
  await expect(async () => {
    if ((await page.getByTestId('rpm-value').count()) === 0)
      await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('rpm-value').first()).toBeAttached({ timeout: 500 });
  }).toPass({ timeout: 15_000 });
  // Measured with ERG holding, the state the ride is in: the chip's words change the ring's size.
  if (trainer) await expect(page.getByTestId('erg-controls')).toHaveAttribute('data-status', 'erg');
  // The ride stands still from here: nothing renders under a measurement.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 5_000);
}
