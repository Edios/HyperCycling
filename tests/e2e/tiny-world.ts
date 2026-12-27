import type { Page } from '@playwright/test';

/**
 * CI has no graphics card: the processor draws the 3D world, and a full-screen frame takes long
 * enough to starve every click and clock step of a spec. This keeps the world running (same ride
 * screen, same code paths) on a canvas a few pixels big. For specs that do not look at the picture.
 * Call before the first `goto`.
 */
export async function tinyWorld(page: Page): Promise<void> {
  await page.addInitScript(shrink);
}

/** The same for a page that is open: the picture was looked at, the rest of the ride is not. */
export async function shrinkWorld(page: Page): Promise<void> {
  await page.evaluate(shrink);
}

function shrink(): void {
  const style = new CSSStyleSheet();
  style.replaceSync(
    '[data-testid="world-canvas"] { width: 4px !important; height: 4px !important; }',
  );
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, style];
}
