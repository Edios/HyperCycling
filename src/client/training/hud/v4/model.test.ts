import { describe, expect, it } from 'vitest';
import { ZONE_COLORS } from '../../../brand/palette';
import {
  dialAngle,
  inkShift,
  isBright,
  offTarget,
  riderColumns,
  riderLabels,
  tileOpacity,
  v4LayoutFor,
  zoneText,
} from './model';

describe('new HUD model', () => {
  it('draws every layout; upright the wide ones become the upright board', () => {
    for (const kind of ['classic', 'cockpit', 'column', 'focus', 'bottom'] as const)
      expect(v4LayoutFor(kind, false)).toBe(kind);
    for (const kind of ['classic', 'cockpit', 'column'] as const)
      expect(v4LayoutFor(kind, true)).toBe('portrait');
    expect(v4LayoutFor('focus', true)).toBe('focus');
    expect(v4LayoutFor('bottom', true)).toBe('bottom');
  });

  it('keeps the target cadence at 12 o’clock and stops the needle at the end of the scale', () => {
    expect(dialAngle(90, 90)).toBe(-90);
    expect(dialAngle(115, 90)).toBe(45);
    expect(dialAngle(65, 90)).toBe(-225);
    expect(dialAngle(180, 90)).toBe(45);
    expect(dialAngle(0, 90)).toBe(-225);
  });

  it('says which side of the band a reading is on', () => {
    const band = { low: 85, high: 95 };
    expect(offTarget(85, band)).toBeNull();
    expect(offTarget(84, band)).toBe('low');
    expect(offTarget(96, band)).toBe('high');
    expect(offTarget(null, band)).toBeNull();
    expect(offTarget(120, undefined)).toBeNull();
  });

  it('lightens only the zone colours that are too dark as text', () => {
    const changed = Object.values(ZONE_COLORS).filter((c) => zoneText(c) !== c);
    expect([...new Set(changed.map((c) => c.toLowerCase()))].sort()).toEqual([
      '#2f6bff',
      '#ff4d4d',
    ]);
  });

  it('puts the fourth rider of an upright phone in a second column', () => {
    expect(riderColumns(3, 'portrait')).toBe(1);
    expect(riderColumns(4, 'portrait')).toBe(2);
  });

  it('keeps one ladder of names up to five, then a grid', () => {
    for (const layout of ['classic', 'column'] as const)
      expect([2, 5, 6, 10, 16].map((n) => riderColumns(n, layout))).toEqual([1, 1, 2, 2, 2]);
  });

  it('lists the riders of Focus and Pasek in one row up to five, then two, three for sixteen', () => {
    const rows = (n: number) => Math.ceil(n / riderColumns(n, 'bottom'));
    expect([2, 5, 6, 10, 16].map(rows)).toEqual([1, 1, 2, 2, 3]);
    expect(riderColumns(10, 'bottom', true)).toBe(2);
  });

  it('lets less of a brighter scene through', () => {
    expect(tileOpacity('neon-tunnel')).toBeLessThan(tileOpacity('scenes'));
    expect(isBright('neon-tunnel')).toBe(false);
    expect(isBright('desert')).toBe(true);
  });

  it('shortens long names only in a big group, and never two to the same', () => {
    const few = ['Aleksandra Kowalska', 'Ola'];
    expect(riderLabels(few)).toEqual(few);
    const rest = Array.from({ length: 9 }, (_, i) => `R${i}`);
    expect(riderLabels([...few, ...rest]).slice(0, 2)).toEqual(['Aleksandra K.', 'Ola']);
    expect(riderLabels(['Anna-Maria Nowak', 'Maksymilian 12', ...rest]).slice(0, 2)).toEqual([
      'Anna M. N.',
      'Maksymilian 12',
    ]);
    const twins = ['Aleksandra Kowalska', 'Aleksandra Król'];
    expect(riderLabels([...twins, ...rest]).slice(0, 2)).toEqual(twins);
  });
});

describe('inkShift', () => {
  it('moves every number left by the slant, more where its end digits lean right', () => {
    expect(inkShift('0')).toBeCloseTo(0.0875);
    expect(inkShift('10')).toBeGreaterThan(inkShift('88'));
    expect(inkShift('188')).toBeGreaterThan(inkShift('99'));
    expect(inkShift('—')).toBeLessThan(inkShift('0'));
  });
});
