import { expect, test } from './fixtures';
import { hudFindings, thresholds } from './hud-checks';
import { DEVICES, startRide, worstContent, type Bike } from './hud-ride';

// The new ride HUD (the default) with worst-case content, on the matrix's 9 screens, for every
// kind of bike and both languages. Unlike the old HUD it has no list of known failures: no number
// touches its ring, no text leaves its tile, nothing overlaps or is cut, and effort and cadence are
// always together in one tile. It draws every layout.

test.describe.configure({ mode: 'parallel' });

/**
 * Below the sizes of `thresholds`, on purpose, as in the approved mock-up: captions, the heart rate
 * (a tenth smaller), and three digits in a dial of a phone with the browser's bars. Where the scene
 * keeps the middle of a small screen the dials are smaller too: Focus on a tablet, and Cockpit,
 * Column and Focus on a phone held sideways (smaller again with the browser's bars).
 */
function floors(layout: string, width: number, height: number) {
  const base = { ...thresholds(width, height), captions: 14, heart: 40, threeDigits: 33 };
  if (width < height || !['cockpit', 'column', 'focus'].includes(layout)) return base;
  if (height <= 330) return { ...base, numbers: 32, heart: 23, threeDigits: 26 };
  if (height <= 500) return { ...base, numbers: 36, heart: 26, threeDigits: 29 };
  if (layout === 'focus' && width < 1280) return { ...base, numbers: 47, heart: 38 };
  return base;
}

const BIKES: Bike[] = ['knob', 'power', 'group', 'smart'];
const LAYOUTS = ['bottom', 'classic', 'cockpit', 'column', 'focus'];

for (const bike of BIKES) {
  for (const lang of ['pl', 'en'] as const) {
    test(`new HUD · ${bike} · ${lang}: one Duet tile, all text inside its circles and tiles`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
      test.setTimeout(300_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 1280, height: 800 });
      await startRide(page, info, bike, lang);

      const root = page.locator('[data-hud]');
      const controls = page.getByTestId('controls');
      const worst = worstContent(lang);
      const bad: string[] = [];
      const seen = new Map<string, string>();
      const measured = new Set<string>();
      for (const [width, height] of DEVICES) {
        await page.setViewportSize({ width, height });
        // The ride opens with Pasek na dole; the first H leaves it for the cycle of four.
        for (let i = 0; i < 5; i += 1) {
          await page.mouse.move(3 + i, 3);
          await page.waitForTimeout(80);
          const layout = (await root.getAttribute('data-layout'))!;
          const hud = (await root.getAttribute('data-hud'))!;
          seen.set(layout, hud);
          const where = `${width}x${height} ${layout}`;
          const min = floors(layout, width, height);
          if (hud === 'v4' && !measured.has(where)) {
            measured.add(where);
            // With the controls awake, then with the ride's caption back in their place.
            for (const hidden of ['false', 'true']) {
              await controls.evaluate((el, v) => el.setAttribute('data-hidden', v), hidden);
              for (const content of [worst, 'empty'] as const) {
                const state = `${content === 'empty' ? 'empty' : 'full'}, controls ${hidden === 'true' ? 'asleep' : 'awake'}`;
                for (const f of await hudFindings(page, { worst: content, min }))
                  bad.push(`${where} (${state}): ${f.check} ${f.el} ${f.value}px`);
              }
            }
            await controls.evaluate((el) => el.setAttribute('data-hidden', 'false'));
          }
          await page.keyboard.press('KeyH');
        }
      }
      expect([...new Set(bad)]).toEqual([]);
      expect(Object.fromEntries(seen)).toEqual(
        Object.fromEntries([...LAYOUTS, 'portrait'].map((layout) => [layout, 'v4'])),
      );
      expect(measured.size).toBeGreaterThanOrEqual(DEVICES.length * 3);
    });
  }
}

