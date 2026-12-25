import { describe, expect, it } from 'vitest';
import { ZONE_COLORS } from '../../../brand/palette';
import {
  dialAngle,
  isBright,
  isV4Layout,
  offTarget,
  riderColumns,
  tileOpacity,
  zoneText,
} from './model';

describe('new HUD model', () => {
  it('draws Classic and the upright phone; the rest stays with HUD v3', () => {
    expect(isV4Layout('classic')).toBe(true);
    expect(isV4Layout('portrait')).toBe(true);
    for (const other of ['cockpit', 'column', 'focus', 'bottom'] as const)
      expect(isV4Layout(other)).toBe(false);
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
    expect(riderColumns(10, 'classic')).toBe(1);
  });

  it('lets less of a brighter scene through', () => {
    expect(tileOpacity('neon-tunnel')).toBeLessThan(tileOpacity('scenes'));
    expect(isBright('neon-tunnel')).toBe(false);
    expect(isBright('desert')).toBe(true);
  });
});
