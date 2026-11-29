import { describe, expect, it } from 'vitest';
import {
  activeSlot,
  BASE_LAYOUTS,
  baseItems,
  baseSlot,
  clampItem,
  clearSlot,
  deviceClassOf,
  emptyStore,
  GRID_COLS,
  GRID_ROWS,
  HUD_BLOCKS,
  hasOverlap,
  MIN_SIZES,
  normalizeSlot,
  parseStore,
  saveSlot,
  setActive,
  type HudLayoutSlot,
} from './custom-layout';

const moved = (): HudLayoutSlot => {
  const s = baseSlot('classic');
  s.items = s.items.map((it) => (it.id === 'coach' ? { ...it, w: 12 } : it));
  return s;
};

describe('base layouts', () => {
  it.each(BASE_LAYOUTS)(
    '%s places every block once, on the grid, without overlap, at least its minimum on a PC and a phone',
    (base) => {
      const items = baseItems(base);
      expect(items.map((i) => i.id).sort()).toEqual([...HUD_BLOCKS].sort());
      expect(hasOverlap(items)).toBe(false);
      for (const it of items) {
        expect(clampItem(it, 'pc')).toEqual(it);
        expect(clampItem(it, 'phone')).toEqual(it);
      }
    },
  );

  it('hands out copies, so editing one never changes the base', () => {
    const a = baseItems('cockpit');
    a[0]!.x = 99;
    expect(baseItems('cockpit')[0]!.x).toBe(0);
  });
});

describe('clamp to the screen', () => {
  it('moves a block back inside the grid', () => {
    expect(clampItem({ id: 'time', x: 30, y: -3, w: 5, h: 4 }, 'pc')).toEqual({
      id: 'time',
      x: GRID_COLS - 5,
      y: 0,
      w: 5,
      h: 4,
    });
  });

  it('keeps the minimum size of the device class and never exceeds the grid', () => {
    const tiny = { id: 'power' as const, x: 0, y: 0, w: 1, h: 1 };
    expect(clampItem(tiny, 'pc')).toMatchObject(MIN_SIZES.pc.power);
    expect(clampItem(tiny, 'phone')).toMatchObject(MIN_SIZES.phone.power);
    expect(clampItem({ id: 'coach', x: 3, y: 5, w: 80, h: 40 }, 'pc')).toEqual({
      id: 'coach',
      x: 0,
      y: 0,
      w: GRID_COLS,
      h: GRID_ROWS,
    });
  });

  it('rounds fractions and replaces non-numbers', () => {
    expect(clampItem({ id: 'hr', x: 2.4, y: Number.NaN, w: 3.6, h: 2 }, 'pc')).toEqual({
      id: 'hr',
      x: 2,
      y: 0,
      w: 4,
      h: 2,
    });
  });
});

describe('normalizeSlot', () => {
  it('fills missing blocks from the base and drops unknown or repeated ones', () => {
    const s = normalizeSlot(
      {
        base: 'column',
        items: [
          { id: 'power', x: 0, y: 0, w: 7, h: 7 },
          { id: 'power', x: 10, y: 10, w: 4, h: 4 },
          { id: 'speed' as never, x: 0, y: 0, w: 2, h: 2 },
        ],
      },
      'phone',
    );
    expect(s.items).toHaveLength(HUD_BLOCKS.length);
    expect(s.items.find((i) => i.id === 'power')).toEqual({ id: 'power', x: 0, y: 0, w: 7, h: 7 });
  });

  it('falls back to the base layout when blocks overlap', () => {
    const items = baseItems('classic').map((it) => ({ ...it, x: 0, y: 0 }));
    expect(normalizeSlot({ base: 'classic', items }, 'pc')).toEqual(baseSlot('classic'));
  });

  it("a block grown to the phone's minimum that then overlaps falls back to the base", () => {
    // Fits a PC (power 5 x 4 above cadence), but the phone's ring needs 7 rows.
    const items = baseItems('cockpit').map((it) =>
      it.id === 'power' ? { ...it, w: 5, h: 4 } : it.id === 'cadence' ? { ...it, y: 4 } : it,
    );
    expect(normalizeSlot({ base: 'cockpit', items }, 'pc').items).toEqual(
      expect.arrayContaining(items),
    );
    expect(normalizeSlot({ base: 'cockpit', items }, 'phone')).toEqual(baseSlot('cockpit'));
  });

  it('a phone needs at least as much room as a PC for every block', () => {
    for (const id of HUD_BLOCKS) {
      expect(MIN_SIZES.phone[id].h, id).toBeGreaterThanOrEqual(MIN_SIZES.pc[id].h);
    }
  });
});

