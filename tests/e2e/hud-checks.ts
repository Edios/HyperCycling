import type { Page } from '@playwright/test';

// The DOM checks of the ride HUD (redesign V3 plan, hud-testing.md): numbers inside their rings,
// nothing overlapping or cut, minimum font sizes, control buttons of a touch size. Everything is
// measured with worst-case content written into the live HUD: the text is replaced, measured and
// put back inside ONE evaluate, so React never renders in between.

export interface WorstContent {
  /** The longest workout title. */
  title: string;
  /** The longest knob command. */
  command: string;
}

export interface Thresholds {
  /** Smallest font of the main numbers, px. */
  numbers: number;
  /** Smallest font of every other text, px. */
  captions: number;
}

export interface Finding {
  check: 'ring' | 'overlap' | 'offscreen' | 'clipped' | 'font' | 'button' | 'missing';
  /** Stable name of the element (test id and CSS class), never its text. */
  el: string;
  /** How bad, in px: larger is worse, except for `font` and `button` (the measured size). */
  value: number;
}

/** From design.md; "to be confirmed" by a test in the room. */
export function thresholds(width: number, height: number): Thresholds {
  const short = Math.min(width, height);
  if (width >= 1280)
    return { numbers: Math.round((80 * Math.min(height, 1080)) / 1080), captions: 24 };
  if (short >= 600) return { numbers: 56, captions: 16 };
  return { numbers: 40, captions: 16 };
}

