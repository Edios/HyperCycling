import * as THREE from 'three';
import type { DesertLook, DesertLookId } from '../../../domain/desert-world';
import { sequence } from './desert-textures';

/**
 * Solid things of the Desert world, all built from numbers: rocks, pyramids, the canyon arch, the
 * horizon, and the landmarks. A landmark is one mesh with its colours in the vertices, so a palm
 * grove or a ruin is one draw call; each section has a few and no two are the same.
 */

type Rnd = () => number;
type V3 = readonly [number, number, number];

/** Collects triangles with colours; parts are placed as they are added. */
class Shape {
  private readonly pos: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly uv: number[] = [];

  add(geo: THREE.BufferGeometry, m: THREE.Matrix4, tone: THREE.Color): void {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const c = g.getAttribute('color') as THREE.BufferAttribute | undefined;
    const t = g.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.normal.push(v.x, v.y, v.z);
      const k = c ? [c.getX(i), c.getY(i), c.getZ(i)] : [1, 1, 1];
      this.color.push(tone.r * k[0]!, tone.g * k[1]!, tone.b * k[2]!);
      // rocks bring the place of their grain; plain parts take one quiet spot of it
      if (c && t) this.uv.push(t.getX(i), t.getY(i));
      else this.uv.push(0.01, 0.01);
    }
    if (g !== geo) g.dispose();
    geo.dispose();
  }

  /** One flat triangle, seen from both sides. */
  tri(a: V3, b: V3, c: V3, tone: THREE.Color, tip = tone): void {
    const u = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const w = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const n = u.cross(w).normalize();
    // the front is always the side that looks up
    if (n.y < 0) this.pos.push(...b, ...a, ...c);
    else this.pos.push(...a, ...b, ...c);
    if (n.y < 0) n.negate();
    for (let i = 0; i < 3; i++) {
      this.normal.push(n.x, n.y, n.z);
      const q = i === 2 ? tip : tone;
      this.color.push(q.r, q.g, q.b);
      this.uv.push(0.01, 0.01);
    }
  }

  build(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return geo;
  }
}

const at = (
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = sx,
  sz = sx,
  turn = 0,
  tiltX = 0,
  tiltZ = 0,
): THREE.Matrix4 =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, turn, tiltZ, 'YXZ')),
    new THREE.Vector3(sx, sy, sz),
  );

