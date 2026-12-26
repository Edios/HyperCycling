import type { Page } from '@playwright/test';

/**
 * Presses Escape the moment an element with this test id is put on the page: in the same task,
 * before the browser paints it. That is the fastest any rider (or Playwright) can be, so a screen
 * that binds its keys only after it shows loses this press every time, not once in a while.
 * Call it before the step that opens the screen; it fires once.
 */
export async function escapeOnShow(page: Page, testId: string): Promise<void> {
  await page.evaluate((id) => {
    const seen = new MutationObserver(() => {
      if (!document.querySelector(`[data-testid="${id}"]`)) return;
      seen.disconnect();
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
      );
    });
    seen.observe(document, { childList: true, subtree: true });
  }, testId);
}
