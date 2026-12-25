/**
 * Regenerates src/client/experience/stills/<scene>.webp: one still picture per Experience scene,
 * drawn by the app's own world engine on its own chapter screen, so a still shows the same moment
 * as the live clip that fades in over it. Run it after a change to the worlds.
 *
 *   npx tsx scripts/experience-stills.ts
 *
 * Needs a graphics card: with software drawing the app shows no clips and there is nothing to save.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';

const OUT_DIR = path.resolve('src/client/experience/stills');
const BUILD_DIR = path.resolve('dist/experience-stills');
const PORT = 5179;
const ORIGIN = `http://127.0.0.1:${PORT}/`;
/** The rides that together have every scene. */
const RIDES = ['neon-grid-45', 'neon-grid-45-light', 'pustynia-52', 'pustynia-30'];
/** Square: cropped to a tall door as well as to a wide screen. */
const SIZE = 720;
const QUALITY = 0.6;
const ONLY_CLIP = `
  [data-testid='experience-stage'] > *, [data-testid='experience-stage'] ~ * { visibility: hidden !important; }
  [data-testid='experience-clip'] { visibility: visible !important; }
`;

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  process.env.VITE_STORAGE = 'indexeddb';
  process.env.VITE_BASE = '/';
  await build({ logLevel: 'warn', build: { outDir: BUILD_DIR, emptyOutDir: true } });
  const server = await preview({
    base: '/',
    build: { outDir: BUILD_DIR },
    preview: { host: '127.0.0.1', port: PORT, strictPort: true },
  });
  const args = ['--mute-audio', '--enable-gpu', '--ignore-gpu-blocklist'];
  if (process.platform === 'win32') args.push('--use-angle=d3d11');
  const browser = await chromium.launch({ args });
  const done = new Set<string>();
  try {
    const context = await browser.newContext({
      viewport: { width: SIZE, height: SIZE },
      reducedMotion: 'no-preference',
      bypassCSP: true, // for the style that hides everything but the clip
    });
    const page = await context.newPage();
    const encoder = await context.newPage();
    for (const ride of RIDES) {
      await page.goto(`${ORIGIN}?pustynia=1#/experiences/${ride}?step=chapters`);
      await page.addStyleTag({ content: ONLY_CLIP });
      await page
        .locator(`[data-testid='experience-chapters'][data-experience='${ride}']`)
        .waitFor({ state: 'attached' });
      const count = await page.locator('[aria-label] button[style*="flex-grow"]').count();
      for (let i = 0; i < count; i++) {
        // hidden by the style above, so clicked from the page
        await page.locator('[aria-label] button[style*="flex-grow"]').nth(i).dispatchEvent('click');
        await page.locator('[aria-current="step"]').nth(0).waitFor({ state: 'attached' });
        await page.waitForTimeout(150);
        const look = await page.getByTestId('experience-still').last().getAttribute('data-look');
        if (!look || done.has(look)) continue;
        await page.waitForTimeout(700);
        await page.locator('[data-testid="experience-clip"][data-shown="true"]').waitFor();
        await page.waitForTimeout(2500);
        const png = (await page.screenshot({ type: 'png' })).toString('base64');
        const webp = await encoder.evaluate(
          async ({ png, quality }) => {
            const img = new Image();
            img.src = `data:image/png;base64,${png}`;
            await img.decode();
            const canvas = document.createElement('canvas');
            canvas.width = img.width;
            canvas.height = img.height;
            canvas.getContext('2d')!.drawImage(img, 0, 0);
            return canvas.toDataURL('image/webp', quality).split(',')[1]!;
          },
          { png, quality: QUALITY },
        );
        const bytes = Buffer.from(webp, 'base64');
        writeFileSync(path.join(OUT_DIR, `${look}.webp`), bytes);
        done.add(look);
        console.log(`${look}.webp ${Math.round(bytes.length / 1024)} kB`);
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

void main();