describe('slots', () => {
  it('saving makes the slot the active one on that device only', () => {
    const s = saveSlot(emptyStore(), 'pc', 1, moved());
    expect(s.pc.active).toBe(1);
    expect(activeSlot(s, 'pc')?.items.find((i) => i.id === 'coach')?.w).toBe(12);
    expect(activeSlot(s, 'phone')).toBeNull();
    expect(s.phone.slots).toEqual([null, null, null]);
  });

  it('keeps three independent slots', () => {
    let s = saveSlot(emptyStore(), 'phone', 0, baseSlot('cockpit'));
    s = saveSlot(s, 'phone', 2, baseSlot('column'));
    expect(s.phone.slots.map((x) => x?.base ?? null)).toEqual(['cockpit', null, 'column']);
    expect(s.phone.active).toBe(2);
    s = setActive(s, 'phone', 0);
    expect(activeSlot(s, 'phone')?.base).toBe('cockpit');
  });

  it('ignores an index out of range and an empty slot as active', () => {
    const s = saveSlot(emptyStore(), 'pc', 0, baseSlot('classic'));
    expect(saveSlot(s, 'pc', 3, baseSlot('column'))).toBe(s);
    expect(setActive(s, 'pc', 1)).toBe(s);
    expect(setActive(s, 'pc', null).pc.active).toBeNull();
  });

  it('clearing the active slot goes back to the base layouts', () => {
    let s = saveSlot(emptyStore(), 'pc', 0, baseSlot('classic'));
    s = clearSlot(s, 'pc', 0);
    expect(s.pc.slots[0]).toBeNull();
    expect(activeSlot(s, 'pc')).toBeNull();
  });

  it('reset is the base layout again', () => {
    const edited = moved();
    expect(baseSlot(edited.base)).toEqual(baseSlot('classic'));
    expect(baseSlot(edited.base)).not.toEqual(edited);
  });
});

describe('parseStore (storage migration)', () => {
  it.each([null, undefined, '', 'not json', '42', '{"version":2}', '{"pc":{}}'])(
    'reads %s as the empty store: no own layout',
    (raw) => {
      const s = parseStore(raw);
      expect(s).toEqual(emptyStore());
      expect(activeSlot(s, 'pc')).toBeNull();
      expect(activeSlot(s, 'phone')).toBeNull();
    },
  );

  it('round-trips a saved store', () => {
    const s = saveSlot(saveSlot(emptyStore(), 'pc', 2, moved()), 'phone', 0, baseSlot('column'));
    expect(parseStore(JSON.stringify(s))).toEqual(s);
  });

  it('normalizes stored blocks and drops an active slot that is empty', () => {
    const raw = JSON.stringify({
      version: 1,
      pc: {
        active: 1,
        slots: [{ base: 'column', items: [{ id: 'time', x: 50, y: 0, w: 5, h: 3 }] }],
      },
    });
    const s = parseStore(raw);
    expect(s.pc.slots[0]?.items.find((i) => i.id === 'time')?.x).toBe(GRID_COLS - 5);
    expect(s.pc.slots.length).toBe(3);
    expect(s.pc.active).toBeNull();
    expect(s.phone).toEqual(emptyStore().phone);
  });
});

describe('deviceClassOf', () => {
  it('phone portrait has none, a short or narrow landscape screen is a phone, else a PC', () => {
    expect(deviceClassOf(true, true)).toBeNull();
    expect(deviceClassOf(false, true)).toBe('phone');
    expect(deviceClassOf(false, false)).toBe('pc');
  });
});
