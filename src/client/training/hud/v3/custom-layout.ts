import { z } from 'zod';

/**
 * Own HUD layouts (redesign R15): the rider starts from Klasyczny, Kokpit or Kolumna and drags and
 * resizes the HUD blocks on a grid. Three save slots per device class (a PC and a phone in
 * landscape; a phone in portrait keeps its single fixed layout). Kept on the device only, and
 * nothing changes for a rider who never saves one: no store means the plain base layouts.
 *
 * The grid covers the HUD above the controls and the block axis, which stay where every layout
 * has them (the pause button and the axis are never moved off screen).
 */

/** Grid columns and rows of the block area. */
export const GRID_COLS = 24;
export const GRID_ROWS = 12;
export const SLOT_COUNT = 3;

export const HUD_BLOCKS = ['power', 'time', 'next', 'cadence', 'hr', 'riders', 'coach'] as const;
export type HudBlockId = (typeof HUD_BLOCKS)[number];

export type BaseLayout = 'classic' | 'cockpit' | 'column';
export const BASE_LAYOUTS: readonly BaseLayout[] = ['classic', 'cockpit', 'column'];

/** Where the layouts apply: a PC (or tablet) and a phone in landscape. */
export type DeviceClass = 'pc' | 'phone';

export interface BlockPlacement {
  id: HudBlockId;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HudLayoutSlot {
  base: BaseLayout;
  items: BlockPlacement[];
}

export interface DeviceLayouts {
  /** The slot a ride uses; null rides the chosen base layout as before. */
  active: number | null;
  slots: (HudLayoutSlot | null)[];
}

export interface HudLayoutStore {
  version: 1;
  pc: DeviceLayouts;
  phone: DeviceLayouts;
}

type Size = { w: number; h: number };

/**
 * The smallest a block may get, so its content still reads (grid units), per device class: a grid
 * row is ~25 px on a phone held sideways (844 x 390) and ~55 px on a PC (1280 x 800). Measured in
 * the editor's preview, whose stage is shorter than the ride's, with every block's fullest content
 * (a stepped block, two riders, cadence and heart rate): nothing sticks out of its cell and the
 * ring keeps at least 60 px. The clock and the ring grow with the width, so the heights hold for
 * any wider block too. Guarded by e2e (hud-layout-min.spec.ts).
 */
export const MIN_SIZES: Readonly<Record<DeviceClass, Readonly<Record<HudBlockId, Size>>>> = {
  phone: {
    power: { w: 5, h: 7 },
    time: { w: 4, h: 4 },
    next: { w: 4, h: 4 },
    cadence: { w: 3, h: 3 },
    hr: { w: 3, h: 2 },
    riders: { w: 4, h: 3 },
    coach: { w: 6, h: 2 },
  },
  pc: {
    power: { w: 5, h: 4 },
    time: { w: 4, h: 3 },
    next: { w: 4, h: 3 },
    cadence: { w: 3, h: 3 },
    hr: { w: 3, h: 2 },
    riders: { w: 4, h: 3 },
    coach: { w: 6, h: 2 },
  },
};

export function minSize(id: HudBlockId, device: DeviceClass): Size {
  return MIN_SIZES[device][id];
}

const p = (id: HudBlockId, x: number, y: number, w: number, h: number): BlockPlacement => ({
  id,
  x,
  y,
  w,
  h,
});

/**
 * The three base layouts on the grid, as close to the fixed ones as the grid allows:
 * Klasyczny 1 : 1.3 : 1 columns with the coach row under them, Kokpit 27 % wings with the coach
 * in the free middle, Kolumna a narrower right wing.
 */
const BASES: Readonly<Record<BaseLayout, readonly BlockPlacement[]>> = {
  classic: [
    p('time', 0, 0, 7, 5),
    p('riders', 0, 5, 7, 5),
    p('power', 7, 0, 10, 10),
    p('cadence', 17, 0, 7, 3),
    p('hr', 17, 3, 7, 3),
    p('next', 17, 6, 7, 4),
    p('coach', 0, 10, 24, 2),
  ],
  cockpit: [
    p('power', 0, 0, 7, 7),
    p('cadence', 0, 7, 7, 3),
    p('hr', 0, 10, 7, 2),
    p('coach', 7, 5, 10, 2),
    p('time', 17, 0, 7, 4),
    p('next', 17, 4, 7, 4),
    p('riders', 17, 8, 7, 4),
  ],
  column: [
    p('power', 0, 0, 7, 7),
    p('cadence', 0, 7, 7, 3),
    p('hr', 0, 10, 7, 2),
    p('coach', 7, 5, 12, 2),
    p('time', 19, 0, 5, 4),
    p('next', 19, 4, 5, 4),
    p('riders', 19, 8, 5, 4),
  ],
};

/** A fresh copy of a base layout's placements. */
export function baseItems(base: BaseLayout): BlockPlacement[] {
  return BASES[base].map((it) => ({ ...it }));
}

/** A slot holding a base layout as it is (the editor's start, and "Reset"). */
export function baseSlot(base: BaseLayout): HudLayoutSlot {
  return { base, items: baseItems(base) };
}

function int(n: number, fallback: number): number {
  return Number.isFinite(n) ? Math.round(n) : fallback;
}

/**
 * Keeps a block on screen: at least its minimum size on that device class, no bigger than the
 * grid, and moved back inside when it hangs over an edge.
 */
export function clampItem(item: BlockPlacement, device: DeviceClass): BlockPlacement {
  const min = minSize(item.id, device);
  const w = Math.min(GRID_COLS, Math.max(min.w, int(item.w, min.w)));
  const h = Math.min(GRID_ROWS, Math.max(min.h, int(item.h, min.h)));
  const x = Math.min(GRID_COLS - w, Math.max(0, int(item.x, 0)));
  const y = Math.min(GRID_ROWS - h, Math.max(0, int(item.y, 0)));
  return { id: item.id, x, y, w, h };
}

function overlaps(a: BlockPlacement, b: BlockPlacement): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Whether any two blocks share a cell. */
export function hasOverlap(items: readonly BlockPlacement[]): boolean {
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (overlaps(items[i]!, items[j]!)) return true;
    }
  }
  return false;
}

