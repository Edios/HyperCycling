import type { Experience } from '../../domain/experience';
import { groupSeries, type ExperienceSeries, type SoonScenario } from './model';

/**
 * The Experience tab is a corridor of doors, one per world (redesign v3, mockup "experience").
 * The door's outline is the world's own; the same outline frames the full-screen poster and opens
 * when the rider presses "Enter".
 */
export type DoorShape = 'arch' | 'octagon' | 'round' | 'trapezoid' | 'plain';

export type Door =
  | { kind: 'world'; id: string; series: ExperienceSeries; shape: DoorShape; glow: string }
  | { kind: 'soon'; id: string; scenario: SoonScenario; shape: DoorShape };

interface WorldDoor {
  shape: DoorShape;
  /** Light spilling out of the door. */
  glow: string;
  /** Scenes shown behind the door, the first one also on the poster. */
  front: readonly string[];
  /** The dark place the door stands in on the poster. */
  outside?: string;
}

const PLAIN: WorldDoor = { shape: 'plain', glow: '#b48cff', front: [] };

const WORLD_DOORS: Partial<Record<Experience['worldTheme']['theme'], WorldDoor>> = {
  'neon-grid': {
    shape: 'octagon',
    glow: '#7fb0ff',
    front: ['overdrive', 'summit-scan', 'light-lanes'],
    outside: 'afterglow',
  },
  desert: {
    shape: 'arch',
    glow: '#ff9f78',
    front: ['canyon', 'dunes', 'sunset'],
    outside: 'night',
  },
};

export const doorOf = (e: Experience): WorldDoor => WORLD_DOORS[e.worldTheme.theme] ?? PLAIN;

const SOON_SHAPE: Record<SoonScenario['art'], DoorShape> = {
  dawn: 'round',
  storm: 'trapezoid',
  city: 'plain',
};

export const soonShape = (s: SoonScenario): DoorShape => SOON_SHAPE[s.art];

/** Every door of the tab: the worlds that can be ridden, then the ones in the making. */
export function doors(rides: readonly Experience[], soon: readonly SoonScenario[]): Door[] {
  return [
    ...groupSeries(rides).map((series): Door => {
      const { shape, glow } = doorOf(series.variants[0]!);
      return { kind: 'world', id: series.key, series, shape, glow };
    }),
    ...soon.map((s): Door => ({ kind: 'soon', id: s.id, scenario: s, shape: soonShape(s) })),
  ];
}

type Point = readonly [x: number, y: number];

function outline(shape: DoorShape): Point[] {
  switch (shape) {
    case 'arch': {
      // pointed: two arcs of a radius wider than half the door, meeting at the top
      const r = 72.5;
      const end = Math.acos((r - 50) / r);
      const left = Array.from({ length: 13 }, (_, i): Point => {
        const a = (i / 12) * end;
        return [r - r * Math.cos(a), 34 - (34 * Math.sin(a)) / Math.sin(end)];
      });
      const right = left
        .slice(0, -1)
        .reverse()
        .map(([x, y]): Point => [100 - x, y]);
      return [[0, 100], ...left, ...right, [100, 100]];
    }
    case 'octagon':
      return [
        [0, 100],
        [0, 11],
        [19, 0],
        [81, 0],
        [100, 11],
        [100, 100],
      ];
    case 'round':
      return [
        [0, 100],
        ...Array.from({ length: 25 }, (_, i): Point => {
          const a = (i / 24) * Math.PI;
          return [50 - 50 * Math.cos(a), 29 - 29 * Math.sin(a)];
        }),
        [100, 100],
      ];
    case 'trapezoid':
      return [
        [0, 100],
        [21, 0],
        [79, 0],
        [100, 100],
      ];
    default:
      return [
        [0, 100],
        [0, 0],
        [100, 0],
        [100, 100],
      ];
  }
}

const n = (v: number): string => String(Math.round(v * 100) / 100);

/** `points` of the outline in a 100 x 100 viewBox. */
export const doorPoints = (shape: DoorShape): string =>
  outline(shape)
    .map(([x, y]) => `${n(x)},${n(y)}`)
    .join(' ');

/** clip-path for an element that is exactly the door. */
export const doorClip = (shape: DoorShape): string =>
  `polygon(${outline(shape)
    .map(([x, y]) => `${n(x)}% ${n(y)}%`)
    .join(', ')})`;

/** How much the door grows when it opens: enough to leave no edge of it on any screen. */
const OPEN = 10;

/**
 * clip-path for a full-screen element that shows only what is inside the door. The door's box is
 * --dx --dy --dw --dh (CSS); `open` grows it past the screen edges, point by point, so CSS can
 * animate between the two.
 */
export function stageClip(shape: DoorShape, open: boolean): string {
  const k = open ? OPEN : 1;
  return `polygon(${outline(shape)
    .map(([x, y]) => {
      const px = (50 + (x - 50) * k) / 100;
      const py = (60 + (y - 60) * k) / 100;
      return `calc(var(--dx) + var(--dw) * ${n(px * 100)} / 100) calc(var(--dy) + var(--dh) * ${n(py * 100)} / 100)`;
    })
    .join(', ')})`;
}
