import * as THREE from 'three';
import {
  chevronsFor,
  DESERT,
  desertAt,
  type DesertNow,
  type DesertLook,
  type DesertLookId,
  type DesertRoad,
} from '../../../domain/desert-world';
import { createRoadFollower, type DirectorFrame } from '../director-player';
import type { WorldFrame, WorldQuality, WorldRenderer } from '../world';
import { CINEMA_LOOKS, createCinema, type Cinema } from './desert-cinema';
import { prefersReducedMotion } from './motion';
import { renderPixelRatio, watchDevicePixelRatio, wantsAntialias } from './pixel-ratio';
import { BASE_VFOV_DEG, baseVerticalFov, hash01 } from './road-model';

/**
 * "Desert": the world of the Desert Experience, one day from dawn to night (look per chapter, data
 * in domain/desert-world). Stylised 3D with flat colours, a little canvas-painted texture and real
 * light; every shape and texture is made here (no asset files). Dunes: rolling dunes, pyramids
 * that grow and pass close by, a packed sand track with chevrons (more for a harder effort).
 * Canyon: layered red rock walls, a rock arch, stone slabs with a glowing seam. No shadow maps
 * (cost on phones); rocks are a few noise shapes, instanced with their own size, turn and tint.
 *
 * With a director script (preview) the sections, the speed and the camera come from it, and an effort
 * is seen before it starts: the rock arch stands exactly where it begins, or the chevrons change there.
 *
 * Quality `cinema` draws the same world and the same script through desert-cinema (glow, haze in
 * layers, light shafts, dust, speed streaks); `high` and `low` never touch that code.
 */

const CAM_HEIGHT = 3.6;
const CAM_BACK = 9;
const VIEW = 220;
const HORIZON = 0.46;
/**
 * The land repeats every PERIOD units: ground and road are built once, long enough to cover one
 * period plus the view, and only slid along the ride (rebuilding them per frame cost 8-12 ms).
 * Every wave below is a whole number of turns per period, so the jump back is invisible.
 */
const PERIOD = 240;
const turns = (n: number): number => PERIOD / (2 * Math.PI * n);
/** Road bend: amplitude and length of its swing, world units. */
const BEND = 3.5;
const BEND_LEN = turns(1);
const ROLL_LEN = turns(2);
const RIDGE_LEN = turns(1);
const SWELL_LEN = turns(3);
const BEHIND = 30;
const LAND_LENGTH = BEHIND + PERIOD + VIEW + 10;
const ROAD_WIDTH = 8.4;
/** World length of one road texture tile and of one ripple tile (both divide the period). */
const ROAD_TILE = PERIOD / 27;
const RIPPLE_TILE = PERIOD / 30;
/**
 * Segments along the built land, given per period: a whole number, so that after the jump back the
 * vertices land on the same spots and nothing shimmers.
 */
const rowsFor = (perPeriod: number): number => Math.round((LAND_LENGTH * perPeriod) / PERIOD);
const ROCK_VARIANTS = 6;
const PEBBLE_VARIANTS = 3;
const ROCK_CAPACITY = 80;
const PEBBLE_CAPACITY = 90;
const PYRAMIDS = 10;
const CHEVRON_EVERY = 14;
const CHEVRON_CAPACITY = 240;
const ARCH_EVERY = 190;
const PYRAMID_EVERY = 62;

const NO_CHAPTERS: readonly { startSec: number; look: string }[] = [];

export interface DesertOptions {
  reducedMotion?: boolean;
}

type Disposable = { dispose(): void };

interface Built {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
  fog: THREE.Fog;
  hemi: THREE.HemisphereLight;
  sunLight: THREE.DirectionalLight;
  sunDisc: THREE.Mesh;
  halo: THREE.Sprite;
  stars: THREE.Points;
  /** Ground, road and seam: tilted together on a climb. */
  land: THREE.Group;
  ground: THREE.Mesh;
  groundMat: THREE.MeshLambertMaterial;
  road: THREE.Mesh;
  roadMat: THREE.MeshLambertMaterial;
  roadTex: Record<DesertRoad, THREE.Texture>;
  seam: THREE.Mesh;
  seamMat: THREE.MeshBasicMaterial;
  rocks: THREE.InstancedMesh[];
  pebbles: THREE.InstancedMesh[];
  pyramids: THREE.InstancedMesh;
  chevrons: THREE.InstancedMesh;
  arch: THREE.Mesh;
  veilScene: THREE.Scene;
  veilCam: THREE.OrthographicCamera;
  veilMat: THREE.MeshBasicMaterial;
  backdrops: Map<DesertLookId, THREE.Texture>;
  /** Only at the `cinema` quality. */
  cinema: Cinema | undefined;
  disposables: Disposable[];
  unwatchDpr(): void;
}