/**
 * A slot made safe to draw: every block once, clamped to the screen. Blocks it lacks come from its
 * base; if clamping makes blocks overlap, the base layout is used instead of a broken screen.
 */
export function normalizeSlot(slot: HudLayoutSlot, device: DeviceClass): HudLayoutSlot {
  const byId = new Map<HudBlockId, BlockPlacement>();
  for (const it of slot.items) {
    if ((HUD_BLOCKS as readonly string[]).includes(it.id) && !byId.has(it.id)) {
      byId.set(it.id, clampItem(it, device));
    }
  }
  const base = baseItems(slot.base);
  const items = HUD_BLOCKS.map((id) => byId.get(id) ?? base.find((b) => b.id === id)!);
  if (hasOverlap(items)) return baseSlot(slot.base);
  return { base: slot.base, items };
}

function emptyDevice(): DeviceLayouts {
  return { active: null, slots: Array.from({ length: SLOT_COUNT }, () => null) };
}

export function emptyStore(): HudLayoutStore {
  return { version: 1, pc: emptyDevice(), phone: emptyDevice() };
}

const placementSchema = z.object({
  id: z.string(),
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
});
const slotSchema = z.object({
  base: z.enum(['classic', 'cockpit', 'column']),
  items: z.array(placementSchema),
});
const deviceSchema = z.object({
  active: z.number().int().nullable().optional(),
  slots: z.array(slotSchema.nullable()).optional(),
});
const storeSchema = z.object({
  version: z.literal(1),
  pc: deviceSchema.optional(),
  phone: deviceSchema.optional(),
});