// The moments a ride only passes through, on sample data (`/dev/hud`): the coach's cue, the controls
// woken over it, a pause, a lost signal, a strap off the skin, and the largest group.
for (const [bike, states] of [
  ['bike=trainer', ['cue', 'soon', 'pause', 'lost', 'strap']],
  ['bike=trainer&motion=1', ['sprint']],
  ['bike=power', ['cue', 'soon']],
  ['bike=power&riders=5', ['cue']],
  ['bike=power&riders=6', ['soon']],
  ['bike=power&riders=16', ['cue', 'soon', 'pause']],
  // The first seconds of a block: the knob command is on.
  ['bike=knob&left=10000', ['normal']],
] as const)
  for (const layout of LAYOUTS)
    test(`new HUD · ${layout} · ${bike}: cue, controls and pause leave every tile whole`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
      test.setTimeout(300_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      // The reading sizes are the matrix's business; sixteen riders on a phone go below them.
      const bad: string[] = [];
      for (const state of states) {
        await page.goto(`./#/dev/hud?${bike}&layout=${layout}&state=${state}`);
        const root = page.locator('[data-hud="v4"]');
        await expect(root).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        for (const [width, height] of DEVICES) {
          await page.setViewportSize({ width, height });
          const min = { numbers: 14, captions: 11 };
          for (const hidden of ['false', 'true']) {
            await page
              .getByTestId('controls')
              .evaluate((el, v) => el.setAttribute('data-hidden', v), hidden);
            for (const f of await hudFindings(page, { worst: worstContent('pl'), min }))
              bad.push(
                `${state} ${width}x${height} (controls ${hidden === 'true' ? 'asleep' : 'awake'}): ${f.check} ${f.el} ${f.value}px`,
              );
          }
        }
      }
      expect([...new Set(bad)]).toEqual([]);
    });

// The longest cues of the Experiences (both languages) and of the coach.
const LONG_CUES = [
  'Brama! Wstajesz na trzydzieści sekund',
  'Steady legs, only resistance changes',
  'Za 10 s zmniejsz opór do 3, 105 obr./min',
];

for (const bike of ['trainer', 'power', 'power&riders=10'] as const)
  test(`new HUD · ${bike}: a long cue and the woken controls are both whole on a phone held sideways`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
    test.setTimeout(180_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const bad: string[] = [];
    for (const layout of LAYOUTS) {
      await page.goto(`./#/dev/hud?bike=${bike}&layout=${layout}&state=cue`);
      await expect(page.locator(`[data-hud="v4"][data-layout="${layout}"]`)).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      for (const [width, height] of [
        [844, 390],
        [740, 360],
        [667, 375],
        [844, 280],
      ] as const) {
        await page.setViewportSize({ width, height });
        for (const cue of LONG_CUES) {
          const found = await page.evaluate((text) => {
            document
              .querySelector('[data-testid="controls"]')!
              .setAttribute('data-hidden', 'false');
            const plate = document.querySelector<HTMLElement>('[data-testid="coach-overlay"]')!;
            plate.textContent = text;
            const range = document.createRange();
            range.selectNodeContents(plate);
            // Lines are set solid, so the font's own box is a tenth of the size taller at each end.
            const line = range.getBoundingClientRect();
            const air = parseFloat(getComputedStyle(plate).fontSize) / 10;
            const ink = new DOMRect(line.x, line.y + air, line.width, line.height - 2 * air);
            const box = plate.getBoundingClientRect();
            const out: string[] = [];
            const inside = (
              r: DOMRect,
              o: { left: number; top: number; right: number; bottom: number },
            ) =>
              r.left >= o.left - 1 &&
              r.top >= o.top - 1 &&
              r.right <= o.right + 1 &&
              r.bottom <= o.bottom + 1;
            const screen = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
            const meets = (a: DOMRect, b: DOMRect) =>
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
            if (!inside(box, screen)) out.push('the plate leaves the screen');
            if (!inside(ink, box)) out.push('the text leaves its plate');
            if (parseFloat(getComputedStyle(plate).fontSize) < 16) out.push('the text is small');
            for (const tile of document.querySelectorAll('[data-tile]:not([data-tile="group"])')) {
              const r = tile.getBoundingClientRect();
              if (r.width > 0 && meets(box, r))
                out.push(`the cue covers ${tile.getAttribute('data-tile')}`);
            }
            const buttons = [
              ...document.querySelectorAll(
                '[data-testid="controls"] button, [data-testid="erg-controls"] button',
              ),
            ]
              .map((b) => ({
                name: b.getAttribute('aria-label') ?? b.textContent,
                r: b.getBoundingClientRect(),
              }))
              .filter((b) => b.r.width > 0);
            if (buttons.length < 6) out.push(`only ${buttons.length} buttons`);
            for (const [i, { name, r }] of buttons.entries()) {
              if (!inside(r, { ...screen, left: 4, right: innerWidth - 4 }))
                out.push(`${name} leaves the screen`);
              if (meets(box, r) || meets(ink, r)) out.push(`the cue covers ${name}`);
              for (const other of buttons.slice(i + 1))
                if (meets(r, other.r)) out.push(`${name} is over ${other.name}`);
            }
            return out;
          }, cue);
          for (const f of found) bad.push(`${layout} ${width}x${height} "${cue}": ${f}`);
        }
        if (process.env.SHOTS_DIR)
          await page.screenshot({
            path: `${process.env.SHOTS_DIR}/cue-${bike.replace(/\W/g, '-')}-${layout}-${width}x${height}.png`,
          });
      }
    }
    expect(bad).toEqual([]);
  });