function canvasTexture(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D) => void,
): THREE.Texture {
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
function sequence(seed: number): () => number {
  let i = seed;
  return () => hash01(i++);
}

function backdrop(look: DesertLook): THREE.Texture {
  return canvasTexture(2, 512, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0, look.skyTop);
    gr.addColorStop(HORIZON * 0.65, look.skyMid);
    gr.addColorStop(HORIZON, look.horizon);
    gr.addColorStop(1, look.horizon);
    g.fillStyle = gr;
    g.fillRect(0, 0, 2, 512);
  });
}

/** Wind ripples of the sand: nearly white, tinted by the material colour. */
function rippleTexture(): THREE.Texture {
  const t = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#f2f2f2';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(110,75,40,.2)';
    g.lineWidth = 3;
    for (let y = 8; y < 256; y += 16) {
      g.beginPath();
      for (let x = 0; x <= 256; x += 8) g.lineTo(x, y + Math.sin((x / 256) * Math.PI * 4 + y) * 4);
      g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Road surfaces, one tile each: a soft sand track, the packed dune track, irregular slabs. */
function roadTexture(kind: DesertRoad): THREE.Texture {
  const rnd = sequence(kind.length * 97);
  const t = canvasTexture(256, 512, (g) => {
    const speck = (n: number, a: string, b: string): void => {
      for (let i = 0; i < n; i++) {
        g.fillStyle = rnd() > 0.5 ? a : b;
        g.fillRect(rnd() * 256, rnd() * 512, 1 + rnd() * 2, 1 + rnd() * 2);
      }
    };
    g.clearRect(0, 0, 256, 512);
    if (kind === 'slabs') {
      g.fillStyle = '#6e3a2c';
      g.fillRect(14, 0, 228, 512);
      const stones = ['#c98a63', '#b8775a', '#d59c72', '#a96a50'];
      for (let y = 0; y < 512; y += 64) {
        for (let x = 20; x < 236;) {
          const w = 40 + rnd() * 45;
          const j = (): number => rnd() * 8 - 4;
          const right = Math.min(238, x + w);
          g.fillStyle = stones[Math.floor(rnd() * stones.length)] ?? stones[0]!;
          g.beginPath();
          g.moveTo(x + j(), y + 4 + j());
          g.lineTo(right + j(), y + 4 + j());
          g.lineTo(right + j(), y + 60 + j());
          g.lineTo(x + j(), y + 60 + j());
          g.fill();
          x += w + 5;
        }
      }
      return;
    }
    const sand = kind === 'sand' ? '#bd8248' : 'rgba(150,100,60,.55)';
    const gr = g.createLinearGradient(0, 0, 256, 0);
    gr.addColorStop(0, 'rgba(176,112,58,0)');
    gr.addColorStop(0.14, sand);
    gr.addColorStop(0.86, sand);
    gr.addColorStop(1, 'rgba(176,112,58,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 512);
    speck(1800, 'rgba(255,225,170,.2)', 'rgba(80,40,15,.18)');
    g.strokeStyle = kind === 'sand' ? 'rgba(105,55,22,.45)' : 'rgba(90,55,30,.3)';
    g.lineWidth = kind === 'sand' ? 17 : 11;
    for (const cx of [70, 186]) {
      g.beginPath();
      for (let y = 0; y <= 512; y += 16) g.lineTo(cx + Math.sin((y / 512) * Math.PI * 4) * 5, y);
      g.stroke();
    }
  });
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** The glowing seam of the canyon slabs: a zigzag on a clear ground. */
function seamTexture(): THREE.Texture {
  const rnd = sequence(911);
  const t = canvasTexture(256, 512, (g) => {
    g.strokeStyle = '#ffd85a';
    g.lineWidth = 8;
    g.beginPath();
    for (let y = 0; y <= 512; y += 32) g.lineTo(128 + (y % 512 === 0 ? 0 : rnd() * 22 - 11), y);
    g.stroke();
  });
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Stone grain and strata, shared by all rocks (their colour comes per instance). */
function grainTexture(): THREE.Texture {
  const rnd = sequence(4242);
  const t = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#e8e8e8';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3500; i++) {
      const v = Math.floor(rnd() * 255);
      g.fillStyle = `rgba(${v},${v},${v},.22)`;
      g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 1 + rnd() * 2);
    }
    for (let y = 4; y < 256; y += 6 + rnd() * 10) {
      g.strokeStyle = `rgba(60,30,20,${0.18 + rnd() * 0.3})`;
      g.lineWidth = 1 + rnd() * 2;
      g.beginPath();
      for (let x = 0; x <= 256; x += 16) g.lineTo(x, y + rnd() * 4 - 2);
      g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  return t;
}

/** One rock shape: an icosphere pushed about by waves, with strata ledges; never a cube or ball. */
function rockGeometry(seed: number, detail: number): THREE.BufferGeometry {
  const rnd = sequence(seed * 131 + 7);
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.getAttribute('position');
  const f = [1 + rnd() * 2, 1 + rnd() * 2, 1 + rnd() * 2, rnd() * 6];
  const v = new THREE.Vector3();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n =
      1 +
      0.32 *
        (Math.sin(v.x * f[0]! * 2 + f[3]!) * Math.sin(v.y * f[1]! * 3) * Math.cos(v.z * f[2]! * 2) +
          0.14 * Math.sin(v.x * 6 + v.y * 7 + f[3]!) * Math.sin(v.z * 6) +
          0.1 * Math.sin(v.y * 16 + v.x * 2));
    const layer = v.y * 5 + Math.sin(v.x * 2 + f[3]!) * 0.3;
    const ledge = 1 + 0.12 * Math.pow(layer - Math.floor(layer), 3) - 0.04;
    pos.setXYZ(i, v.x * n * ledge, v.y * n, v.z * n * ledge);
    // strata: lighter and darker bands
    const band = [0.72, 1, 0.55, 0.9][
      Math.abs(Math.floor(v.y * 4.5 + Math.sin(v.x * 3) * 0.4 + 10)) % 4
    ]!;
    colors.set([band, band, band], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function createDesert(opts: DesertOptions = {}): WorldRenderer {
  let s: Built | undefined;
  let width = 1;
  let height = 1;
  let viewOffsetX = 0;
  let reduced = false;
  let speed = 0;
  let dist = 0;
  let climb = 0;
  let shownLook: DesertLookId | undefined;
  let look: DesertLook = DESERT.dawn;
  const follower = createRoadFollower();
  /** Resolution scale of the quality controller (used at the `cinema` quality only). */
  let renderScale = 1;
  /** Field of view added by the script, degrees (applied to the camera only when it changes). */
  let fovDelta = 0;
  const tmp = new THREE.Object3D();
  const tint = new THREE.Color();
  const sandColor = new THREE.Color();
  const rockTones = [0x9a5c36, 0xb4764a, 0x7e4628, 0xc48a58].map((c) => new THREE.Color(c));
  const wallTones = [0xb4502f, 0xd07a48, 0x9c3f2c, 0xe09a62, 0xc4633a].map(
    (c) => new THREE.Color(c),
  );
  /** The section and veil of this frame (one object, reused). */
  const now: DesertNow = { look: 'dawn', veil: 0 };
  const rockCount = new Array<number>(ROCK_VARIANTS).fill(0);
  const pebbleCount = new Array<number>(PEBBLE_VARIANTS).fill(0);

  /** The road's own bend, roll and the ridges, at world position `w` (all periodic). */
  const bendOf = (w: number): number => Math.sin(w / BEND_LEN) * BEND;
  const rollOf = (w: number): number => Math.sin(w / ROLL_LEN) * 0.5;
  /** Ground height at full dune height: the road's roll, plus ridges away from the road. */
  const terrainOf = (x: number, w: number): number => {
    const off = Math.abs(x - bendOf(w));
    const k = Math.min(1, Math.max(0, (off - 6) / 18));
    const ridge =
      Math.pow(1 - Math.abs(Math.sin(x / 19 + Math.sin(w / RIDGE_LEN) * 1.6)), 2) * 6 +
      Math.sin(w / SWELL_LEN + x / 31) * 1.5;
    return rollOf(w) + k * ridge;
  };
  /** Sideways position of the road at `w`, as seen from the rider (who is at x = 0). */
  const bendAt = (w: number): number => bendOf(w) - bendOf(dist);
  /** Height of the road `d` ahead: a little roll in the dunes and the climb of the block. */
  const roadY = (d: number): number =>
    (rollOf(dist + d) - rollOf(dist)) * look.dunes + climb * d * 0.5;
  /** Ground height `x` off the rider, `d` ahead (where loose things stand). */
  const groundY = (x: number, d: number): number =>
    (terrainOf(x + bendOf(dist), dist + d) - rollOf(dist)) * look.dunes + climb * d * 0.5 - 0.06;

  function build(
    renderer: THREE.WebGLRenderer,
    quality: WorldQuality,
    created: Disposable[],
  ): Built {
    const high = quality !== 'low';
    renderer.setPixelRatio(renderPixelRatio(width, height, high));
    renderer.setSize(width, height, false);
    renderer.autoClear = false;
    const keep = <T extends Disposable>(d: T): T => {
      created.push(d);
      return d;
    };
    const scene = new THREE.Scene();
    const fog = new THREE.Fog(0x000000, 50, 200);
    scene.fog = fog;
    const cam = new THREE.PerspectiveCamera(BASE_VFOV_DEG, width / height, 0.1, 1000);
    cam.position.set(0, CAM_HEIGHT, CAM_BACK);
    const hemi = new THREE.HemisphereLight(0xffe8d0, 0x7a4630, 1.3);
    const sunLight = new THREE.DirectionalLight(0xffffff, 1.8);
    sunLight.position.set(-28, 30, -6);
    scene.add(hemi, sunLight);

    const sunDisc = new THREE.Mesh(
      keep(new THREE.SphereGeometry(9, 24, 12)),
      keep(new THREE.MeshBasicMaterial({ fog: false })),
    );
    const haloTex = keep(
      canvasTexture(128, 128, (g) => {
        const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
        gr.addColorStop(0, 'rgba(255,230,180,.8)');
        gr.addColorStop(0.3, 'rgba(255,190,120,.3)');
        gr.addColorStop(1, 'rgba(255,170,100,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 128, 128);
      }),
    );
    const halo = new THREE.Sprite(
      keep(
        new THREE.SpriteMaterial({
          map: haloTex,
          fog: false,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      ),
    );
    halo.scale.set(120, 120, 1);
    scene.add(sunDisc, halo);

    const starPos = new Float32Array(500 * 3);
    const rnd = sequence(77);
    for (let i = 0; i < 500; i++) {
      starPos.set([(rnd() - 0.5) * 900, 20 + rnd() * 260, -420], i * 3);
    }
    const starGeo = keep(new THREE.BufferGeometry());
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(
      starGeo,
      keep(
        new THREE.PointsMaterial({
          color: 0xdfe6ff,
          size: 1.6,
          sizeAttenuation: false,
          fog: false,
        }),
      ),
    );
    scene.add(stars);

    // ground and road: world z = -position along the ride, built once over one period and the view
    const ripple = keep(rippleTexture());
    ripple.repeat.set(24, LAND_LENGTH / RIPPLE_TILE);
    const groundGeo = keep(
      new THREE.PlaneGeometry(300, LAND_LENGTH, high ? 90 : 56, rowsFor(high ? 108 : 72)),
    );
    groundGeo.rotateX(-Math.PI / 2);
    groundGeo.translate(0, 0, BEHIND - LAND_LENGTH / 2);
    const g = groundGeo.getAttribute('position');
    for (let i = 0; i < g.count; i++) g.setY(i, terrainOf(g.getX(i), -g.getZ(i)));
    groundGeo.computeVertexNormals();
    const groundMat = keep(new THREE.MeshLambertMaterial({ map: ripple }));
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.frustumCulled = false;

    const roadGeo = keep(new THREE.PlaneGeometry(ROAD_WIDTH, LAND_LENGTH, 1, rowsFor(144)));
    roadGeo.rotateX(-Math.PI / 2);
    roadGeo.translate(0, 0, BEHIND - LAND_LENGTH / 2);
    const q = roadGeo.getAttribute('position');
    for (let i = 0; i < q.count; i++) {
      const w = -q.getZ(i);
      // two columns: left and right edge of the road
      q.setX(i, bendOf(w) + (i % 2 === 0 ? -ROAD_WIDTH / 2 : ROAD_WIDTH / 2));
      q.setY(i, rollOf(w));
    }
    roadGeo.computeVertexNormals();
    const roadTex = {
      track: keep(roadTexture('track')),
      sand: keep(roadTexture('sand')),
      slabs: keep(roadTexture('slabs')),
    };
    for (const tex of [roadTex.track, roadTex.sand, roadTex.slabs]) {
      tex.repeat.set(1, LAND_LENGTH / ROAD_TILE);
    }
    const roadMat = keep(
      new THREE.MeshLambertMaterial({
        map: roadTex.track,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
      }),
    );
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.frustumCulled = false;
    road.renderOrder = 1;
    const seamTex = keep(seamTexture());
    seamTex.repeat.set(1, LAND_LENGTH / ROAD_TILE);
    const seamMat = keep(
      new THREE.MeshBasicMaterial({
        map: seamTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -8,
      }),
    );
    const seam = new THREE.Mesh(roadGeo, seamMat);
    seam.frustumCulled = false;
    seam.renderOrder = 2;
    const land = new THREE.Group();
    land.add(ground, road, seam);
    scene.add(land);

    const grain = keep(grainTexture());
    const stone = keep(new THREE.MeshLambertMaterial({ map: grain, vertexColors: true }));
    const instanced = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number) => {
      const m = keep(new THREE.InstancedMesh(geo, mat, n));
      m.setColorAt(0, new THREE.Color(0xffffff));
      m.count = 0;
      m.frustumCulled = false;
      scene.add(m);
      return m;
    };
    const rocks = Array.from({ length: ROCK_VARIANTS }, (_, i) =>
      instanced(keep(rockGeometry(i, high ? 7 : 4)), stone, ROCK_CAPACITY),
    );
    const pebbles = Array.from({ length: PEBBLE_VARIANTS }, (_, i) =>
      instanced(keep(rockGeometry(i + 20, 1)), stone, PEBBLE_CAPACITY),
    );
    const courses = keep(
      canvasTexture(256, 256, (g) => {
        g.fillStyle = '#e6b877';
        g.fillRect(0, 0, 256, 256);
        g.fillStyle = 'rgba(110,65,30,.4)';
        for (let y = 0; y < 256; y += 12) {
          g.fillRect(0, y, 256, 2);
          for (let x = (y % 24) * 2; x < 256; x += 44) g.fillRect(x, y, 2, 12);
        }
      }),
    );
    courses.wrapS = courses.wrapT = THREE.RepeatWrapping;
    courses.repeat.set(4, 2);
    const cone = keep(new THREE.ConeGeometry(0.82, 1, 4, 1));
    cone.translate(0, 0.5, 0);
    const pyramids = instanced(
      cone,
      keep(new THREE.MeshLambertMaterial({ map: courses, flatShading: true })),
      PYRAMIDS,
    );

    const arm = keep(new THREE.PlaneGeometry(1, 1));
    arm.rotateX(-Math.PI / 2);
    const chevrons = instanced(
      arm,
      keep(
        new THREE.MeshBasicMaterial({
          color: 0xfff0c4,
          polygonOffset: true,
          polygonOffsetFactor: -6,
          polygonOffsetUnits: -12,
        }),
      ),
      CHEVRON_CAPACITY,
    );
    chevrons.renderOrder = 3;

    const archGeo = keep(
      new THREE.TorusGeometry(9.5, 1.6, high ? 16 : 10, high ? 72 : 40, Math.PI),
    );
    const a = archGeo.getAttribute('position');
    for (let i = 0; i < a.count; i++) {
      a.setXYZ(
        i,
        a.getX(i) + Math.sin(a.getY(i) * 1.7) * 0.55,
        a.getY(i) + Math.sin(a.getX(i) * 1.3) * 0.45,
        a.getZ(i) * (1.3 + 0.4 * Math.sin(a.getX(i) * 0.9 + a.getY(i))),
      );
    }
    archGeo.computeVertexNormals();
    const arch = new THREE.Mesh(
      archGeo,
      keep(new THREE.MeshLambertMaterial({ color: 0xb4552f, map: grain })),
    );
    scene.add(arch);

    let cinema: Cinema | undefined;
    if (quality === 'cinema') {
      const samples = wantsAntialias(renderPixelRatio(width, height, true)) ? 4 : 0;
      cinema = keep(createCinema(renderer, { scene, sun: sunDisc, reduced, samples }));
    }

    const veilScene = new THREE.Scene();
    const veilMat = keep(
      new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }),
    );
    const veilQuad = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), veilMat);
    veilScene.add(veilQuad);
    const veilCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);

    return {
      renderer,
      scene,
      cam,
      fog,
      hemi,
      sunLight,
      sunDisc,
      halo,
      stars,
      land,
      ground,
      groundMat,
      road,
      roadMat,
      roadTex,
      seam,
      seamMat,
      rocks,
      pebbles,
      pyramids,
      chevrons,
      arch,
      veilScene,
      veilCam,
      veilMat,
      backdrops: new Map(),
      cinema,
      disposables: created,
      unwatchDpr: () => {},
    };
  }

  function applyProjection(): void {
    if (!s) return;
    const { cam } = s;
    cam.aspect = width / height;
    cam.fov = baseVerticalFov(width / height) * (62 / BASE_VFOV_DEG) + fovDelta;
    // the camera looks level, so the horizon is the frustum centre; shift the view to place it
    cam.setViewOffset(width, height, width * viewOffsetX, height * (0.5 - HORIZON), width, height);
  }

  function applyLook(id: DesertLookId): void {
    if (!s) return;
    shownLook = id;
    look = DESERT[id];
    let bg = s.backdrops.get(id);
    if (!bg) {
      bg = backdrop(look);
      s.backdrops.set(id, bg);
      s.disposables.push(bg);
    }
    s.scene.background = bg;
    s.fog.color.set(look.horizon);
    s.fog.near = look.fogNear;
    s.fog.far = look.fogFar;
    s.hemi.intensity = 1.3 * look.light;
    s.sunLight.intensity = 1.8 * look.light;
    s.sunLight.color.set(look.sun);
    (s.sunDisc.material as THREE.MeshBasicMaterial).color.set(look.sun);
    s.halo.material.color.set(look.sun);
    s.sunDisc.position.set(id === 'canyon' ? 20 : -110, CAM_HEIGHT + look.sunHeight * 220, -380);
    s.halo.position.copy(s.sunDisc.position);
    s.stars.visible = id === 'night';
    sandColor.set(look.sand);
    s.groundMat.color.copy(sandColor);
    s.roadMat.map = s.roadTex[look.road];
    s.seam.visible = look.road === 'slabs';
    s.veilMat.color.set(look.horizon);
    if (s.cinema) {
      s.cinema.setLook(id);
      // brighter than white, so they glow
      (s.sunDisc.material as THREE.MeshBasicMaterial).color.multiplyScalar(
        CINEMA_LOOKS[id].sunPower,
      );
      s.seamMat.color.setRGB(2.4, 1.8, 1);
    }
  }

  /** Puts a rock into its variant's instances (drops it when that variant is full). */
  function place(
    meshes: THREE.InstancedMesh[],
    counts: number[],
    variant: number,
    x: number,
    y: number,
    d: number,
    sx: number,
    sy: number,
    sz: number,
    turn: number,
    tone: THREE.Color,
  ): void {
    const mesh = meshes[variant]!;
    const n = counts[variant]!;
    if (n >= mesh.instanceMatrix.count) return;
    tmp.position.set(x, y, -d);
    tmp.rotation.set(0, turn, 0);
    tmp.scale.set(sx, sy, sz);
    tmp.updateMatrix();
    mesh.setMatrixAt(n, tmp.matrix);
    mesh.setColorAt(n, tone);
    counts[variant] = n + 1;
  }

  /** Loose stones of one kind along both sides, one every `spacing` units. */
  function scatter(
    spacing: number,
    near: number,
    far: number,
    min: number,
    max: number,
    big: boolean,
    seed: number,
  ): void {
    if (!s) return;
    const first = Math.floor((dist - 12) / spacing);
    const last = Math.floor((dist + (max < 0.4 ? 70 : VIEW)) / spacing);
    for (let k = first; k <= last; k++) {
      // hash01(h + n): the n-th number of this slot (no closure per slot)
      const h = k * 17 + seed;
      const w = (k + hash01(h)) * spacing;
      const d = w - dist;
      const side = hash01(h + 1) > 0.5 ? 1 : -1;
      const x = bendAt(w) + side * (near + hash01(h + 2) * (far - near));
      const size = min + Math.pow(hash01(h + 3), 2) * (max - min);
      const meshes = big ? s.rocks : s.pebbles;
      const counts = big ? rockCount : pebbleCount;
      place(
        meshes,
        counts,
        Math.floor(hash01(h + 4) * meshes.length),
        x,
        groundY(x, d) + size * 0.2,
        d,
        size * (0.8 + hash01(h + 5) * 0.7),
        size * (0.45 + hash01(h + 6) * 0.55),
        size * (0.8 + hash01(h + 7) * 0.5),
        hash01(h + 8) * 6.28,
        rockTones[Math.floor(hash01(h + 9) * rockTones.length)]!,
      );
    }
  }

  /** The canyon walls: tall layered rock on both sides, now and then a spire. */
  function walls(): void {
    if (!s) return;
    const spacing = 8.5;
    const first = Math.floor((dist - 16) / spacing);
    const last = Math.floor((dist + VIEW) / spacing);
    for (let k = first; k <= last; k++) {
      for (let side = -1; side <= 1; side += 2) {
        const n = k * 31 + side * 7 + 5;
        const w = (k + hash01(n) * 0.6) * spacing;
        const d = w - dist;
        const spire = hash01(n + 1) < 0.22;
        const h = 5 + hash01(n + 2) * 9;
        const thick = 3.5 + hash01(n + 3) * 3;
        const sx = spire ? thick * 0.4 : thick;
        const sy = spire ? h * 1.2 : h;
        const x = bendAt(w) + side * (10.5 + hash01(n + 4) * 3 + thick * 0.6);
        place(
          s.rocks,
          rockCount,
          Math.floor(hash01(n + 5) * ROCK_VARIANTS),
          x,
          roadY(d) + h * 0.35,
          d,
          sx,
          sy,
          3.5 + hash01(n + 6) * 3.5,
          hash01(n + 7) * 6.28,
          wallTones[Math.floor(hash01(n + 8) * wallTones.length)]!,
        );
      }
    }
  }

  function placePyramids(): void {
    if (!s) return;
    let n = 0;
    const first = Math.floor((dist - 40) / PYRAMID_EVERY);
    for (let k = first; k <= first + 8 && n < PYRAMIDS; k++) {
      const m = k * 53;
      const w = k * PYRAMID_EVERY + hash01(m) * 24;
      const d = w - dist;
      if (d > VIEW + 60) continue;
      const side = k % 2 === 0 ? 1 : -1;
      // every third one stands close: the rider passes right under it
      const off = k % 3 === 0 ? 19 : 30 + hash01(m + 1) * 18;
      const h = 15 + hash01(m + 2) * 16;
      const x = bendAt(w) + side * off;
      tmp.position.set(x, roadY(d) - 1.5, -d);
      tmp.rotation.set(0, Math.PI / 4 + 0.18, 0);
      tmp.scale.set(h, h, h);
      tmp.updateMatrix();
      s.pyramids.setMatrixAt(n, tmp.matrix);
      tint.setRGB(1, 1, 1).multiplyScalar(0.85 + hash01(m + 3) * 0.15);
      s.pyramids.setColorAt(n, tint);
      n++;
    }
    s.pyramids.count = n;
  }

  /** `next`: from this place on the road the marks show another effort (one that is announced). */
  function placeChevrons(effort: number, next?: { from: number; effort: number }): void {
    if (!s) return;
    let n = 0;
    const first = Math.floor((dist - 6) / CHEVRON_EVERY);
    const last = Math.floor((dist + (next ? VIEW : 90)) / CHEVRON_EVERY);
    for (let k = first; k <= last; k++) {
      const ahead = next !== undefined && k * CHEVRON_EVERY >= next.from;
      const perGroup = chevronsFor(ahead ? next.effort : effort);
      for (let c = 0; c < perGroup; c++) {
        const w = k * CHEVRON_EVERY + c * 1.5;
        const d = w - dist;
        if (d < -6 || n + 2 > CHEVRON_CAPACITY) continue;
        for (let side = -1; side <= 1; side += 2) {
          // the two arms of a V that points ahead
          tmp.position.set(bendAt(w) + side * 0.6, roadY(d) + 0.1, -d + 0.35);
          tmp.rotation.set(0, -side * 0.62, 0);
          tmp.scale.set(1.5, 1, 0.26);
          tmp.updateMatrix();
          s.chevrons.setMatrixAt(n++, tmp.matrix);
        }
      }
    }
    s.chevrons.count = n;
  }

  /** Slides the built land under the rider; only positions change, nothing is rebuilt. */
  function slideLand(): void {
    if (!s) return;
    const x = -bendOf(dist);
    const y = -rollOf(dist) * look.dunes;
    const z = dist % PERIOD;
    s.land.rotation.x = Math.atan(climb * 0.5);
    s.ground.position.set(x, y - 0.06, z);
    s.road.position.set(x, y + 0.04, z);
    s.seam.position.copy(s.road.position);
    // the dune height of the section: a scale, so the shape is never computed again
    s.ground.scale.y = s.road.scale.y = s.seam.scale.y = look.dunes;
  }

  function update(frame: WorldFrame): void {
    if (!s) return;
    const dt = frame.dtSec;
    const d = frame.director;
    if (d) speed = follower.step(d, dt, speed, dist);
    else speed += (frame.speedTarget - speed) * Math.min(1, dt * 1.5);
    if (!reduced) {
      dist += speed * dt;
      climb += (frame.slopeTarget * 0.45 - climb) * Math.min(1, dt);
    }
    const at = d
      ? desertAt(d.scenes, d.timeSec, now)
      : desertAt(frame.theme?.chapters ?? NO_CHAPTERS, frame.workoutSec, now);
    if (at.look !== shownLook) applyLook(at.look);

    slideLand();
    // the seam glows with the effort (slowly: no flicker)
    s.seamMat.opacity = 0.35 + 0.65 * frame.effortGlow;

    rockCount.fill(0);
    pebbleCount.fill(0);
    const scenery = look.scenery;
    if (scenery !== 'none') {
      scatter(1.7, 4.8, 9, 0.06, 0.24, false, 1);
      scatter(8, 5.8, 11, 0.3, 0.8, true, 100);
    }
    if (scenery === 'dunes') {
      scatter(23, 13, 34, 1, 2.6, true, 200);
      placePyramids();
      const a = d?.announce;
      placeChevrons(
        Math.round(frame.effortGlow * 10),
        a?.kind === 'road' && !reduced ? { from: announcedAt(d!), effort: a.effort } : undefined,
      );
    } else {
      s.pyramids.count = 0;
      s.chevrons.count = 0;
    }
    if (scenery === 'canyon') walls();
    for (let i = 0; i < s.rocks.length; i++) flush(s.rocks[i]!, rockCount[i]!);
    for (let i = 0; i < s.pebbles.length; i++) flush(s.pebbles[i]!, pebbleCount[i]!);
    flush(s.pyramids, s.pyramids.count);
    flush(s.chevrons, s.chevrons.count);

    // one arch over the road at a time, the next one far ahead
    // (with a script it is the gate of an effort: only there, and only when one is announced)
    const gate = d && !reduced;
    s.arch.visible = scenery === 'canyon' && (!gate || d.announce?.kind === 'gate');
    if (s.arch.visible) {
      const w = gate ? announcedAt(d) : Math.ceil((dist - 14) / ARCH_EVERY) * ARCH_EVERY;
      s.arch.position.set(bendAt(w), roadY(w - dist) - 0.4, -(w - dist));
    }
    s.cam.position.set(bendAt(dist), roadY(0) + CAM_HEIGHT, CAM_BACK);
    s.cam.lookAt(bendAt(dist + 16), s.cam.position.y + climb * 8, -16);
    direct(d);

    const { renderer } = s;
    if (s.cinema) {
      s.cinema.render(s.scene, s.cam, { dtSec: dt, dist, speed });
    } else {
      renderer.clear();
      renderer.render(s.scene, s.cam);
    }
    if (at.veil > 0.001) {
      s.veilMat.opacity = at.veil;
      renderer.render(s.veilScene, s.veilCam);
    }
  }

  /** Place on the road where the camera is when the announced effort starts. */
  function announcedAt(d: DirectorFrame): number {
    return follower.placeOf(d.announceDistance) - CAM_BACK;
  }

  /** Puts the script's shot on top of the usual camera; reduced motion keeps the usual one. */
  function direct(d: DirectorFrame | undefined): void {
    if (!s) return;
    const shot = reduced ? undefined : d?.shot;
    const fov = shot?.fov ?? 0;
    if (Math.abs(fov - fovDelta) > 0.01) {
      fovDelta = fov;
      applyProjection();
    }
    if (!shot) return;
    const { cam } = s;
    const y = cam.position.y + climb * 8;
    cam.position.x += shot.side;
    cam.position.y += shot.height;
    // the camera moves to the side without turning: a steady horizon is easier on the stomach
    cam.lookAt(bendAt(dist + 16) + shot.side, y + shot.height + shot.lookUp, -16);
    cam.rotateZ((-shot.roll * Math.PI) / 180);
  }

  function flush(mesh: THREE.InstancedMesh, count: number): void {
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  const applySize = (): void => {
    if (!s) return;
    s.renderer.setPixelRatio(renderPixelRatio(width, height, true, undefined, renderScale));
    s.renderer.setSize(width, height, false);
  };

  const world: WorldRenderer = {
    init(canvas: HTMLCanvasElement, quality: WorldQuality) {
      reduced = opts.reducedMotion ?? prefersReducedMotion();
      width = Math.max(1, canvas.clientWidth || canvas.width);
      height = Math.max(1, canvas.clientHeight || canvas.height);
      const high = quality !== 'low';
      const cinema = quality === 'cinema';
      const renderer = new THREE.WebGLRenderer({
        canvas,
        // the cinema picture is smoothed in its own target
        antialias: !cinema && wantsAntialias(renderPixelRatio(width, height, high)),
      });
      const created: Disposable[] = [];
      try {
        s = build(renderer, quality, created);
        applyProjection();
        if (high) {
          s.unwatchDpr = watchDevicePixelRatio(applySize);
        }
        if (cinema) {
          // high and low keep their fixed resolution, as before
          world.setRenderScale = (scale) => {
            renderScale = scale;
            applySize();
          };
        }
        world.prepare = async () => {
          if (s?.cinema) await s.cinema.prepare(s.scene, s.cam);
          else if (s) await renderer.compileAsync(s.scene, s.cam);
        };
      } catch (err) {
        s = undefined;
        for (const d of created) d.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        throw err;
      }
    },

    update,

    resize(w: number, h: number) {
      width = Math.max(1, Math.round(w));
      height = Math.max(1, Math.round(h));
      if (!s) return;
      if (s.cinema) applySize();
      else s.renderer.setSize(width, height, false);
      applyProjection();
    },

    setViewOffsetX(fraction: number) {
      if (fraction === viewOffsetX) return;
      viewOffsetX = fraction;
      applyProjection();
    },

    get speed() {
      return speed;
    },

    get distance() {
      return dist;
    },

    dispose() {
      if (!s) return;
      const cur = s;
      s = undefined;
      shownLook = undefined;
      cur.unwatchDpr();
      cur.scene.background = null;
      cur.scene.clear();
      for (const d of cur.disposables) d.dispose();
      cur.renderer.dispose();
      cur.renderer.forceContextLoss();
    },
  };
  return world;
}
