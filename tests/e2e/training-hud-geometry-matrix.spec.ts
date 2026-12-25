import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { t } from '../../src/client/i18n';
import type { Lang } from '../../src/domain/lang';
import type { Player } from '../../src/domain/player';
import type { Settings } from '../../src/domain/settings';
import { expect, test } from './fixtures';
import { hudFindings, thresholds, type Finding, type WorstContent } from './hud-checks';
import { seedSettings } from './seed-settings';

// The ride HUD matrix: 9 screens x every layout x 3 kinds of bike x PL and EN, with worst-case
// content (see hud-checks.ts). One ride per bike and language; the clock then stands still and the
// screen is resized and measured, so a cell costs a fraction of a second.
//
// Today's HUD fails many of the rules. Those failures are recorded per ride in hud-known/*.json,
// with their size: a new failure, or a known one that grew, fails the test. After a HUD change,
// rewrite the files with `HUD_KNOWN=write npx playwright test training-hud-geometry-matrix
// --project=pages` and review the diff.
//
// Linux (CI) and Windows draw the same text up to about 2 px apart: the files keep the worse value
// of the two. A rewrite holds only this machine's, so a CI failure after it may only need the CI
// values (attached to the run as hud-findings.json) added to the files.

test.describe.configure({ mode: 'parallel' });

const DEVICES = [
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

/** Screens also measured with nothing to show (dashes and zeros). */
const EMPTY_AT = ['1280x720', '390x844'];

type Bike = 'knob' | 'group' | 'smart';
const BIKES: Record<Bike, { metered: boolean; riders: number; trainer: boolean }> = {
  knob: { metered: false, riders: 1, trainer: false },
  group: { metered: true, riders: 10, trainer: false },
  smart: { metered: true, riders: 1, trainer: true },
};

const KNOWN_DIR = path.join('tests', 'e2e', 'hud-known');
/** How much worse a known failure may measure (rounding between machines). */
const SLACK_PX = 1.5;

type Known = Record<string, Record<string, number>>;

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

function worstContent(lang: Lang): WorstContent {
  const commands = (
    ['training.resistanceAdd', 'training.resistanceEase', 'training.resistanceHold'] as const
  ).map((key) => t(key, undefined, lang));
  return {
    title: longestTitle(),
    command: commands.reduce((a, b) => (b.length > a.length ? b : a)),
  };
}

/** Riders straight into the Pages build's storage (adding ten by hand costs ten seconds). */
async function seedRiders(page: Page, riders: Player[]): Promise<void> {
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

async function startRide(page: Page, info: TestInfo, bike: Bike, lang: Lang): Promise<void> {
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
  if (trainer) await connect('devices.connectTrainer');
  await connect('devices.connectHr');
  await expect(setup.getByText('148').first()).toBeVisible();
  for (const name of names) {
    const chip = setup.getByRole('button', { name: new RegExp(`${name}(?!\\d)`) });
    if ((await chip.getAttribute('aria-pressed')) !== 'true') await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
  }
  const bottom = t('setup.layoutBottom', undefined, lang);
  await setup.getByTestId('bar-layout').click();
  await page.getByRole('dialog').getByText(bottom, { exact: true }).click();
  await expect(setup.getByTestId('bar-layout')).toContainText(bottom);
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

/** Keeps the worst value of each failure (font and button: the smallest size). */
function record(cell: Record<string, number>, findings: Finding[]): void {
  for (const f of findings) {
    const key = `${f.check} ${f.el}`;
    const smaller = f.check === 'font' || f.check === 'button';
    const old = cell[key];
    cell[key] =
      old === undefined ? f.value : smaller ? Math.min(old, f.value) : Math.max(old, f.value);
  }
}

function regressions(found: Known, known: Known): string[] {
  const bad: string[] = [];
  for (const [where, cell] of Object.entries(found)) {
    for (const [key, value] of Object.entries(cell)) {
      const before = known[where]?.[key];
      const smaller = key.startsWith('font ') || key.startsWith('button ');
      if (before === undefined) bad.push(`${where}: ${key} (${value}px)`);
      else if (smaller ? value < before - SLACK_PX : value > before + SLACK_PX)
        bad.push(`${where}: ${key} got worse (${before}px -> ${value}px)`);
    }
  }
  return bad;
}

for (const bike of Object.keys(BIKES) as Bike[]) {
  for (const lang of ['pl', 'en'] as const) {
    test(`HUD matrix · ${bike} · ${lang}: rings, overlap, clipping and font sizes`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
      test.setTimeout(150_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 1280, height: 800 });
      await startRide(page, info, bike, lang);

      const worst = worstContent(lang);
      const found: Known = {};
      const root = page.locator('[data-hud="v3"]');
      const layouts = new Set<string>();
      // Pasek na dole (experimental) is outside the H cycle: the ride opens with it, it is measured
      // on every screen first, and the first H leaves it for the four layouts of the cycle.
      for (const presses of [1, 4]) {
        for (const [width, height] of DEVICES) {
          await page.setViewportSize({ width, height });
          const device = `${width}x${height}`;
          for (let i = 0; i < presses; i += 1) {
            await page.mouse.move(3 + i, 3);
            await page.waitForTimeout(80);
            const layout = (await root.getAttribute('data-layout'))!;
            // A phone in portrait draws one layout for several choices: measured once.
            const where = `${device} ${layout}`;
            if (!found[where]) {
              const cell: Record<string, number> = {};
              const min = thresholds(width, height);
              record(cell, await hudFindings(page, { worst, min }));
              if (EMPTY_AT.includes(device))
                record(cell, await hudFindings(page, { worst: 'empty', min }));
              found[where] = cell;
              layouts.add(layout);
            }
            if (presses > 1) await page.keyboard.press('KeyH');
          }
        }
        if (presses === 1) await page.keyboard.press('KeyH');
      }
      // Every layout was really measured.
      expect([...layouts].sort()).toEqual(
        expect.arrayContaining(['bottom', 'classic', 'cockpit', 'column', 'focus', 'portrait']),
      );

      const file = path.join(KNOWN_DIR, `${bike}-${lang}.json`);
      const known: Known = existsSync(file)
        ? (JSON.parse(readFileSync(file, 'utf8')) as Known)
        : {};
      await info.attach('hud-findings.json', {
        body: JSON.stringify(found, null, 1),
        contentType: 'application/json',
      });
      if (process.env.HUD_KNOWN === 'write') {
        mkdirSync(KNOWN_DIR, { recursive: true });
        writeFileSync(file, `${JSON.stringify(found, null, 2)}\n`);
        return;
      }
      expect(regressions(found, known)).toEqual([]);
    });
  }
}
