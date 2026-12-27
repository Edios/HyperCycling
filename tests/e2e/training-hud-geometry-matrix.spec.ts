import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from './fixtures';
import { hudFindings, thresholds, type Finding } from './hud-checks';
import { DEVICES, startRide, worstContent } from './hud-ride';

// About the old ride screen (HUD v3), behind the `tabliczka` switch.
test.use({ oldRideScreen: true });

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

/** Screens also measured with nothing to show (dashes and zeros). */
const EMPTY_AT = ['1280x720', '390x844'];

const BIKES = ['knob', 'group', 'smart'] as const;

const KNOWN_DIR = path.join('tests', 'e2e', 'hud-known');
/** How much worse a known failure may measure (rounding between machines). */
const SLACK_PX = 1.5;

type Known = Record<string, Record<string, number>>;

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

for (const bike of BIKES) {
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
