import type { Page } from '@playwright/test';

/**
 * CI has no graphics card: the processor draws the 3D world, and a full-screen frame takes long
 * enough to starve every click and clock step of a spec. This keeps the world running (same ride
 * screen, same code paths) on a canvas a few pixels big. For specs that do not look at the picture.
 * Call before the first `goto`.
 */
export async function tinyWorld(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const style = new CSSStyleSheet();
    style.replaceSync(
      '[data-testid="world-canvas"] { width: 4px !important; height: 4px !important; }',
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, style];
  });
}
