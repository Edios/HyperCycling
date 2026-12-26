import * as THREE from 'three';
import type { DesertRoad } from '../../../domain/desert-world';
import { hash01 } from './road-model';

/** Textures of the Desert world, all painted here (no asset files). */

type Draw = CanvasRenderingContext2D;

export function canvasTexture(w: number, h: number, draw: (g: Draw) => void): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A repeatable random number sequence 0..1. */
export function sequence(seed: number): () => number {
  let i = seed;
  return () => hash01(i++);
}

/** A texture computed pixel by pixel: `at` gets u, v in 0..1 and returns 0..1. */
function field(size: number, at: (u: number, v: number) => number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = Math.round(255 * Math.min(1, Math.max(0, at(x / size, y / size))));
      data.set([v, v, v, 255], (y * size + x) * 4);
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const TAU = Math.PI * 2;

/**
 * Wind ripples of the sand as light and shade on small slopes, so there are no drawn lines: a
 * wandering wave whose strength comes and goes. Nearly white, tinted by the material colour.
 */
export function rippleTexture(): THREE.Texture {
  const t = field(256, (u, v) => {
    const wander =
      Math.sin(u * TAU * 2 + Math.sin(v * TAU) * 1.4) * 0.7 +
      Math.sin(u * TAU * 5 + v * TAU * 2) * 0.35 +
      Math.sin(u * TAU * 3 - v * TAU * 3) * 0.3;
    const phase = v * TAU * 11 + wander * 1.5;
    // a gentle slope up the wind, a short steep one down
    const slope = Math.sin(phase + 0.6 * Math.sin(phase));
    const strength = 0.55 + 0.45 * Math.sin(u * TAU * 2 - v * TAU + 1.3) * Math.sin(v * TAU * 2);
    const grain = hash01(Math.floor(u * 256) * 7 + Math.floor(v * 256) * 1009) - 0.5;
    return 0.93 + slope * 0.05 * strength + grain * 0.045;
  });
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Soft tileable noise 0..1 (cloudy, several sizes): the stuff of dust and blowing sand. */
export function noiseTexture(size: number): THREE.Texture {
  const layer = (n: number, seed: number) => {
    const grid = Float32Array.from({ length: n * n }, (_, i) => hash01(i * 3 + seed));
    return (u: number, v: number): number => {
      const x = u * n;
      const y = v * n;
      const xi = Math.floor(x) % n;
      const yi = Math.floor(y) % n;
      const s = (q: number): number => q * q * (3 - 2 * q);
      const fx = s(x - Math.floor(x));
      const fy = s(y - Math.floor(y));
      const a = grid[yi * n + xi]!;
      const b = grid[yi * n + ((xi + 1) % n)]!;
      const c = grid[((yi + 1) % n) * n + xi]!;
      const d = grid[((yi + 1) % n) * n + ((xi + 1) % n)]!;
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    };
  };
  const layers = [4, 8, 16, 32, 64].map((n, i) => layer(n, 1000 * (i + 1)));
  const share = [0.36, 0.28, 0.18, 0.11, 0.07];
  return field(size, (u, v) => {
    let sum = 0;
    for (let i = 0; i < layers.length; i++) sum += layers[i]!(u, v) * share[i]!;
    return (sum - 0.5) * 1.7 + 0.5;
  });
}

/** Cracks between uneven plates; the pattern joins up with itself from tile to tile. */
function cracks(
  g: Draw,
  w: number,
  h: number,
  cols: number,
  rows: number,
  rnd: () => number,
  line: (g: Draw) => void,
): void {
  const jitter = Array.from({ length: rows * (cols + 4) }, () => [rnd() - 0.5, rnd() - 0.5]);
  const cw = w / cols;
  const ch = h / rows;
  const at = (r: number, c: number): [number, number] => {
    const j = jitter[(((r % rows) + rows) % rows) * (cols + 4) + c + 2]!;
    return [(c + (r & 1) * 0.5 + 0.25 + j[0]! * 0.85) * cw, (r + 0.5 + j[1]! * 0.85) * ch];
  };
  const mid = (...p: [number, number][]): [number, number] => [
    p.reduce((s, q) => s + q[0], 0) / p.length,
    p.reduce((s, q) => s + q[1], 0) / p.length,
  ];
  const crack = (a: [number, number], b: [number, number]): void => {
    line(g);
    g.beginPath();
    g.moveTo(a[0], a[1]);
    const bend = (rnd() - 0.5) * 0.28;
    g.lineTo((a[0] + b[0]) / 2 + (b[1] - a[1]) * bend, (a[1] + b[1]) / 2 - (b[0] - a[0]) * bend);
    g.lineTo(b[0], b[1]);
    g.stroke();
  };
  for (let r = -1; r <= rows; r++) {
    const off = r & 1;
    for (let c = -1; c <= cols; c++) {
      const up = mid(at(r, c), at(r, c + 1), at(r + 1, c + off));
      const down = mid(at(r, c + 1), at(r + 1, c + off), at(r + 1, c + 1 + off));
      const under = c + ((r - 1) & 1) - 1;
      crack(up, down);
      if (c + 2 + off <= cols + 1)
        crack(down, mid(at(r, c + 1), at(r, c + 2), at(r + 1, c + 1 + off)));
      if (under >= -2) crack(up, mid(at(r, c), at(r, c + 1), at(r - 1, (r & 1) === 1 ? c + 1 : c)));
    }
  }
}

/** Texture size of one road tile; along the ride it covers 1/ROAD_TILES of the period. */
const ROAD_W = 256;
const ROAD_H = 1024;

/** Road surfaces, one tile each. The edges run out into the sand, except on the built ones. */
export function roadTexture(kind: DesertRoad): THREE.Texture {
  const rnd = sequence(kind.length * 97);
  const t = canvasTexture(ROAD_W, ROAD_H, (g) => {
    const speck = (n: number, a: string, b: string): void => {
      for (let i = 0; i < n; i++) {
        g.fillStyle = rnd() > 0.5 ? a : b;
        g.fillRect(rnd() * ROAD_W, rnd() * ROAD_H, 1 + rnd() * 2, 1 + rnd() * 2);
      }
    };
    /** Fills the road with soft edges `soft` wide (share of the width). */
    const bed = (colour: string, soft: number): void => {
      const gr = g.createLinearGradient(0, 0, ROAD_W, 0);
      const clear = colour.replace(/[\d.]+\)$/, '0)');
      gr.addColorStop(0, clear);
      gr.addColorStop(soft, colour);
      gr.addColorStop(1 - soft, colour);
      gr.addColorStop(1, clear);
      g.fillStyle = gr;
      g.fillRect(0, 0, ROAD_W, ROAD_H);
    };
    /** Soft patches; `cut` takes the road away instead (sand blown over it). */
    const patch = (x: number, y: number, rx: number, ry: number, colour: string, cut = false) => {
      g.save();
      if (cut) g.globalCompositeOperation = 'destination-out';
      for (const shift of [-ROAD_H, 0, ROAD_H]) {
        g.save();
        g.translate(x, y + shift);
        g.scale(rx, ry);
        const gr = g.createRadialGradient(0, 0, 0.1, 0, 0, 1);
        gr.addColorStop(0, colour);
        gr.addColorStop(1, colour.replace(/[\d.]+\)$/, '0)'));
        g.fillStyle = gr;
        g.fillRect(-1, -1, 2, 2);
        g.restore();
      }
      g.restore();
    };
    const wave = (y: number, n: number): number => Math.sin((y / ROAD_H) * TAU * n);
    const line = (x: (y: number) => number): void => {
      g.beginPath();
      for (let y = 0; y <= ROAD_H; y += 16) g.lineTo(x(y), y);
      g.stroke();
    };
    /** Sand blown in over the edges of a hard road, tongue by tongue. */
    const buried = (n: number, reach: number): void => {
      for (let i = 0; i < n; i++) {
        const left = rnd() > 0.5;
        const rx = reach * (0.35 + rnd());
        patch(left ? 0 : ROAD_W, rnd() * ROAD_H, rx, 20 + rnd() * 70, 'rgba(0,0,0,1)', true);
      }
    };

    g.clearRect(0, 0, ROAD_W, ROAD_H);
    switch (kind) {
      case 'slabs': {
        g.fillStyle = '#6e3a2c';
        g.fillRect(14, 0, 228, ROAD_H);
        const stones = ['#c98a63', '#b8775a', '#d59c72', '#a96a50', '#c17c58'];
        for (let y = 0; y < ROAD_H; y += 64) {
          for (let x = 20; x < 236;) {
            const w = 34 + rnd() * 56;
            const j = (): number => rnd() * 9 - 4.5;
            const right = Math.min(238, x + w);
            g.fillStyle = stones[Math.floor(rnd() * stones.length)]!;
            g.beginPath();
            g.moveTo(x + j(), y + 4 + j());
            g.lineTo(right + j(), y + 4 + j());
            g.lineTo(right + j(), y + 60 + j());
            g.lineTo(x + j(), y + 60 + j());
            g.fill();
            x += w + 5;
          }
        }
        speck(1600, 'rgba(255,220,180,.16)', 'rgba(60,20,10,.16)');
        break;
      }
      case 'clay':
        bed('rgba(140,88,48,.95)', 0.12);
        for (let i = 0; i < 26; i++) {
          const shade = rnd() > 0.5 ? 'rgba(190,130,78,.35)' : 'rgba(80,42,20,.3)';
          patch(rnd() * ROAD_W, rnd() * ROAD_H, 20 + rnd() * 50, 20 + rnd() * 60, shade);
        }
        speck(2200, 'rgba(255,215,160,.16)', 'rgba(50,24,10,.2)');
        cracks(g, ROAD_W, ROAD_H, 5, 20, rnd, (q) => {
          q.strokeStyle = 'rgba(52,26,12,.85)';
          q.lineWidth = 1.5 + rnd() * 4.5;
        });
        buried(22, 60);
        break;
      case 'oldAsphalt':
        bed('rgba(78,62,68,1)', 0.05);
        speck(5200, 'rgba(190,165,160,.2)', 'rgba(25,16,22,.35)');
        for (let i = 0; i < 9; i++) {
          // a crack that wanders across the lane and gives up
          g.strokeStyle = 'rgba(24,14,20,.75)';
          g.lineWidth = 1.5 + rnd() * 2;
          let x = 30 + rnd() * 190;
          let y = 60 + rnd() * (ROAD_H - 200);
          let turn = rnd() * TAU;
          g.beginPath();
          g.moveTo(x, y);
          for (let k = 0; k < 9; k++) {
            turn += (rnd() - 0.5) * 1.5;
            x += Math.cos(turn) * 14;
            y += Math.sin(turn) * 14;
            g.lineTo(x, y);
          }
          g.stroke();
        }
        buried(26, 105);
        for (let i = 0; i < 5; i++) {
          patch(rnd() * ROAD_W, rnd() * ROAD_H, 60, 30 + rnd() * 40, 'rgba(0,0,0,.75)', true);
        }
        break;
      case 'asphalt':
        bed('rgba(66,50,60,1)', 0.05);
        speck(5200, 'rgba(180,140,150,.14)', 'rgba(10,5,12,.3)');
        g.fillStyle = 'rgba(255,205,160,.75)';
        g.fillRect(14, 0, 5, ROAD_H);
        g.fillRect(ROAD_W - 19, 0, 5, ROAD_H);
        g.fillStyle = '#ffa53c';
        for (let y = 24; y < ROAD_H; y += ROAD_H / 5) g.fillRect(ROAD_W / 2 - 5, y, 10, 104);
        buried(34, 46);
        break;
      case 'planks': {
        const woods = ['#8e5c38', '#a06a42', '#7d4f30', '#96633f', '#ab7850'];
        for (let y = 0; y < ROAD_H - 8;) {
          const h = Math.min(ROAD_H - y, 26 + rnd() * 16);
          const l = 8 + rnd() * 14;
          const r = ROAD_W - 8 - rnd() * 14;
          const tilt = (rnd() - 0.5) * 4;
          g.fillStyle = woods[Math.floor(rnd() * woods.length)]!;
          g.beginPath();
          g.moveTo(l, y + 2 + tilt);
          g.lineTo(r, y + 2 - tilt);
          g.lineTo(r, y + h - 3 - tilt);
          g.lineTo(l, y + h - 3 + tilt);
          g.fill();
          g.strokeStyle = 'rgba(50,26,12,.3)';
          g.lineWidth = 1;
          for (let k = 0; k < 3; k++) {
            const gy = y + 6 + rnd() * (h - 12);
            g.beginPath();
            g.moveTo(l + rnd() * 60, gy);
            g.lineTo(r - rnd() * 60, gy + (rnd() - 0.5) * 3);
            g.stroke();
          }
          g.fillStyle = 'rgba(40,20,10,.55)';
          for (const nx of [30, ROAD_W - 32]) g.fillRect(nx, y + h / 2 - 2, 3, 3);
          y += h;
        }
        for (let i = 0; i < 9; i++) {
          patch(
            rnd() * ROAD_W,
            rnd() * ROAD_H,
            40 + rnd() * 40,
            14 + rnd() * 24,
            'rgba(0,0,0,.6)',
            true,
          );
        }
        break;
      }
      case 'sand':
        bed('rgba(189,130,72,1)', 0.16);
        speck(3600, 'rgba(255,225,170,.2)', 'rgba(80,40,15,.18)');
        // two ruts: a soft wide hollow with a firm, uneven floor
        for (const [cx, n] of [
          [70, 3],
          [186, 2],
        ] as const) {
          for (const [w, a] of [
            [26, 0.14],
            [17, 0.2],
            [9, 0.2],
          ] as const) {
            g.strokeStyle = `rgba(105,55,22,${a})`;
            g.lineWidth = w;
            line((y) => cx + wave(y, n) * 5 + wave(y, n * 3) * 2);
          }
        }
        break;
      case 'trail':
        bed('rgba(150,100,60,.42)', 0.3);
        speck(3000, 'rgba(255,228,180,.2)', 'rgba(90,50,20,.18)');
        for (let i = 0; i < 90; i++) {
          // footprints of whoever went before, in two loose files
          const x = (i % 2 ? 98 : 160) + (rnd() - 0.5) * 46;
          const y = ((i + rnd() * 0.8) / 90) * ROAD_H;
          patch(x, y, 5 + rnd() * 3, 7 + rnd() * 4, 'rgba(88,48,20,.6)');
          patch(x + 1, y + 8, 6, 3, 'rgba(255,226,176,.4)');
        }
        break;
      case 'soft':
        bed('rgba(120,130,190,.4)', 0.42);
        speck(1800, 'rgba(220,220,255,.14)', 'rgba(20,20,40,.16)');
        break;
    }
  });
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** The glowing seam of the canyon slabs: a zigzag on a clear ground. */
export function seamTexture(): THREE.Texture {
  const rnd = sequence(911);
  const t = canvasTexture(ROAD_W, ROAD_H, (g) => {
    g.strokeStyle = '#ffd85a';
    g.lineWidth = 8;
    g.beginPath();
    for (let y = 0; y <= ROAD_H; y += 32) {
      g.lineTo(128 + (y % ROAD_H === 0 ? 0 : rnd() * 22 - 11), y);
    }
    g.stroke();
  });
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Stone grain and fine strata, shared by all rocks (their colour comes per rock). */
export function grainTexture(): THREE.Texture {
  const rnd = sequence(4242);
  const t = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#e8e8e8';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3500; i++) {
      const v = Math.floor(rnd() * 255);
      g.fillStyle = `rgba(${v},${v},${v},.2)`;
      g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 1 + rnd() * 2);
    }
    for (let y = 4; y < 256; y += 6 + rnd() * 10) {
      g.strokeStyle = `rgba(60,30,20,${0.14 + rnd() * 0.24})`;
      g.lineWidth = 1 + rnd() * 2;
      g.beginPath();
      for (let x = 0; x <= 256; x += 16) g.lineTo(x, y + (x % 256 === 0 ? 0 : rnd() * 4 - 2));
      g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  return t;
}

/** Courses of worn pyramid blocks, no two rows alike. */
export function coursesTexture(): THREE.Texture {
  const rnd = sequence(1307);
  const t = canvasTexture(512, 512, (g) => {
    g.fillStyle = '#c8965a';
    g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512;) {
      const h = Math.min(512 - y, 11 + rnd() * 10);
      for (let x = -rnd() * 30; x < 512;) {
        const w = 22 + rnd() * 34;
        const v = rnd();
        g.fillStyle = `rgb(${212 + v * 30},${164 + v * 30},${104 + v * 28})`;
        g.fillRect(x + 1, y + 1, w - 1.5 - rnd(), h - 1.5 - rnd());
        x += w;
      }
      g.fillStyle = 'rgba(110,65,30,.35)';
      g.fillRect(0, y + h - 1.5, 512, 1.5);
      y += h;
    }
    for (let i = 0; i < 40; i++) {
      // stains and worn places
      const x = rnd() * 512;
      const y = rnd() * 512;
      const r = 16 + rnd() * 60;
      const gr = g.createRadialGradient(x, y, 1, x, y, r);
      gr.addColorStop(0, rnd() > 0.5 ? 'rgba(120,70,35,.22)' : 'rgba(255,226,170,.25)');
      gr.addColorStop(1, 'rgba(160,110,60,0)');
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** A round soft glow (sun halo, fire light) or, painted dark, a soft shadow. */
export function glowTexture(stops: readonly (readonly [number, string])[]): THREE.Texture {
  return canvasTexture(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 1, 64, 64, 64);
    for (const [at, colour] of stops) gr.addColorStop(at, colour);
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  });
}