function readDevice(
  raw: z.infer<typeof deviceSchema> | undefined,
  device: DeviceClass,
): DeviceLayouts {
  const out = emptyDevice();
  if (!raw) return out;
  for (let i = 0; i < SLOT_COUNT; i++) {
    const s = raw.slots?.[i];
    out.slots[i] = s
      ? normalizeSlot({ base: s.base, items: s.items as BlockPlacement[] }, device)
      : null;
  }
  const a = raw.active;
  out.active = typeof a === 'number' && a >= 0 && a < SLOT_COUNT && out.slots[a] ? a : null;
  return out;
}

/**
 * Reads the stored layouts. Nothing stored, unreadable text or another shape all read as the
 * empty store (no own layout, so the ride looks as it always did).
 */
export function parseStore(raw: string | null | undefined): HudLayoutStore {
  if (!raw) return emptyStore();
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return emptyStore();
  }
  const parsed = storeSchema.safeParse(json);
  if (!parsed.success) return emptyStore();
  return {
    version: 1,
    pc: readDevice(parsed.data.pc, 'pc'),
    phone: readDevice(parsed.data.phone, 'phone'),
  };
}

function validIndex(index: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < SLOT_COUNT;
}

function withDevice(
  store: HudLayoutStore,
  device: DeviceClass,
  next: DeviceLayouts,
): HudLayoutStore {
  return { ...store, [device]: next };
}

/** Saves a slot (normalized) and makes it the one rides use on that device class. */
export function saveSlot(
  store: HudLayoutStore,
  device: DeviceClass,
  index: number,
  slot: HudLayoutSlot,
): HudLayoutStore {
  if (!validIndex(index)) return store;
  const d = store[device];
  const slots = d.slots.slice();
  slots[index] = normalizeSlot(slot, device);
  return withDevice(store, device, { active: index, slots });
}

/** Removes a slot; if rides used it, they go back to the base layouts. */
export function clearSlot(
  store: HudLayoutStore,
  device: DeviceClass,
  index: number,
): HudLayoutStore {
  if (!validIndex(index)) return store;
  const d = store[device];
  const slots = d.slots.slice();
  slots[index] = null;
  return withDevice(store, device, { active: d.active === index ? null : d.active, slots });
}

/** Chooses the slot rides use (null: the base layouts). An empty slot cannot be chosen. */
export function setActive(
  store: HudLayoutStore,
  device: DeviceClass,
  index: number | null,
): HudLayoutStore {
  const d = store[device];
  if (index !== null && (!validIndex(index) || !d.slots[index])) return store;
  return withDevice(store, device, { ...d, active: index });
}

/** The layout a ride on this device class draws, or null for the base layouts. */
export function activeSlot(
  store: HudLayoutStore,
  device: DeviceClass | null,
): HudLayoutSlot | null {
  if (!device) return null;
  const d = store[device];
  return d.active === null ? null : (d.slots[d.active] ?? null);
}

/**
 * The device class of a screen: a phone in portrait has none (its one fixed layout); a short or
 * narrow screen in landscape is a phone; anything else a PC.
 */
export function deviceClassOf(portraitPhone: boolean, phoneScreen: boolean): DeviceClass | null {
  if (portraitPhone) return null;
  return phoneScreen ? 'phone' : 'pc';
}

export const HUD_LAYOUTS_KEY = 'hypercycling.hudLayouts';

/** The stored layouts of this device (the empty store where storage is unavailable). */
export function loadHudLayouts(): HudLayoutStore {
  try {
    return parseStore(localStorage.getItem(HUD_LAYOUTS_KEY));
  } catch {
    return emptyStore();
  }
}

export function saveHudLayouts(store: HudLayoutStore): void {
  try {
    localStorage.setItem(HUD_LAYOUTS_KEY, JSON.stringify(store));
  } catch (err) {
    console.warn('Saving the HUD layouts failed', err);
  }
}
