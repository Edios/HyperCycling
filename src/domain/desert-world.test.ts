import { describe, expect, it } from 'vitest';
import {
  chevronsFor,
  DESERT,
  DESERT_LOOKS,
  desertAt,
  lightningAt,
  stormFor,
  STRIKE_GAP,
  VEIL_SEC,
} from './desert-world';

const CHAPTERS = [
  { startSec: 0, look: 'dawn' },
  { startSec: 100, look: 'dunes' },
  { startSec: 300, look: 'canyon' },
];

describe('desert world', () => {
  it('follows the chapters; unknown or missing looks are the dawn', () => {
    expect(desertAt(CHAPTERS, 50).look).toBe('dawn');
    expect(desertAt(CHAPTERS, 100).look).toBe('dunes');
    expect(desertAt(CHAPTERS, 1000).look).toBe('canyon');
    expect(desertAt([], 10)).toEqual({ look: 'dawn', veil: 0 });
    expect(desertAt([{ startSec: 0, look: 'mars' }], 10).look).toBe('dawn');
  });

  it('writes into a given object, so a ride allocates nothing per frame', () => {
    const out = desertAt(CHAPTERS, 50);
    expect(desertAt(CHAPTERS, 300, out)).toBe(out);
    expect(out.look).toBe('canyon');
  });

  it('veils only a change of section, smoothly and centred on it', () => {
    expect(desertAt(CHAPTERS, 0).veil).toBe(0);
    expect(desertAt(CHAPTERS, 100).veil).toBe(1);
    expect(desertAt(CHAPTERS, 100 - VEIL_SEC / 2 - 0.1).veil).toBe(0);
    expect(desertAt(CHAPTERS, 99.4).veil).toBeGreaterThan(0.1);
    expect(desertAt([CHAPTERS[0]!, { startSec: 100, look: 'dawn' }], 100).veil).toBe(0);
    for (let t = 98; t < 102; t += 1 / 60) {
      expect(
        Math.abs(desertAt(CHAPTERS, t + 1 / 60).veil - desertAt(CHAPTERS, t).veil),
      ).toBeLessThan(0.05);
    }
  });

  it('every section has a road of its own; grass everywhere, lushest in the oasis', () => {
    expect(new Set(DESERT_LOOKS.map((id) => DESERT[id].road)).size).toBe(DESERT_LOOKS.length);
    for (const id of DESERT_LOOKS) {
      expect(DESERT[id].grass.amount, id).toBeGreaterThan(0);
      if (id !== 'oasis')
        expect(DESERT.oasis.grass.amount, id).toBeGreaterThan(DESERT[id].grass.amount);
    }
  });

  it('the storm follows the effort, from a breeze to its worst', () => {
    expect(stormFor(1)).toBeCloseTo(0.3);
    expect(stormFor(3)).toBeCloseTo(0.3);
    expect(stormFor(6)).toBeGreaterThan(stormFor(5));
    expect(stormFor(8)).toBeCloseTo(1);
    expect(stormFor(10)).toBeCloseTo(1);
  });

  it('lightning is rare and never more than two flashes in a second', () => {
    const out = lightningAt(0);
    const rises: number[] = [];
    const strikes = new Set<number>();
    let before = 0;
    for (let t = 0; t < 300; t += 1 / 120) {
      const { flash, strike } = lightningAt(t, out);
      expect(flash).toBeGreaterThanOrEqual(0);
      expect(flash).toBeLessThanOrEqual(1);
      if (flash > before + 0.1) {
        rises.push(t);
        strikes.add(strike);
      }
      before = flash;
    }
    expect(strikes.size).toBeGreaterThan(30);
    for (const t of rises) expect(rises.filter((r) => r >= t && r < t + 1).length).toBeLessThan(3);
    // rises come in pairs: a flash and its echo; the next strike waits for its gap
    for (let i = 2; i < rises.length; i += 2) {
      expect(rises[i]! - rises[i - 2]!).toBeGreaterThanOrEqual(STRIKE_GAP - 0.1);
    }
  });

  it('more chevrons for a harder effort, never more than five', () => {
    expect([1, 3, 6, 7, 9, 10].map(chevronsFor)).toEqual([1, 2, 3, 4, 5, 5]);
  });
});