export function hudFindings(
  page: Page,
  args: { worst: WorstContent | 'empty'; min: Thresholds },
): Promise<Finding[]> {
  return page.evaluate(({ worst, min }) => {
    const TOL = 1;
    const RING_GAP = 4;
    const hud = document.querySelector<HTMLElement>('[data-hud="v3"]');
    if (!hud) return [{ check: 'missing' as const, el: 'hud', value: 0 }];
    const undo: (() => void)[] = [];

    /* ---- 1 · worst-case content ---- */
    const textNodes = (el: Element): Text[] => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const out: Text[] = [];
      while (walker.nextNode()) {
        const n = walker.currentNode as Text;
        if (n.data.trim()) out.push(n);
      }
      return out;
    };
    const write = (node: Text, value: string): void => {
      const old = node.data;
      node.data = value;
      undo.push(() => (node.data = old));
    };
    const set = (selector: string, value: string): void => {
      for (const el of hud.querySelectorAll<HTMLElement>(selector)) {
        const [first, ...rest] = textNodes(el);
        if (!first) continue;
        write(first, value);
        for (const n of rest) write(n, '');
      }
    };
    const digits = (selector: string, value: string): void => {
      for (const el of hud.querySelectorAll(selector))
        for (const n of textNodes(el)) write(n, n.data.replace(/\d+/g, value));
    };
    const clock = (value: string): void => {
      for (const el of hud.querySelectorAll<HTMLElement>('[data-testid="block-timer-value"]')) {
        const old = el.style.getPropertyValue('--len');
        el.style.setProperty('--len', String(value.length));
        undo.push(() => el.style.setProperty('--len', old));
      }
      set('[data-testid="block-timer-value"]', value);
    };
    const empty = worst === 'empty';
    set('[data-testid="trainer-power"]', empty ? '—' : '999');
    set('[data-testid="effort-value-number"]', empty ? '0' : '10');
    set('[data-testid="rpm-value-number"]', empty ? '—' : '188');
    set('[data-testid="live-hr"]', empty ? '—' : '220');
    set('[data-testid="live-power"]', empty ? '—' : '999');
    set('[data-testid="players-list"] li b', empty ? '— W' : '999 W');
    clock(empty ? '0:00' : '188:88');
    if (worst !== 'empty') {
      set('[data-testid="resistance-command"]', worst.command);
      set('[data-testid="timeline"] b', worst.title);
      set('[data-testid="next-rpm"]', '188');
      set('[data-testid="next-duration"]', '188:88');
      digits('[data-testid="block-counter"]', '88');
      digits('[data-testid="effort-name"]', '999');
      digits('[data-testid="erg-target"]', '999');
      digits('[data-testid="power-axis"]', '999');
      digits('[data-testid="rpm-value"] [class*="_rbl_"]', '188');
    }

    /* ---- 2 · what is on screen ---- */
    interface Box {
      left: number;
      top: number;
      right: number;
      bottom: number;
    }
    interface Item {
      el: Element;
      name: string;
      ink: Box;
    }
    const nameOf = (el: Element): string => {
      const id = el.closest('[data-testid]')?.getAttribute('data-testid') ?? 'hud';
      const cls = (el.getAttribute('class') ?? '').split(' ')[0] ?? '';
      const stem = /^_(.+?)_[a-z0-9]+_\d+$/i.exec(cls)?.[1] ?? cls;
      return `${id}/${stem || el.tagName.toLowerCase()}`;
    };
    const shown = (el: Element): boolean => {
      if (el.closest('.sr-only, [data-hidden="true"]')) return false;
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0)
          return false;
      }
      return true;
    };
    const ctx = document.createElement('canvas').getContext('2d')!;
    /** The glyphs' own box: the line box's sides, the ink's top and bottom around the baseline. */
    const inkOf = (node: Text, el: Element): Box[] => {
      const cs = getComputedStyle(el);
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const text = node.data.trim();
      const m = ctx.measureText(cs.textTransform === 'uppercase' ? text.toUpperCase() : text);
      const range = document.createRange();
      range.selectNodeContents(node);
      return [...range.getClientRects()]
        .filter((r) => r.width > 0.5 && r.height > 0.5)
        .map((r) => {
          const scale = r.height / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent);
          const base = r.top + m.fontBoundingBoxAscent * scale;
          return {
            left: r.left,
            right: r.right,
            top: base - m.actualBoundingBoxAscent * scale,
            bottom: base + m.actualBoundingBoxDescent * scale,
          };
        });
    };

    const out: Finding[] = [];
    const add = (check: Finding['check'], el: string, value: number): void => {
      out.push({ check, el, value: Math.round(value * 10) / 10 });
    };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const items: Item[] = [];
    const NUMBERS = [
      'trainer-power',
      'effort-value-number',
      'rpm-value-number',
      'block-timer-value',
      'live-hr',
      'live-power',
    ]
      .map((id) => `[data-testid="${id}"]`)
      .join(',');

    for (const node of textNodes(hud)) {
      const el = node.parentElement!;
      if (el.closest('[data-testid="controls"]') || !shown(el)) continue;
      const boxes = inkOf(node, el);
      if (boxes.length === 0) continue;
      const name = nameOf(el);
      for (const ink of boxes) items.push({ el, name, ink });
      const size = parseFloat(getComputedStyle(el).fontSize);
      const floor = el.closest(NUMBERS) && /\d|—/.test(node.data) ? min.numbers : min.captions;
      // The unit beside a number is a caption even inside the number's element.
      if (size < floor - 0.5) add('font', name, size);
    }
    for (const svg of hud.querySelectorAll('svg')) {
      if (svg.closest('button, [data-testid="controls"]') || !shown(svg)) continue;
      // The rings' own drawings are the frame the numbers are checked against.
      if (svg.closest('[data-testid="effort-ring"], [data-testid="cadence-ring"]')) continue;
      const r = svg.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      items.push({ el: svg, name: `${nameOf(svg.parentElement!)}:icon`, ink: r });
    }

    /* ---- 3 · numbers inside their rings ---- */
    for (const ring of hud.querySelectorAll<HTMLElement>(
      '[data-testid="effort-ring"], [data-testid="cadence-ring"]',
    )) {
      if (!shown(ring)) continue;
      const svg = ring.querySelector('svg')!;
      const box = svg.getBoundingClientRect();
      if (box.width < 1) continue;
      const scale = box.width / 100;
      // The inner circle, read from the drawing: the point of the arc nearest to the centre.
      let inner = 50;
      for (const shape of svg.querySelectorAll<SVGGeometryElement>('path, circle')) {
        const half = parseFloat(getComputedStyle(shape).strokeWidth) / 2 || 0;
        const length = shape.getTotalLength();
        for (let i = 0; i <= 80; i += 1) {
          const p = shape.getPointAtLength((length * i) / 80);
          inner = Math.min(inner, Math.hypot(p.x - 50, p.y - 50) - half);
        }
      }
      const cx = box.left + box.width / 2;
      const cy = box.top + box.height / 2;
      const limit = inner * scale - RING_GAP;
      // The next block draws its number over the quiet ring, as a sibling of it.
      const scope = ring.dataset.quiet ? ring.parentElement! : ring;
      let found = false;
      for (const item of items) {
        if (!scope.contains(item.el) || item.el instanceof SVGElement) continue;
        found = true;
        const { left, right, top, bottom } = item.ink;
        const reach = Math.max(
          ...[left, right].flatMap((x) => [top, bottom].map((y) => Math.hypot(x - cx, y - cy))),
        );
        if (reach > limit + 0.5) add('ring', item.name, reach - limit);
      }
      if (!found) add('missing', nameOf(ring), 0);
    }

    /* ---- 4 · clipping, the screen's edges, overlap ---- */
    // What is left of each box after the ancestors that cut it (hidden or scrolling): a row
    // scrolled out of the riders list is reported as clipped, and overlaps nothing.
    const visible: Item[] = [];
    for (const item of items) {
      const { el, name, ink } = item;
      const off = Math.max(-ink.left, -ink.top, ink.right - vw, ink.bottom - vh);
      if (off > TOL) add('offscreen', name, off);
      // Names and titles may end with an ellipsis; nothing else may be cut.
      const ellipsis = el.matches('[class*="_rdName_"], [data-testid="timeline"] b');
      const seen = { left: ink.left, top: ink.top, right: ink.right, bottom: ink.bottom };
      let cut = 0;
      for (let e: Element | null = el; e && e !== hud.parentElement; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
        const r = e.getBoundingClientRect();
        const x = ellipsis ? 0 : Math.max(r.left - seen.left, seen.right - r.right);
        const y = Math.max(r.top - seen.top, seen.bottom - r.bottom);
        cut = Math.max(cut, x, y);
        seen.left = Math.max(seen.left, r.left);
        seen.top = Math.max(seen.top, r.top);
        seen.right = Math.min(seen.right, r.right);
        seen.bottom = Math.min(seen.bottom, r.bottom);
      }
      if (cut > TOL) add('clipped', name, cut);
      if (seen.right > seen.left && seen.bottom > seen.top) visible.push({ el, name, ink: seen });
    }
    for (let i = 0; i < visible.length; i += 1) {
      for (let j = i + 1; j < visible.length; j += 1) {
        const a = visible[i]!;
        const b = visible[j]!;
        if (a.el === b.el) continue;
        const x = Math.min(a.ink.right, b.ink.right) - Math.max(a.ink.left, b.ink.left);
        const y = Math.min(a.ink.bottom, b.ink.bottom) - Math.max(a.ink.top, b.ink.top);
        if (x > TOL && y > TOL) add('overlap', [a.name, b.name].sort().join(' + '), Math.min(x, y));
      }
    }

    /* ---- 5 · controls: a touch size, not over the data ---- */
    for (const b of document.querySelectorAll<HTMLElement>('[data-testid="controls"] button')) {
      if (!shown(b)) continue;
      const r = b.getBoundingClientRect();
      if (r.width === 0) continue;
      const label = `controls/${b.getAttribute('aria-label') ?? b.dataset.testid ?? 'button'}`;
      if (Math.min(r.width, r.height) < 48 - 0.5) add('button', label, Math.min(r.width, r.height));
      for (const { ink, name } of visible) {
        const x = Math.min(r.right, ink.right) - Math.max(r.left, ink.left);
        const y = Math.min(r.bottom, ink.bottom) - Math.max(r.top, ink.top);
        if (x > TOL && y > TOL) add('overlap', `controls + ${name}`, Math.min(x, y));
      }
    }

    for (const restore of undo.reverse()) restore();
    return out;
  }, args);
}
