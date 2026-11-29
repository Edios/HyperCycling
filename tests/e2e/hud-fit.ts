import type { Page } from '@playwright/test';
import {
  GRID_COLS,
  GRID_ROWS,
  HUD_BLOCKS,
  MIN_SIZES,
  type BlockPlacement,
  type DeviceClass,
} from '../../src/client/training/hud/v3/custom-layout';

/** Every HUD block at its minimum size for the device class, packed on the grid without overlap. */
export function packAtMinimum(device: DeviceClass): BlockPlacement[] {
  const taken: boolean[][] = Array.from({ length: GRID_ROWS }, () =>
    Array<boolean>(GRID_COLS).fill(false),
  );
  const free = (x: number, y: number, w: number, h: number): boolean => {
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) if (taken[r]![c]) return false;
    return true;
  };
  return HUD_BLOCKS.map((id) => {
    const { w, h } = MIN_SIZES[device][id];
    for (let y = 0; y + h <= GRID_ROWS; y++) {
      for (let x = 0; x + w <= GRID_COLS; x++) {
        if (!free(x, y, w, h)) continue;
        for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) taken[r]![c] = true;
        return { id, x, y, w, h };
      }
    }
    throw new Error(`no room for ${id} at its minimum`);
  });
}

/** A stored layout store with one slot, active, for the device class. */
export function storeWith(device: DeviceClass, items: BlockPlacement[]): string {
  const on = { active: 0, slots: [{ base: 'classic', items }, null, null] };
  const off = { active: null, slots: [null, null, null] };
  return JSON.stringify({
    version: 1,
    pc: device === 'pc' ? on : off,
    phone: device === 'phone' ? on : off,
  });
}

export interface CellFit {
  block: string;
  /** How far (px) the worst visible piece of content sticks out of its cell. */
  overflow: number;
  what: string;
  /** The effort ring's size (px), for the power block. */
  ring?: number;
}

/**
 * For every own-layout cell on screen: how far visible content sticks out of it. Content clipped
 * by a box of its own inside the panel does not count, nor do moving fills (a transformed track
 * slides under its bar's edge in every layout).
 */
export function cellFits(page: Page): Promise<CellFit[]> {
  return page.evaluate(() => {
    const out: CellFit[] = [];
    for (const cell of document.querySelectorAll<HTMLElement>(
      '[data-testid="hud-custom-grid"] [data-block]',
    )) {
      const c = cell.getBoundingClientRect();
      const panel = cell.firstElementChild;
      let worst = 0;
      let what = '';
      for (const el of cell.querySelectorAll<Element>('*')) {
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.transform !== 'none' || el.closest('.sr-only'))
          continue;
        const b = el.getBoundingClientRect();
        let r = { top: b.top, bottom: b.bottom, left: b.left, right: b.right };
        for (let p = el.parentElement; p && p !== panel && p !== cell; p = p.parentElement) {
          const ps = getComputedStyle(p);
          if (ps.overflowX === 'visible' && ps.overflowY === 'visible') continue;
          const q = p.getBoundingClientRect();
          r = {
            top: Math.max(r.top, q.top),
            bottom: Math.min(r.bottom, q.bottom),
            left: Math.max(r.left, q.left),
            right: Math.min(r.right, q.right),
          };
        }
        if (r.right - r.left < 2 || r.bottom - r.top < 2) continue;
        const o = Math.max(c.top - r.top, r.bottom - c.bottom, c.left - r.left, r.right - c.right);
        if (o > worst) {
          worst = o;
          what = el.getAttribute('data-testid') ?? el.tagName.toLowerCase();
        }
      }
      const fit: CellFit = { block: cell.dataset.block ?? '?', overflow: Math.round(worst), what };
      if (fit.block === 'power') {
        fit.ring = Math.round(
          Math.max(
            0,
            ...[...cell.querySelectorAll('svg')].map((s) => s.getBoundingClientRect().height),
          ),
        );
      }
      out.push(fit);
    }
    return out;
  });
}

/**
 * Whether an element is shown whole: inside every box between it and its own-layout cell that
 * clips (overflow), the cell included. Returns what cuts it, or null.
 */
export function cutBy(page: Page, testId: string): Promise<string | null> {
  return page.evaluate((testId) => {
    const el = document.querySelector(`[data-testid="${testId}"]`);
    if (!el) return 'missing';
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return 'hidden';
    const cell = el.closest('[data-block]');
    for (let p = el.parentElement; p; p = p.parentElement) {
      const ps = getComputedStyle(p);
      const clips = ps.overflowX !== 'visible' || ps.overflowY !== 'visible' || p === cell;
      if (clips) {
        const q = p.getBoundingClientRect();
        if (
          r.left < q.left - 1 ||
          r.right > q.right + 1 ||
          r.top < q.top - 1 ||
          r.bottom > q.bottom + 1
        ) {
          return `${p.className || p.tagName} (${Math.round(r.right - q.right)} px right, ${Math.round(r.bottom - q.bottom)} px down)`;
        }
      }
      if (p === cell) break;
    }
    return null;
  }, testId);
}
