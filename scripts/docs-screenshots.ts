/**
 * Regenerates docs/images/*.jpg, the pictures of the README and the user guide, from the static
 * (IndexedDB) build: a computer, a phone held upright and a phone held sideways.
 *
 *   npm run docs:screenshots     (PORT and CHROMIUM_PATH pick another port and browser)
 *
 * Builds the Pages variant, serves it, stores a demo rider with a plan and drives the app with a
 * fixed page clock, so the numbers on screen are the same on every run. Nothing leaves the
 * computer: requests to other hosts are blocked and the browser is muted.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';
import { build, preview } from 'vite';
import type { PlanProgress } from '../src/domain/plan';
import type { Player } from '../src/domain/player';
import type { SessionLog } from '../src/domain/session-log';
import { DEFAULT_SETTINGS, type Settings } from '../src/domain/settings';

const OUT_DIR = path.resolve('docs/images');
const BUILD_DIR = path.resolve('dist/docs-shots');
const PORT = Number(process.env.PORT ?? 5177);
/** `localhost`, because the app matches no music on an IP address (YouTube does not play there). */
const ORIGIN = `http://localhost:${PORT}/`;
/** A Thursday evening: the second ride day of the third week of the demo plan. */
const FIXED_TIME = new Date(2026, 11, 17, 18, 0);
const PLAN = 'build-form';

type Lang = 'en' | 'pl';

const SCREENS = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  phone: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  sideways: {
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
} as const;

/** mulberry32: deterministic Math.random replacement, injected before any page script runs. */
const SEEDED_RANDOM = `(() => {
  let a = 0x2f6e2b1;
  Math.random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();`;

function demoData(lang: Lang): {
  settings: Settings;
  players: Player[];
  planProgress: PlanProgress[];
  sessionLogs: SessionLog[];
} {
  const evening = (day: number, month = 11): string =>
    new Date(2026, month, day, 18, 0).toISOString();
  const rides = [
    { week: 1, slot: 'progres', workoutId: 'sweet-spot-3x8-90', at: evening(30, 10) },
    { week: 1, slot: 'freestyle', workoutId: 'five-attacks', at: evening(3) },
    { week: 2, slot: 'progres', workoutId: 'sweet-spot-3x8-91', at: evening(7) },
    { week: 2, slot: 'freestyle', workoutId: 'thirty-fifteen-2x10', at: evening(10) },
    { week: 3, slot: 'progres', workoutId: 'sweet-spot-2x12-92', at: evening(14) },
  ] as const;
  const riddenSec = 45 * 60;
  return {
    settings: {
      ...DEFAULT_SETTINGS,
      lang,
      bikeSetupDone: true,
      activePlanId: PLAN,
      experienceQuality: 'cinema',
    },
    players: [{ id: 'demo', name: 'Demo', ftp: 200, isMe: true }],
    planProgress: [
      {
        id: PLAN,
        planId: PLAN,
        startedAt: evening(30, 10),
        settings: {
          sessionMinutes: 45,
          difficulty: 0,
          layout: 'progresFreestyle',
          startWeek: 1,
          skipFirstTest: true,
          trainingDays: [0, 3],
        },
        entries: rides.map((r, i) => ({
          ...r,
          status: 'done' as const,
          riddenSec,
          logId: `demo-${i}`,
        })),
      },
    ],
    sessionLogs: rides.map((r, i) => ({
      id: `demo-${i}`,
      workoutId: r.workoutId,
      startedAt: r.at,
      endedAt: new Date(Date.parse(r.at) + riddenSec * 1000).toISOString(),
      riddenSec,
      completed: true,
      playerIds: ['demo'],
      config: { background: 'basic', hud: 'solo', playerIds: ['demo'], music: false },
    })),
  };
}

async function open(browser: Browser, screen: keyof typeof SCREENS, lang: Lang): Promise<Page> {
  const context = await browser.newContext({
    ...SCREENS[screen],
    locale: lang === 'pl' ? 'pl-PL' : 'en-US',
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  await context.route(
    (url) => url.origin !== new URL(ORIGIN).origin,
    (route) => route.abort(),
  );
  const page = await context.newPage();
  await page.clock.install({ time: FIXED_TIME });
  // World draws its scene with Math.random; a seeded PRNG keeps the pictures stable.
  await page.addInitScript(SEEDED_RANDOM);
  page.on('pageerror', (err) => console.warn('page error:', err.message));

  // The first visit creates the database; the demo data goes in and the app opens again.
  await page.goto(ORIGIN);
  await page.getByTestId('first-visit').waitFor();
  await page.evaluate(
    ({ settings, ...collections }) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('spinning-tutor');
        request.onerror = () => reject(new Error('The database did not open'));
        request.onsuccess = () => {
          const db = request.result;
          const names = Object.keys(collections) as (keyof typeof collections)[];
          const tx = db.transaction(['singletons', ...names], 'readwrite');
          tx.objectStore('singletons').put(settings, 'settings');
          for (const name of names) {
            for (const row of collections[name]) tx.objectStore(name).put(row);
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(new Error('The demo data was not stored'));
        };
      }),
    demoData(lang),
  );
  await page.reload();
  await page.getByTestId('home-today').waitFor();
  return page;
}

async function shot(page: Page, name: string): Promise<void> {
  // Let layout, fonts and CSS transitions settle.
  await page.evaluate(() => document.fonts.ready);
  await page.clock.runFor(200);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT_DIR, `${name}.jpg`), type: 'jpeg', quality: 82 });
  console.log(`docs/images/${name}.jpg`);
}

