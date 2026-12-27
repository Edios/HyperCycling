import { useLayoutEffect, type RefObject } from 'react';

const GAP_PX = 8;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * How far from the bottom of the screen the notes have to stand to leave the ride's buttons free;
 * null when they do not touch them where they are.
 */
export function clearBottom(
  stack: Box,
  buttons: readonly Box[],
  screenHeight: number,
): number | null {
  const real = buttons.filter((b) => b.right > b.left && b.bottom > b.top);
  const hit = real.some(
    (b) =>
      stack.left < b.right && stack.right > b.left && stack.top < b.bottom && stack.bottom > b.top,
  );
  if (!hit) return null;
  const bottom = screenHeight - Math.min(...real.map((b) => b.top)) + GAP_PX;
  // A tall note that would leave the screen at the top stays where it was.
  return bottom + (stack.bottom - stack.top) <= screenHeight ? bottom : null;
}

/**
 * Notes (toasts) stand at the bottom of the screen, where the new HUD has its controls in most
 * layouts: this lifts them above the buttons when they would cover them. Only while the buttons are
 * awake: hidden ones need no room, and a lifted note could cover live numbers. `place` is anything that
 * moves the buttons (the layout, a cue beside them, the controls waking up).
 */
export function useToastClearance(
  root: RefObject<HTMLElement | null>,
  enabled: boolean,
  place: string,
): void {
  useLayoutEffect(() => {
    const el = root.current;
    const stack = el?.querySelector<HTMLElement>('[data-testid="toast-stack"]');
    if (!el || !stack || !enabled) return;
    const measure = (): void => {
      el.style.removeProperty('--toast-bottom');
      if (stack.childElementCount === 0) return;
      const controls = el.querySelector<HTMLElement>('[data-testid="controls"]');
      if (controls?.dataset.hidden === 'true') return;
      const buttons = [
        ...el.querySelectorAll('[data-testid="controls"], [data-testid="erg-controls"]'),
      ].map((b) => b.getBoundingClientRect());
      const bottom = clearBottom(stack.getBoundingClientRect(), buttons, window.innerHeight);
      if (bottom !== null) el.style.setProperty('--toast-bottom', `${Math.round(bottom)}px`);
    };
    measure();
    const notes = new MutationObserver(measure);
    notes.observe(stack, { childList: true, subtree: true, characterData: true });
    // The controls wake up and go to sleep.
    notes.observe(el, { attributes: true, attributeFilter: ['data-hidden'], subtree: true });
    window.addEventListener('resize', measure);
    return () => {
      notes.disconnect();
      window.removeEventListener('resize', measure);
      el.style.removeProperty('--toast-bottom');
    };
  }, [root, enabled, place]);
}