test('new HUD: a trainer is readable from 1.5 m on a phone held sideways', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
  const small: string[] = [];
  for (const [width, height] of [
    [844, 390],
    [667, 375],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const layout of LAYOUTS) {
      await page.goto(`./#/dev/hud?bike=trainer&layout=${layout}`);
      await expect(page.locator(`[data-hud="v4"][data-layout="${layout}"]`)).toBeVisible();
      for (const [selector, min] of [
        ['[data-testid="trainer-power"]', 46],
        ['[data-testid="rpm-value-number"]', 56],
        ['[data-testid="block-timer-value"]', 46],
        ['[data-testid="power-target"]', 28],
        ['[data-testid="cadence-target"]', 26],
        ['[data-duet] > :first-child', 20],
      ] as const) {
        const size = await page
          .locator(selector)
          .first()
          .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        if (size < min) small.push(`${width}x${height} ${layout} ${selector}: ${size}px`);
      }
    }
  }
  expect(small).toEqual([]);
});

test('new HUD: a sprint lights the Duet tile, and a command stays for eight seconds (H09, H11)', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'pages', 'runs once, on the Pages build');
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await startRide(page, info, 'knob', 'en');
  const root = page.locator('[data-hud="v4"]');
  const cue = page.getByTestId('coach-overlay');
  const left = page.getByTestId('ride-caption');
  // Until the skip is on screen: a second key pressed too early would jump over the sprint.
  const nextBlock = async (): Promise<void> => {
    const before = await left.innerText();
    await page.keyboard.press('ArrowRight');
    await page.clock.runFor(100);
    await expect(left).not.toHaveText(before);
  };
  // On to the 30 s sprint: the only block that glows.
  for (let i = 0; i < 7 && (await root.getAttribute('data-sprint')) !== 'on'; i += 1)
    await nextBlock();
  await expect(root).toHaveAttribute('data-sprint', 'on');
  await expect(page.getByTestId('sprint-light')).toHaveCount(1);
  // Then the two minutes standing, with a command of their own.
  await nextBlock();
  await expect(root).not.toHaveAttribute('data-sprint', /./);
  await expect(cue).toHaveText('Stand up and grind the hill');
  // A jump, not every frame of it: the cue lives on the ride's clock.
  await page.clock.fastForward(7_000);
  await page.clock.runFor(100);
  await expect(cue).toHaveText('Stand up and grind the hill');
  await page.clock.fastForward(1_200);
  await page.clock.runFor(100);
  await expect(cue).toHaveCount(0);
  await expect(left).toBeVisible();
});