/** Goes to a screen by its address; `ready` is the test id that says it is there. */
async function goTo(page: Page, route: string, ready: string): Promise<void> {
  await page.goto(`${ORIGIN}#${route}`);
  await page.getByTestId(ready).first().waitFor();
}

/** Turns the music of the ride off: YouTube is blocked here, and its warning would be in the way. */
async function musicOff(page: Page): Promise<void> {
  await page.getByTestId('tile-sound').click();
  if (page.url().includes('exp=')) {
    await page
      .getByRole('switch', { name: /^(Music in this ride|Muzyka w tej jeździe)$/ })
      .setChecked(false);
  } else {
    await page.getByTestId('music-sheet').getByText('Off', { exact: true }).click();
  }
  await page.getByTestId('sheet-done').click();
}

/** Starts the ride on the setup screen, without music, and rides on to `second`. */
async function rideTo(page: Page, second: number): Promise<void> {
  await musicOff(page);
  // With reduced motion a coach cue stays on the screen.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByTestId('start').click();
  const ride = page.getByTestId('training-screen');
  await ride.waitFor();
  await page.locator('[data-testid="training-screen"][data-status="countdown"]').waitFor();
  await page.clock.fastForward(11_000);
  await page.locator('[data-testid="training-screen"][data-status="running"]').waitFor();
  // Half a minute at a time: a longer jump is a computer that slept, and pauses the ride.
  for (let left = second; left > 0; left -= 30) {
    await page.clock.fastForward(Math.min(left, 30) * 1000);
  }
  // A coach cue fades by a CSS animation, in real time; let the one from the last jump go.
  await page.waitForTimeout(3000);
}

/**
 * A ride on a smart trainer: test mode's simulated trainer and strap on its own demo profile. The
 * test mode mark is hidden, as a rider never sees it.
 */
async function trainerShot(browser: Browser, lang: Lang, suffix: string): Promise<void> {
  const page = await open(browser, 'desktop', lang);
  await page.evaluate(() => {
    localStorage.setItem('hypercycling.testMode', '1');
    location.hash = '#/test';
  });
  await page.reload();
  // Test mode runs ten times faster until its switch says otherwise.
  await page.getByTestId('test-mode-speed').click();
  await page.getByTestId('scenario-start-smartErg').click();
  await page.getByTestId('setup-screen').waitFor();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByTestId('start').click();
  await page.locator('[data-testid="training-screen"][data-status="countdown"]').waitFor();
  await page.clock.fastForward(11_000);
  await page.locator('[data-testid="training-screen"][data-status="running"]').waitFor();
  // Every timer runs: after a jump the ride pauses, and the simulated trainer needs its ticks.
  for (let i = 0; i < 60; i++) await page.clock.runFor(10_000);
  await page.waitForTimeout(3000);
  // Through the element's style object: the page's CSP refuses an added style sheet.
  await page.getByTestId('test-mode-badge').evaluate((el) => (el.style.display = 'none'));
  await shot(page, `ride-trainer${suffix}`);
  await page.context().close();
}

async function readme(browser: Browser, lang: Lang, suffix: string): Promise<void> {
  const page = await open(browser, 'desktop', lang);
  await shot(page, `start${suffix}`);
  await goTo(page, '/setup/class-neon-grid-45?exp=neon-grid-45', 'setup-screen');
  await rideTo(page, 2020);
  await shot(page, `ride${suffix}`);
  await page.context().close();
}

async function guide(browser: Browser): Promise<void> {
  const desktop = await open(browser, 'desktop', 'en');
  await goTo(desktop, '/setup/sweet-spot-2x10', 'setup-screen');
  await shot(desktop, 'before-ride');
  await goTo(desktop, '/experiences', 'experience-card');
  await shot(desktop, 'experience');
  await goTo(desktop, '/editor/sweet-spot-2x10', 'editor-screen');
  await desktop.getByRole('button', { name: 'Duplicate to edit' }).click();
  await desktop.locator('[data-testid="editor-screen"][data-readonly="false"]').waitFor();
  await desktop.getByRole('button', { name: 'Skip', exact: true }).click();
  await shot(desktop, 'editor');
  await desktop.context().close();

  const phone = await open(browser, 'phone', 'en');
  await shot(phone, 'start-phone');
  await goTo(phone, '/setup/sweet-spot-2x10', 'setup-screen');
  await rideTo(phone, 1000);
  await shot(phone, 'ride-phone');
  await phone.context().close();

  const sideways = await open(browser, 'sideways', 'en');
  await goTo(sideways, '/freestyle', 'workout-card');
  await shot(sideways, 'workouts-phone-sideways');
  await sideways.context().close();
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  // The static build keeps data in IndexedDB; the demo-only fixtures stay out (no VITE_E2E).
  process.env.VITE_STORAGE = 'indexeddb';
  process.env.VITE_BASE = '/';
  await build({ logLevel: 'warn', build: { outDir: BUILD_DIR, emptyOutDir: true } });
  const server = await preview({
    base: '/',
    build: { outDir: BUILD_DIR },
    preview: { host: '127.0.0.1', port: PORT, strictPort: true },
  });
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    // The Cinematic picture is too heavy for software drawing: this needs a real graphics card.
    args: ['--mute-audio', '--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle'],
  });
  try {
    await readme(browser, 'en', '');
    await readme(browser, 'pl', '-pl');
    await trainerShot(browser, 'en', '');
    await trainerShot(browser, 'pl', '-pl');
    await guide(browser);
  } finally {
    await browser.close();
    await new Promise<void>((resolve) => server.httpServer.close(() => resolve()));
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
