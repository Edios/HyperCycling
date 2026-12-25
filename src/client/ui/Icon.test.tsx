import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ModeIcon } from '../brand';
import {
  ICON_GLYPHS,
  ICON_STROKE,
  Icon,
  METRIC_ICONS,
  NAV_ICONS,
  cogPath,
  type Glyph,
  type IconName,
} from './Icon';

const NAMES = Object.keys(ICON_GLYPHS) as IconName[];

const paths = (g: Glyph): string[] => (typeof g === 'string' ? [g] : g.map((p) => p.d));

/** Every end and control point of a path (arcs: end points only), in absolute coordinates. */
function points(d: string): [number, number][] {
  const out: [number, number][] = [];
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? [];
  const ARGS: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7 };
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let cmd = '';
  let i = 0;
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i]!)) cmd = tokens[i++]!;
    const lc = cmd.toLowerCase();
    const rel = cmd === lc;
    if (lc === 'z') {
      [x, y] = [sx, sy];
      continue;
    }
    const n = ARGS[lc];
    if (n === undefined) throw new Error(`unsupported command ${cmd}`);
    const a = tokens.slice(i, i + n).map(Number);
    i += n;
    const bx = rel ? x : 0;
    const by = rel ? y : 0;
    if (lc === 'h') x = bx + a[0]!;
    else if (lc === 'v') y = by + a[0]!;
    else if (lc === 'a') [x, y] = [bx + a[5]!, by + a[6]!];
    else {
      for (let k = 0; k < n - 2; k += 2) out.push([bx + a[k]!, by + a[k + 1]!]);
      [x, y] = [bx + a[n - 2]!, by + a[n - 1]!];
    }
    out.push([x, y]);
    if (lc === 'm') {
      [sx, sy] = [x, y];
      cmd = rel ? 'l' : 'L';
    }
  }
  return out;
}

describe('icon set', () => {
  it('has the icons the redesign needs', () => {
    for (const name of [...Object.values(NAV_ICONS), ...Object.values(METRIC_ICONS)]) {
      expect(NAMES).toContain(name);
    }
    expect(METRIC_ICONS).toEqual({ power: 'bolt', cadence: 'cadence', heartRate: 'heart' });
  });

  it.each(NAMES)('%s stays inside the 24 grid with room for the stroke', (name) => {
    for (const d of paths(ICON_GLYPHS[name])) {
      for (const [px, py] of points(d)) {
        expect(px).toBeGreaterThanOrEqual(1);
        expect(px).toBeLessThanOrEqual(23);
        expect(py).toBeGreaterThanOrEqual(1);
        expect(py).toBeLessThanOrEqual(23);
      }
    }
  });

  it('draws every icon in one convention: 24 grid, 1.9 stroke, round caps, currentColor', () => {
    const { container } = render(
      <>
        {NAMES.map((n) => (
          <Icon key={n} name={n} />
        ))}
      </>,
    );
    const svgs = container.querySelectorAll('svg');
    expect(svgs).toHaveLength(NAMES.length);
    for (const svg of svgs) {
      expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
      expect(svg.getAttribute('stroke-width')).toBe(String(ICON_STROKE));
      expect(svg.getAttribute('stroke-linecap')).toBe('round');
      expect(svg.getAttribute('stroke-linejoin')).toBe('round');
      expect(svg.getAttribute('stroke')).toBe('currentColor');
      expect(svg.getAttribute('fill')).toBe('none');
    }
  });

  it('is decorative without a label and an image with one', () => {
    const { container, getByRole } = render(
      <>
        <Icon name="home" />
        <Icon name="settings" label="Ustawienia" />
      </>,
    );
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(getByRole('img', { name: 'Ustawienia' })).toBeTruthy();
  });

  it('accepts a CSS length as the size', () => {
    const { container } = render(<Icon name="bolt" size="1em" />);
    expect(container.querySelector('svg')?.getAttribute('width')).toBe('1em');
  });
});

describe('motion', () => {
  it.each([
    ['plan', 4],
    ['freestyle', 3],
    ['experience', 1],
  ] as const)('%s is the same drawing cut into %i strokes', (name, count) => {
    const { container } = render(<Icon name={name} motion />);
    const drawn = [...container.querySelectorAll('path')].map((p) => p.getAttribute('d'));
    expect(drawn).toHaveLength(count);
    expect(drawn.join('')).toBe(ICON_GLYPHS[name]);
    expect(container.querySelector('svg')).toHaveAttribute('data-motion', name);
  });

  it('keeps the bolt of the power meter bike last, where the stylesheet looks for it', () => {
    const { container } = render(<Icon name="bikePower" motion />);
    const drawn = container.querySelectorAll('path');
    expect(drawn[drawn.length - 1]?.getAttribute('d')).toBe(ICON_GLYPHS.bikePower[1].d);
  });

  it('is off by default', () => {
    const { container } = render(<Icon name="plan" />);
    expect(container.querySelectorAll('path')).toHaveLength(1);
    expect(container.querySelector('svg')).not.toHaveAttribute('data-motion');
  });
});

describe('cog', () => {
  it('has 8 blocky teeth (4 corners each) and a hub', () => {
    const d = cogPath();
    const outline = d.slice(0, d.indexOf('Z'));
    expect(outline.split('L')).toHaveLength(32);
    expect(d).toMatch(/Z.*a3\.4 3\.4/);
    expect(ICON_GLYPHS.settings).toBe(d);
  });

  it('puts the tooth tips further out than the roots', () => {
    const r = ([x, y]: [number, number]) => Math.hypot(x - 12, y - 12);
    const [root, tip1, tip2, root2] = points(cogPath()).slice(0, 4);
    expect(r(root!)).toBeCloseTo(7.9, 1);
    expect(r(tip1!)).toBeCloseTo(10.6, 1);
    expect(r(tip2!)).toBeCloseTo(10.6, 1);
    expect(r(root2!)).toBeCloseTo(7.9, 1);
  });
});

describe('cadence (chainring with crank)', () => {
  it('draws the teeth as a thick dashed ring with flat ends, then the crank', () => {
    const { container } = render(<Icon name="cadence" />);
    const [teeth, crank] = container.querySelectorAll('path');
    expect(teeth?.getAttribute('stroke-dasharray')).toBeTruthy();
    expect(teeth?.getAttribute('stroke-linecap')).toBe('butt');
    expect(Number(teeth?.getAttribute('stroke-width'))).toBeGreaterThan(ICON_STROKE);
    expect(crank?.getAttribute('stroke-dasharray')).toBeNull();
  });
});

describe('ModeIcon', () => {
  it('uses the same glyphs as the Plan, Freestyle and Experience tabs', () => {
    const glyph = (mode: 'plan' | 'free' | 'world') =>
      render(<ModeIcon mode={mode} />)
        .container.querySelector('path')
        ?.getAttribute('d');
    expect(glyph('plan')).toBe(ICON_GLYPHS.plan);
    expect(glyph('free')).toBe(ICON_GLYPHS.freestyle);
    expect(glyph('world')).toBe(ICON_GLYPHS.experience);
  });
});