/** Normals between flat and smooth: neither blocky nor melted. Meant for shapes without an index. */
function softNormals(geo: THREE.BufferGeometry, smooth: number): void {
  geo.computeVertexNormals();
  const p = geo.getAttribute('position');
  const n = geo.getAttribute('normal');
  const sums = new Map<string, THREE.Vector3>();
  const key = (i: number): string =>
    `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
  const keys = Array.from({ length: p.count }, (_, i) => key(i));
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(n, i);
    const s = sums.get(keys[i]!);
    if (s) s.add(v);
    else sums.set(keys[i]!, v.clone());
  }
  for (const s of sums.values()) s.normalize();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(n, i).lerp(sums.get(keys[i]!)!, smooth).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
}

/**
 * One rock: a ball pushed about by waves and cut into layers of uneven thickness and reach, the
 * harder ones standing out as ledges. `layers` = how many over its height; the colours are light and
 * dark bands, tinted by whoever places the rock.
 */
export function rockGeometry(seed: number, detail: number, layers = 7): THREE.BufferGeometry {
  const rnd = sequence(seed * 131 + 7);
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.getAttribute('position');
  const [a, b, c, d] = [rnd() * 6, rnd() * 6, rnd() * 6, 1.3 + rnd() * 1.4];
  const reach = Array.from({ length: layers + 4 }, () => rnd());
  const shade = Array.from({ length: layers + 4 }, () => 0.5 + rnd() * 0.55);
  // each layer has its own thickness
  const edge = Array.from({ length: layers + 4 }, (_, i) => i + (rnd() - 0.5) * 0.6);
  const v = new THREE.Vector3();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // squarer than a ball: a fairly flat top and steep sides
    const square = Math.pow(v.x ** 4 + v.y ** 4 + v.z ** 4, -0.25);
    v.multiplyScalar(1 + (square - 1) * 0.75);
    // clefts from top to bottom split the sides into buttresses
    const around = Math.atan2(v.z, v.x);
    const cleft = Math.pow(
      Math.abs(Math.sin(around * 1.5 + a + Math.sin(v.y * 2 + b) * 0.35)),
      0.35,
    );
    const big =
      Math.sin(v.x * d + a) * Math.sin(v.y * 1.7 + b) * Math.cos(v.z * d + c) * 0.34 +
      Math.sin(v.x * 3.7 + v.z * 2.9 + b) * Math.sin(v.y * 2.3 + a) * 0.13;
    const small = Math.sin(v.x * 9 + c) * Math.sin(v.z * 8 + a) * Math.sin(v.y * 6 + b) * 0.05;
    const dip = Math.sin(v.x * 1.6 + a) * 0.35 + Math.sin(v.z * 2.1 + c) * 0.25;
    const h = ((v.y + 1) / 2) * layers + dip + 1;
    let k = 0;
    while (k < layers + 2 && h > edge[k + 1]!) k++;
    const within = Math.min(1, Math.max(0, (h - edge[k]!) / (edge[k + 1]! - edge[k]!)));
    // the top of a layer is worn back, the foot of the next one starts at its own reach
    const next = reach[k + 1]!;
    const blend = Math.max(0, (within - 0.72) / 0.28);
    const ledge = (reach[k]! + (next - reach[k]!) * blend * blend - 0.5) * 0.42;
    const r = (1 + big + small + ledge) * (0.8 + 0.2 * cleft);
    pos.setXYZ(i, v.x * r, v.y * (1 + big * 0.7), v.z * r);
    const crevice = within > 0.86 || within < 0.05 ? 0.72 : 1;
    const band = shade[k]! * crevice * (0.72 + 0.28 * cleft);
    colors.set([band, band, band], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  softNormals(geo, 0.5);
  return geo;
}

/** A pyramid 1 high standing on y = 0: whole with a pale cap, stepped, or with a broken top. */
export function pyramidGeometry(kind: 0 | 1 | 2): THREE.BufferGeometry {
  const rnd = sequence(5200 + kind * 41);
  const half = [0.62, 0.7, 0.58][kind]!;
  const rows = [14, 7, 14][kind]!;
  const pos: number[] = [];
  const uv: number[] = [];
  const color: number[] = [];
  const top = kind === 2 ? 0.72 : 1;
  const corner = (s: number, r: number): [number, number] => {
    const q = [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ][s % 4]!;
    return [q[0]! * r, q[1]! * r];
  };
  const wear = Array.from({ length: rows + 1 }, () =>
    Array.from({ length: 4 }, () => (rnd() - 0.5) * (kind === 0 ? 0.008 : 0.022)),
  );
  const quad = (p: number[][], t: number[][], shade: number): void => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      pos.push(...p[i]!);
      uv.push(...t[i]!);
      color.push(shade, shade, shade);
    }
  };
  for (let i = 0; i < rows; i++) {
    const y0 = (i / rows) * top;
    const y1 = ((i + 1) / rows) * top;
    const r0 = half * (1 - y0);
    // steps go straight up and then in; a smooth side leans all the way
    const r1 = kind === 1 ? r0 * 0.985 : half * (1 - y1);
    const inner = half * (1 - y1);
    const cap = kind === 0 && i >= rows - 3 ? 1.22 : 1;
    for (let s = 0; s < 4; s++) {
      const [ax, az] = corner(s, r0 + wear[i]![s]!);
      const [bx, bz] = corner(s + 1, r0 + wear[i]![(s + 1) % 4]!);
      const [cx, cz] = corner(s + 1, r1 + (kind === 1 ? wear[i] : wear[i + 1])![(s + 1) % 4]!);
      const [dx, dz] = corner(s, r1 + (kind === 1 ? wear[i] : wear[i + 1])![s]!);
      quad(
        [
          [ax, y0, az],
          [bx, y0, bz],
          [cx, y1, cz],
          [dx, y1, dz],
        ],
        [
          [0.5 - r0 / half / 2, y0],
          [0.5 + r0 / half / 2, y0],
          [0.5 + r1 / half / 2, y1],
          [0.5 - r1 / half / 2, y1],
        ],
        cap * (0.9 + rnd() * 0.1),
      );
      if (kind === 1 || (kind === 2 && i === rows - 1)) {
        const [ex, ez] = corner(s + 1, kind === 2 ? 0 : inner);
        const [fx, fz] = corner(s, kind === 2 ? 0 : inner);
        const sink = kind === 2 ? 0.05 : 0;
        quad(
          [
            [dx, y1, dz],
            [cx, y1, cz],
            [ex, y1 - sink, ez],
            [fx, y1 - sink, fz],
          ],
          [
            [0, y1],
            [0.2, y1],
            [0.2, y1 + 0.02],
            [0, y1 + 0.02],
          ],
          1.12,
        );
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geo.computeVertexNormals();
  return geo;
}

/** The canyon arch: a worn rib of layered rock, thick at the feet and uneven all along. */
export function archGeometry(high: boolean): THREE.BufferGeometry {
  const geo = new THREE.TorusGeometry(
    9.6,
    1.6,
    high ? 14 : 9,
    high ? 64 : 34,
    Math.PI,
  ).toNonIndexed();
  const p = geo.getAttribute('position');
  const color = new Float32Array(p.count * 3);
  const tone = new THREE.Color(0xc8623a);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const turn = Math.atan2(y, x);
    const cx = Math.cos(turn) * 9.6;
    const cy = Math.sin(turn) * 9.6;
    // thick feet, a thinner crown that is not in the middle
    const thick =
      0.72 + 0.95 * Math.pow(Math.abs(Math.cos(turn + 0.12)), 2.2) + 0.13 * Math.sin(turn * 7 + 1);
    const layer = y * 1.15 + Math.sin(x * 0.5) * 0.5;
    const step = Math.sin(Math.floor(layer) * 12.9) * 0.5 + 0.5;
    const rough = 1 + (step - 0.5) * 0.36 + Math.sin(x * 2.3 + z * 2) * Math.sin(y * 1.9) * 0.14;
    p.setXYZ(
      i,
      cx + (x - cx) * thick * rough,
      cy * (1 + 0.05 * Math.sin(turn * 3)) + (y - cy) * thick * (1 + (rough - 1) * 0.4),
      z * thick * rough * 1.35,
    );
    const shade = 0.62 + 0.42 * step;
    color.set([tone.r * shade, tone.g * shade, tone.b * shade], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  softNormals(geo, 0.7);
  return geo;
}

// ---- landmarks ----

const C = (hex: number): THREE.Color => new THREE.Color(hex);

function rock(
  s: Shape,
  seed: number,
  hi: boolean,
  m: THREE.Matrix4,
  tone: number,
  layers = 7,
): void {
  s.add(rockGeometry(seed, hi ? 7 : 4, layers), m, C(tone));
}

/** Broken bits around the foot of something bigger. */
function debris(s: Shape, rnd: Rnd, n: number, reach: number, tone: number): void {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const r = reach * (0.55 + rnd() * 0.7);
    const k = 0.16 + rnd() * rnd() * 0.75;
    s.add(
      rockGeometry(70 + Math.floor(rnd() * 90), k > 0.45 ? 3 : 2, 3),
      at(Math.cos(a) * r, k * 0.15, Math.sin(a) * r, k * 1.25, k * 0.75, k, rnd() * 6),
      C(tone).multiplyScalar(0.85 + rnd() * 0.3),
    );
  }
}

/** A limb from one point to another, thinner at the end. */
function limb(
  s: Shape,
  from: V3,
  to: V3,
  r0: number,
  r1: number,
  tone: THREE.Color,
  sides = 6,
): void {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const len = a.distanceTo(b);
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    b.clone().sub(a).normalize(),
  );
  const m = new THREE.Matrix4().compose(a.lerp(b, 0.5), q, new THREE.Vector3(1, 1, 1));
  s.add(new THREE.CylinderGeometry(r1, r0, len, sides, 1, true), m, tone);
}

/** Bare branches, forking until they are twigs. */
function branches(
  s: Shape,
  rnd: Rnd,
  from: V3,
  dir: THREE.Vector3,
  len: number,
  r: number,
  left: number,
  tone: THREE.Color,
  ends?: V3[],
): void {
  let p: V3 = from;
  const d = dir.clone().normalize();
  // two bent pieces: no branch is straight
  for (let i = 0; i < 2; i++) {
    d.add(new THREE.Vector3((rnd() - 0.5) * 0.5, 0.05, (rnd() - 0.5) * 0.5)).normalize();
    const to: V3 = [p[0] + (d.x * len) / 2, p[1] + (d.y * len) / 2, p[2] + (d.z * len) / 2];
    limb(s, p, to, r * (1 - i * 0.2), r * (0.8 - i * 0.18), tone, left > 1 ? 6 : 4);
    p = to;
  }
  if (left === 0) {
    ends?.push(p);
    return;
  }
  const n = 2 + (rnd() > 0.6 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const a = ((i + rnd() * 0.6) / n) * Math.PI * 2;
    const out = new THREE.Vector3(Math.cos(a) * 0.85, 0.35 + rnd() * 0.5, Math.sin(a) * 0.85);
    const next = d.clone().multiplyScalar(0.7).add(out);
    branches(s, rnd, p, next, len * (0.62 + rnd() * 0.2), r * 0.6, left - 1, tone, ends);
  }
}

function palm(s: Shape, rnd: Rnd, x: number, z: number, h: number): void {
  const lean = rnd() * Math.PI * 2;
  const far = h * (0.1 + rnd() * 0.22);
  const steps = 7;
  const spot = (t: number): V3 => [
    x + Math.cos(lean) * far * t * t,
    h * t - 0.3,
    z + Math.sin(lean) * far * t * t,
  ];
  for (let i = 0; i < steps; i++) {
    const r = 0.3 * (h / 8) * (1.15 - 0.55 * (i / steps));
    // a ring of old leaf stumps at every piece
    limb(s, spot(i / steps), spot((i + 1) / steps), r, r * 1.16, C(i % 2 ? 0x7a5636 : 0x694628), 7);
  }
  const top = spot(1);
  const fronds = 11;
  for (let i = 0; i < fronds; i++) {
    const a = ((i + rnd() * 0.7) / fronds) * Math.PI * 2;
    const rise = 0.75 - (i % 3) * 0.42 + rnd() * 0.15;
    const len = h * (0.36 + rnd() * 0.12);
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const rib = (t: number): V3 => [
      top[0] + dx * len * t,
      top[1] + len * (rise * t - (0.62 + rise * 0.55) * t * t),
      top[2] + dz * len * t,
    ];
    const green = C(0x3f7a34).lerp(C(0x86a83e), rnd() * 0.6);
    const tip = green.clone().lerp(C(0xc9cf6a), 0.45);
    const leaves = 11;
    for (let k = 0; k < leaves; k++) {
      const t0 = 0.06 + (k / leaves) * 0.9;
      const p0 = rib(t0);
      const p1 = rib(t0 + 0.095);
      const wide = len * 0.25 * Math.sin(Math.PI * (0.18 + t0 * 0.74));
      for (const side of [-1, 1]) {
        // leaflets hang and point towards the tip
        const end: V3 = [
          p1[0] + -dz * side * wide + dx * wide * 0.55,
          p1[1] - wide * 0.45,
          p1[2] + dx * side * wide + dz * wide * 0.55,
        ];
        s.tri(p0, p1, end, green, tip);
      }
    }
  }
}

function column(s: Shape, rnd: Rnd, x: number, z: number, h: number, whole: boolean): void {
  const stone = C(0xc78f68).multiplyScalar(0.85 + rnd() * 0.25);
  s.add(new THREE.BoxGeometry(2.1, 0.5, 2.1), at(x, 0.1, z, 1, 1, 1, rnd() * 0.2), stone);
  const drums = Math.max(1, Math.round(h / 1.5));
  for (let i = 0; i < drums; i++) {
    const r = 0.78 - i * 0.03;
    const g = new THREE.CylinderGeometry(r - 0.02, r, h / drums - 0.03, 14, 1).toNonIndexed();
    // flutes
    const p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const a = Math.atan2(p.getZ(k), p.getX(k));
      const cut = 1 - 0.07 * (Math.round((a / Math.PI) * 7) % 2 === 0 ? 1 : 0);
      p.setX(k, p.getX(k) * cut);
      p.setZ(k, p.getZ(k) * cut);
      if (!whole && i === drums - 1 && p.getY(k) > 0)
        p.setY(k, p.getY(k) - rnd() * 0.02 - (p.getX(k) + 0.8) * 0.45);
    }
    g.computeVertexNormals();
    s.add(
      g,
      at(x + (rnd() - 0.5) * 0.06, 0.35 + (i + 0.5) * (h / drums), z, 1, 1, 1, rnd()),
      stone.clone().multiplyScalar(0.92 + rnd() * 0.16),
    );
  }
  if (whole) s.add(new THREE.BoxGeometry(2, 0.55, 2), at(x, h + 0.62, z), stone);
}

function tent(
  s: Shape,
  rnd: Rnd,
  x: number,
  z: number,
  size: number,
  cloth: number,
  lit = 1,
): void {
  // a low ridge tent of hanging cloth: poles hold it up, it sags in between
  const turn = rnd() * 0.9 - 0.45;
  const [cs, sn] = [Math.cos(turn), Math.sin(turn)];
  const n = 8;
  const put = (u: number, v: number): V3 => {
    // u along the ridge -1..1, v across -1..1
    const ridge = 1 - 0.16 * Math.sin(Math.abs(u) * Math.PI);
    const y = ridge * Math.pow(1 - Math.abs(v), 1.35) * 0.62 * size;
    const flare = 1 + 0.1 * Math.cos(u * Math.PI * 2) * Math.abs(v);
    const px = u * size * (1 + 0.18 * Math.abs(v));
    const pz = v * size * 0.85 * flare;
    return [x + px * cs - pz * sn, y, z + px * sn + pz * cs];
  };
  for (let i = 0; i < n; i++) {
    const band = C(cloth).multiplyScalar(lit * (i % 4 === 1 ? 0.62 : 0.95 + rnd() * 0.1));
    for (let j = 0; j < n; j++) {
      const [u0, u1] = [(i / n) * 2 - 1, ((i + 1) / n) * 2 - 1];
      const [v0, v1] = [(j / n) * 2 - 1, ((j + 1) / n) * 2 - 1];
      s.tri(put(u0, v0), put(u1, v0), put(u1, v1), band);
      s.tri(put(u0, v0), put(u1, v1), put(u0, v1), band);
    }
  }
  for (const u of [-1, 0, 1]) {
    const p = put(u, 0);
    limb(s, [p[0], 0, p[2]], [p[0], p[1] + 0.25 * size * 0.4, p[2]], 0.06, 0.05, C(0x5a3a22), 5);
  }
}

/**
 * A pond that meets the sand unevenly; the light rim is wet sand that runs down under the level sand
 * around it (see `settledOf`).
 */
function pond(s: Shape, rnd: Rnd, x: number, z: number, rx: number, rz: number): void {
  const n = 40;
  const [a, b] = [rnd() * 6, rnd() * 6];
  const edge = (i: number, k: number, y: number): V3 => {
    const t = (i / n) * Math.PI * 2;
    const r = k * (1 + 0.13 * Math.sin(t * 2 + a) + 0.08 * Math.sin(t * 5 + b));
    return [x + Math.cos(t) * rx * r, y, z + Math.sin(t) * rz * r];
  };
  const deep = C(0x2fa3b4);
  const shallow = C(0x8fe6d6);
  const wet = C(0x8a6a44);
  const damp = C(0xb58d5c);
  const top = 0.2;
  for (let i = 0; i < n; i++) {
    s.tri(edge(i, 0.62, top), edge(i + 1, 0.62, top), [x, top, z], deep);
    s.tri(edge(i, 0.62, top), edge(i + 1, 0.62, top), edge(i, 0.95, top), deep, shallow);
    s.tri(edge(i, 0.95, top), edge(i + 1, 0.95, top), edge(i + 1, 0.62, top), shallow, deep);
    s.tri(edge(i, 0.95, top), edge(i + 1, 0.95, top), edge(i, 1.2, -0.12), wet, damp);
    s.tri(edge(i, 1.2, -0.12), edge(i + 1, 1.2, -0.12), edge(i + 1, 0.95, top), damp, wet);
  }
}

/** Ribs of something huge that died here long ago. */
function bones(s: Shape, rnd: Rnd): void {
  const white = C(0xe6d6b8);
  for (let i = 0; i < 6; i++) {
    if (i === 4) continue; // one is gone
    const big = 2.6 - Math.abs(i - 2) * 0.42;
    for (const side of [-1, 1]) {
      const cut = side > 0 && i % 2 ? 0.6 : 1;
      let p: V3 = [i * 1.25 - 3, -0.2, side * big * 0.55];
      for (let k = 1; k <= 6; k++) {
        const t = (k / 6) * cut;
        const q: V3 = [
          i * 1.25 - 3 + t * 0.5 + rnd() * 0.04,
          Math.sin(t * 2.2) * big - 0.2,
          side * big * (0.55 + 0.42 * Math.sin(t * 2.6) - t * 0.5),
        ];
        limb(s, p, q, 0.17 * (1.15 - t), 0.17 * (1.02 - t), white, 6);
        p = q;
      }
    }
  }
}

/** A pond of the oasis and the palms at its edge, in the landmark's own units. */
export interface Waterside {
  x: number;
  z: number;
  rx: number;
  rz: number;
  /** Place and height of each palm. */
  palms: readonly V3[];
}

/** By the number of the oasis landmark. */
const OASIS_PONDS: Readonly<Record<number, Waterside>> = {
  0: {
    x: 2,
    z: 0,
    rx: 9,
    rz: 6,
    palms: [
      [-8.4, 1.5, 9],
      [-7.2, -3, 6.6],
      [6, -7.2, 8.2],
    ],
  },
  3: {
    x: 0,
    z: 0,
    rx: 5.4,
    rz: 8,
    palms: [
      [6.4, 3, 7.6],
      [-5.8, -7, 9.6],
      [-7.4, -4, 6],
    ],
  },
};

/** The pond of a landmark, if it has one: the world levels the sand there and shades only the palms. */
export const landmarkPond = (id: DesertLookId, i: number): Waterside | undefined =>
  id === 'oasis' ? OASIS_PONDS[i] : undefined;

function waterside(s: Shape, rnd: Rnd, p: Waterside): void {
  pond(s, rnd, p.x, p.z, p.rx, p.rz);
  for (const [x, z, h] of p.palms) palm(s, rnd, x, z, h);
}

type Make = (s: Shape, rnd: Rnd, hi: boolean) => void;

const RED = 0xcf7a4c;
const BROWN = 0xc08a62;

const deadTree =
  (tone: number, tall: number): Make =>
  (s, rnd) => {
    const lean = new THREE.Vector3(0.35, 1, 0.1);
    branches(s, rnd, [0, -0.3, 0], lean, tall, tall * 0.085, 3, C(tone));
    debris(s, rnd, 3, 2, tone);
  };

/** Landmarks of every section but the canyon, which has its walls. */
const LANDMARKS: Readonly<Record<DesertLookId, readonly Make[]>> = {
  dawn: [
    (s, r, hi) => {
      rock(s, 41, hi, at(0, 3.2, 0, 2.3, 4.8, 2.1, 0.4), RED, 11);
      rock(s, 42, hi, at(2.8, 0.7, 1, 2, 1.5, 1.7, 1), RED, 5);
      debris(s, r, 6, 4, RED);
    },
    deadTree(0x4a3230, 3.6),
    (s, r, hi) => {
      rock(s, 43, hi, at(0, 0.8, 0, 3.8, 1.7, 2.4, 0.3), BROWN, 5);
      rock(s, 44, hi, at(-3.4, 0.3, 1.4, 1.2, 0.9, 1.1, 2), BROWN, 4);
      debris(s, r, 5, 4.6, BROWN);
    },
    (s, r) => {
      // a signpost nobody reads any more
      const wood = C(0x7a5236);
      limb(s, [0, -0.4, 0], [0.25, 3.1, 0], 0.13, 0.1, wood);
      s.add(new THREE.BoxGeometry(1.9, 0.5, 0.1), at(0.5, 2.6, 0.1, 1, 1, 1, 0.3, 0, -0.14), wood);
      s.add(new THREE.BoxGeometry(1.4, 0.4, 0.1), at(-0.1, 1.95, 0.1, 1, 1, 1, -0.4, 0, 0.1), wood);
      debris(s, r, 4, 1.3, BROWN);
    },
  ],
  caravan: [
    (s, r, hi) => {
      // a lone flat-topped tree
      const ends: V3[] = [];
      branches(s, r, [0, -0.3, 0], new THREE.Vector3(0.2, 1, 0), 3.4, 0.3, 2, C(0x6a4a30), ends);
      for (const e of ends) {
        const k = 1.1 + r() * 0.8;
        const leaf = C(0x7d8a3c).lerp(C(0xa39a4a), r());
        s.add(
          rockGeometry(90 + Math.floor(r() * 9), hi ? 4 : 2, 4),
          at(e[0], e[1] + 0.2, e[2], k * 1.5, k * 0.36, k * 1.4, r() * 6),
          leaf,
        );
      }
    },
    (s, r, hi) => {
      rock(s, 51, hi, at(0, 1.6, 0, 5, 3, 2.8, 0.2), 0xc08a58, 9);
      rock(s, 52, hi, at(4.6, 0.7, 1.2, 2, 1.4, 1.6, 2), 0xb98052, 5);
      debris(s, r, 7, 5.6, 0xb98052);
    },
    (s, r) => {
      // the corner of a mud house, melting back into the sand
      for (let i = 0; i < 11; i++) {
        const along = i < 7;
        const h = Math.max(0.7, 3.6 - Math.abs(i - 6) * 0.5 - r() * 0.7);
        const x = along ? i * 1.1 - 6.6 : 0;
        const z = along ? 0 : (i - 6) * 1.1;
        if (i === 3) continue; // the door
        s.add(
          new THREE.BoxGeometry(along ? 1.12 : 0.8, h, along ? 0.8 : 1.12),
          at(x, h / 2 - 0.3, z, 1, 1, 1, 0, 0, (r() - 0.5) * 0.02),
          C(0xcf9a62).multiplyScalar(0.94 + r() * 0.1),
        );
      }
      debris(s, r, 6, 4, 0xc08a58);
    },
    (s, r, hi) => {
      rock(s, 53, hi, at(0, 2.2, 0, 1.6, 3.4, 1.5, 0.3, 0, 0.12), 0xb07a4c, 8);
      rock(s, 54, hi, at(0.7, 5.4, 0, 2, 1.1, 1.8, 1, 0, 0.1), 0xc08a58, 4);
      debris(s, r, 5, 2.8, 0xb07a4c);
    },
  ],
  dunes: [
    (s, r) => bones(s, r),
    (s, r, hi) => {
      rock(s, 61, hi, at(0, 1.4, 0, 1.9, 2.8, 1.6, 0.3), 0xb87044, 9);
      rock(s, 62, hi, at(1.9, 0.5, 0.8, 1.4, 1, 1.2, 1.4), 0xb87044, 4);
      debris(s, r, 5, 2.8, 0xb87044);
    },
    deadTree(0x5e3c26, 2.6),
  ],
  oasis: [
    (s, r) => {
      waterside(s, r, OASIS_PONDS[0]!);
    },
    (s, r, hi) => {
      palm(s, r, 0, 0, 10);
      palm(s, r, 1.7, 1.4, 7);
      rock(s, 63, hi, at(3.6, 0.4, 1.6, 2, 1, 1.4, 1), 0xc3a27a, 4);
      debris(s, r, 3, 3.4, 0xc3a27a);
    },
    (s, r) => {
      tent(s, r, 1.5, 0, 3.8, 0xd8603a);
      palm(s, r, -4.6, -2, 8.8);
      palm(s, r, 6.4, -3.4, 7.4);
    },
    (s, r) => {
      waterside(s, r, OASIS_PONDS[3]!);
    },
  ],
  canyon: [],
  storm: [
    (s, r, hi) => {
      rock(s, 71, hi, at(0, 3.6, 0, 2.6, 5.4, 2.3, 0.3, 0, 0.05), 0x5e3a26, 12);
      rock(s, 72, hi, at(3.4, 1.8, -1, 1.7, 2.8, 1.5, 1.2, 0, -0.1), 0x5e3a26, 7);
      debris(s, r, 7, 4.4, 0x5e3a26);
    },
    deadTree(0x3a261a, 4),
    (s, r, hi) => {
      // leans, so its foot goes deep: the lifted side must stay under the sand
      rock(s, 73, hi, at(0, 1.5, 0, 1.3, 4.8, 3, 0.5, 0, 0.3), 0x6a4028, 8);
      debris(s, r, 6, 3.4, 0x6a4028);
    },
    (s, r, hi) => {
      rock(s, 74, hi, at(0, 1.3, 0, 4.6, 2.4, 2.8, 0.2), 0x583522, 7);
      rock(s, 75, hi, at(-1.4, 3.6, 0, 1.4, 1.8, 1.3, 2), 0x6a4028, 5);
      debris(s, r, 5, 5.4, 0x583522);
    },
  ],
  sunset: [
    (s, r) => {
      column(s, r, -4, 0, 8.4, true);
      column(s, r, 0, 0.3, 6.1, false);
      column(s, r, 4, 0, 8.2, true);
      // half of the beam has slid down
      s.add(
        new THREE.BoxGeometry(5.2, 0.9, 1.7),
        at(1.6, 1.5, 1.7, 1, 1, 1, 0.25, 0, 0.42),
        C(0xb98560),
      );
      debris(s, r, 6, 4.6, 0xb98560);
    },
    (s, r, hi) => {
      rock(s, 81, hi, at(0, 3, 0, 4, 4, 3, 0.4), 0xb4583a, 10);
      debris(s, r, 6, 5, 0xb4583a);
    },
    (s, r) => {
      column(s, r, 0, 0, 3.2, false);
      s.add(
        new THREE.CylinderGeometry(0.72, 0.76, 4.6, 14, 1),
        at(3.4, 0.45, 1.2, 1, 1, 1, 0.5, 0, 1.52),
        C(0xc08a64),
      );
      debris(s, r, 6, 3.6, 0xb98560);
    },
    (s, r) => {
      // a gate with nothing left behind it
      column(s, r, -3, 0, 7, true);
      column(s, r, 3, 0, 7, true);
      s.add(new THREE.BoxGeometry(8.6, 1.1, 2), at(0, 8.2, 0, 1, 1, 1, 0, 0, 0.012), C(0xc48e68));
      s.add(new THREE.BoxGeometry(7.6, 0.6, 1.6), at(-0.3, 9, 0), C(0xb5805c));
      debris(s, r, 4, 4, 0xb98560);
    },
  ],
  night: [
    (s, r) => {
      // the camp: the only warm light for miles
      tent(s, r, -3.4, -1, 3.2, 0xff8a4a, 1.7);
      tent(s, r, 4.4, -2.4, 2.4, 0xe0653a, 1.3);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        limb(
          s,
          [Math.cos(a) * 0.7, 0, 2 + Math.sin(a) * 0.7],
          [0, 0.55, 2],
          0.09,
          0.07,
          C(0x6a3a1c),
        );
        s.tri(
          [Math.cos(a) * 0.36, 0.2, 2 + Math.sin(a) * 0.36],
          [Math.cos(a + 1.3) * 0.36, 0.2, 2 + Math.sin(a + 1.3) * 0.36],
          [Math.cos(a) * 0.08, 1 + r() * 0.8, 2 + Math.sin(a) * 0.08],
          new THREE.Color(9, 3.6, 0.7),
          new THREE.Color(10, 7, 2),
        );
      }
    },
    (s, r, hi) => {
      rock(s, 91, hi, at(0, 2, 0, 3, 3.2, 2.4, 0.3), 0x6a6288, 8);
      debris(s, r, 5, 4, 0x6a6288);
    },
    deadTree(0x4a4668, 3.4),
    (s, r, hi) => {
      rock(s, 92, hi, at(0, 0.8, 0, 4, 1.5, 2.2, 0.3), 0x6a6288, 5);
      debris(s, r, 5, 4.4, 0x6a6288);
    },
  ],
};

/** The fire of the night camp, in the camp's own units (its light is a glow drawn by the world). */
export const CAMP_FIRE: V3 = [0, 0.8, 2];

/** How many landmarks a section has. */
export const landmarkCount = (id: DesertLookId): number => LANDMARKS[id].length;

/** Builds one landmark of a section (`i` below its landmarkCount). */
export function landmarkGeometry(id: DesertLookId, i: number, high: boolean): THREE.BufferGeometry {
  const s = new Shape();
  LANDMARKS[id][i]!(s, sequence(3000 + i * 211 + id.length * 37), high);
  return s.build();
}

// ---- horizon ----

const smooth = (u: number): number => u * u * (3 - 2 * u);

/**
 * The far land on the horizon, in two depths, already in the colours of the air: the foot melts into
 * the haze and the farther row is paler. One mesh around the rider, no fog of its own.
 */
export function rangeGeometry(look: DesertLook): THREE.BufferGeometry {
  const rnd = sequence(look.range.length * 53);
  const wave = Array.from({ length: 24 }, () => rnd());
  /** Smooth noise 0..1 along the horizon. */
  const noise = (x: number, k: number): number => {
    const i = Math.floor(x);
    const n = (j: number): number => wave[(((j * 7 + k * 5) % 24) + 24) % 24]!;
    return n(i) + (n(i + 1) - n(i)) * smooth(x - i);
  };
  const height = (a: number, row: number): number => {
    const x = a * 9 + row * 3.4;
    if (look.range === 'mountains') {
      const ridge = 1 - Math.abs(noise(x * 1.3, row) * 2 - 1);
      const teeth = 1 - Math.abs(noise(x * 4.1, row + 2) * 2 - 1);
      const fine = 1 - Math.abs(noise(x * 11, row + 4) * 2 - 1);
      return 4 + noise(x * 0.5, row + 1) * 30 * (0.35 + ridge * 0.5 + teeth * 0.22 + fine * 0.08);
    }
    if (look.range === 'mesas') {
      // flat tops with steep sides, wide gaps between
      const n = noise(x * 0.9, row);
      const low = noise(x * 2.3, row + 3);
      const top = 5 + Math.pow(noise(Math.floor(x * 0.9 + 0.5) + 0.5, row + 1), 1.6) * 32;
      const wall = smooth(Math.min(1, Math.max(0, (n - 0.56) / 0.05)));
      const skirt = smooth(Math.min(1, Math.max(0, (n - 0.38) / 0.2))) * 6;
      return 2.5 + low * 2 + skirt + wall * top + wall * noise(x * 9, row + 2) * 1.4;
    }
    return 3 + smooth(noise(x * 0.7, row)) * 11 + smooth(noise(x * 1.9, row + 1)) * 3;
  };
  const air = new THREE.Color(look.horizon);
  const land = new THREE.Color(look.sand).lerp(new THREE.Color(look.skyTop), 0.35);
  const pos: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const n = 220;
  for (const [row, far, tone] of [
    [0, 345, 0.3],
    [1, 325, 0.52],
  ] as const) {
    const first = pos.length / 3;
    const top = air.clone().lerp(land, tone);
    for (let i = 0; i <= n; i++) {
      const a = ((i / n) * 2 - 1) * 1.5;
      const h = height(a, row) * (row === 1 ? 0.7 : 1);
      const [x, z] = [Math.sin(a) * far, -Math.cos(a) * far];
      pos.push(x, -14, z, x, h * 0.25, z, x, h, z);
      const mid = air.clone().lerp(top, 0.45);
      color.push(air.r, air.g, air.b, mid.r, mid.g, mid.b, top.r, top.g, top.b);
      if (i === n) continue;
      const b = first + i * 3;
      for (const k of [0, 1]) {
        index.push(b + k, b + k + 3, b + k + 1, b + k + 1, b + k + 3, b + k + 4);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geo.setIndex(index);
  return geo;
}
