import * as THREE from 'three';
import {
  chevronsFor,
  DESERT,
  desertAt,
  lightningAt,
  stormFor,
  type DesertNow,
  type DesertLook,
  type DesertLookId,
  type DesertRange,
  type DesertRoad,
  type Lightning,
} from '../../../domain/desert-world';
import { createRoadFollower, type DirectorFrame } from '../director-player';
import type { WorldFrame, WorldQuality, WorldRenderer } from '../world';
import { createCinema, type Cinema } from './cinema-picture';
import { CINEMA_LOOKS } from './desert-cinema';
import { createGrass, type Grass } from './desert-grass';
import { HORIZON_PIECES, horizonPieces } from './desert-horizon';
import {
  bendOf,
  LAND_GLSL,
  packPonds,
  PERIOD,
  POND_CLEAR,
  POND_GLSL,
  pondReach,
  PONDS,
  ROAD_WIDTH,
  rollOf,
  settledOf,
  terrainOf,
  VIEW,
  type PondSite,
} from './desert-land';
import { createLife, type Life } from './desert-life';
import {
  archGeometry,
  CAMP_FIRE,
  landmarkCount,
  landmarkGeometry,
  landmarkPond,
  pyramidGeometry,
  rockGeometry,
} from './desert-props';
import { createStorm, type Storm } from './desert-storm';
import {
  canvasTexture,
  coursesTexture,
  glowTexture,
  grainTexture,
  rippleTexture,
  roadTexture,
  seamTexture,
  sequence,
} from './desert-textures';
import { prefersReducedMotion } from './motion';
import { renderPixelRatio, watchDevicePixelRatio, wantsAntialias } from './pixel-ratio';
import { BASE_VFOV_DEG, baseVerticalFov, hash01 } from './road-model';

/**
 * "Desert": the world of the Desert Experience, one day from dawn to night (look per chapter, data
 * in domain/desert-world). Stylised 3D with flat colours, a little painted texture and real light;
 * every shape and texture is made here (no asset files). Every section has its own road, horizon,
 * grass (desert-grass) and a few landmarks, no two alike (desert-props); dunes add pyramids that
 * grow and pass close by, the canyon its layered walls and an arch, the storm its dust and lightning
 * (desert-storm). Birds, blowing dust and dust devils are in desert-life, the far land in
 * desert-horizon. No shadow maps (cost on phones): a soft dark patch grounds the big things.
 *
 * Only the first section is built at the start; the rest is made one piece per frame shortly before
 * the ride gets there, so neither the start nor a change of section waits for it.
 *
 * With a director script (preview) the sections, the speed and the camera come from it, and an effort
 * is seen before it starts: the rock arch stands exactly where it begins, or the chevrons change there.
 *
 * Quality `cinema` draws the same world and the same script through cinema-picture (glow, haze in
 * layers, light shafts, dust, speed streaks); `high` and `low` never touch that code.
 */

const CAM_HEIGHT = 3.6;
const CAM_BACK = 9;
const HORIZON = 0.46;
const BEHIND = 30;
const LAND_LENGTH = BEHIND + PERIOD + VIEW + 10;
/** World length of one road texture tile and of one ripple tile (both divide the period). */
const ROAD_TILE = PERIOD / 12;
const RIPPLE_TILE = PERIOD / 24;
/**
 * Segments along the built land, given per period: a whole number, so that after the jump back the
 * vertices land on the same spots and nothing shimmers.
 */
const rowsFor = (perPeriod: number): number => Math.round((LAND_LENGTH * perPeriod) / PERIOD);
const ROCK_VARIANTS = 6;
const PEBBLE_VARIANTS = 2;
const ROCK_CAPACITY = 24;
const PEBBLE_CAPACITY = 60;
/** Pyramids: how many of each shape can stand at once, and the way from one to the next. */
const PYRAMIDS_EACH = 2;
const PYRAMID_EVERY = 116;
const SHADOWS = 12;
/** Seconds before a section when its pieces start being built, and the storm's shaders with them. */
const AHEAD_SEC = 25;
/** Seconds for the storm to follow the effort. */
const STORM_LAG = 5;
/** The start of the ride: things on the sand wait this long, then grow in over this long. */
const GROW_AFTER_SEC = 0.9;
const GROW_SEC = 1.2;
const CHEVRON_EVERY = 14;
const CHEVRON_CAPACITY = 240;
const ARCH_EVERY = 190;

const WHITE = new THREE.Color(0xffffff);
const NO_CHAPTERS: readonly { startSec: number; look: string }[] = [];

export interface DesertOptions {
  reducedMotion?: boolean;
}

type Disposable = { dispose(): void };

interface Built {
  renderer: THREE.WebGLRenderer;
  /** Fuller shapes: every quality but `low`. */
  high: boolean;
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
  /** Built when first needed, like the backdrops, ranges and landmarks. */
  roadTex: Map<DesertRoad, THREE.Texture>;
  seam: THREE.Mesh;
  seamMat: THREE.MeshBasicMaterial;
  /** Canyon walls and pyramids: empty until their section is near. */
  rocks: THREE.InstancedMesh[];
  pebbles: THREE.InstancedMesh[];
  pyramids: THREE.InstancedMesh[];
  shadows: THREE.InstancedMesh;
  grass: Grass;
  /** Birds, blowing dust and dust devils. */
  life: Life;
  range: THREE.Mesh;
  ranges: Map<DesertLookId, THREE.BufferGeometry>;
  propMat: THREE.Material;
  landmarks: Map<DesertLookId, THREE.Mesh[]>;
  fire: THREE.Sprite;
  storm: Storm | undefined;
  chevrons: THREE.InstancedMesh;
  arch: THREE.Mesh | undefined;
  /** Adds an instanced thing to the scene (none of it shown yet). */
  instanced(geo: THREE.BufferGeometry, mat: THREE.Material, n: number): THREE.InstancedMesh;
  stone: THREE.Material;
  veilScene: THREE.Scene;
  veilCam: THREE.OrthographicCamera;
  veilMat: THREE.MeshBasicMaterial;
  backdrops: Map<DesertLookId, THREE.Texture>;
  /** Only at the `cinema` quality. */
  cinema: Cinema | undefined;
  disposables: Disposable[];
  unwatchDpr(): void;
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
  const wallTones = [0xb4502f, 0xd07a48, 0x9c3f2c, 0xe09a62, 0xc4633a].map(
    (c) => new THREE.Color(c),
  );
  /** The section and veil of this frame (one object, reused). */
  const now: DesertNow = { look: 'dawn', veil: 0 };
  const lightning: Lightning = { flash: 0, strike: 0 };
  /** Own clock of the weather (it blows on while the ride is paused). */
  let weather = 0;
  let stormLevel = -1;
  /** Pieces of the next section still to be built, and which section that is. */
  let queue: (() => void)[] = [];
  let queuedFor: DesertLookId | undefined;
  /** The horizon being built for it. */
  let rangeWork: { id: DesertLookId; pieces: ReturnType<typeof horizonPieces> } | undefined;
  /** Seconds since the first frame, and how far the things on the sand have grown in, 0..1. */
  let age = -1;
  let grown = 0;
  const normal = new THREE.Vector3();
  const flat = new THREE.Vector3(0, 1, 0);
  const lie = new THREE.Quaternion();
  const rockCount = new Array<number>(ROCK_VARIANTS).fill(0);
  let shadowCount = 0;
  /** Ponds in view (radius 0 = a free place), and the same for the ground's shader. */
  const ponds: PondSite[] = Array.from({ length: PONDS }, () => ({
    x: 0,
    w: 0,
    level: 0,
    turn: 0,
    rx: 0,
    rz: 0,
  }));
  const pondUniforms = {
    uPondAt: { value: ponds.map(() => new THREE.Vector4()) },
    uPondTo: { value: ponds.map(() => new THREE.Vector4()) },
  };
  const pyramidCount = [0, 0, 0];
  const pebbleCount = new Array<number>(PEBBLE_VARIANTS).fill(0);

  /** Sideways position of the road at `w`, as seen from the rider (who is at x = 0). */
  const bendAt = (w: number): number => bendOf(w) - bendOf(dist);
  /** Height of the road `d` ahead: a little roll in the dunes and the climb of the block. */
  const roadY = (d: number): number =>
    (rollOf(dist + d) - rollOf(dist)) * look.dunes + climb * d * 0.5;
  /** Ground height `x` off the rider, `d` ahead (where loose things stand). */
  const groundY = (x: number, d: number): number =>
    (settledOf(ponds, x + bendOf(dist), dist + d) - rollOf(dist)) * look.dunes +
    climb * d * 0.5 -
    0.06;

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

    // white vertex colours: the sun and the horizon then share one shader, one less to wait for
    const sunGeo = keep(new THREE.SphereGeometry(9, 24, 12));
    const white = new Float32Array(sunGeo.getAttribute('position').count * 3).fill(1);
    sunGeo.setAttribute('color', new THREE.BufferAttribute(white, 3));
    const sunDisc = new THREE.Mesh(
      sunGeo,
      keep(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })),
    );
    const haloTex = keep(
      glowTexture([
        [0, 'rgba(255,255,255,1)'],
        [0.13, 'rgba(255,245,225,.7)'],
        [0.32, 'rgba(255,232,205,.24)'],
        [1, 'rgba(255,225,195,0)'],
      ]),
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
    ripple.repeat.set(30, LAND_LENGTH / RIPPLE_TILE);
    const groundGeo = keep(
      new THREE.PlaneGeometry(300, LAND_LENGTH, high ? 90 : 56, rowsFor(high ? 108 : 72)),
    );
    groundGeo.rotateX(-Math.PI / 2);
    groundGeo.translate(0, 0, BEHIND - LAND_LENGTH / 2);
    const g = groundGeo.getAttribute('position');
    for (let i = 0; i < g.count; i++) g.setY(i, terrainOf(g.getX(i), -g.getZ(i)));
    groundGeo.computeVertexNormals();
    // broad lighter and darker reaches, so the sand is never one flat colour
    const shades = new Float32Array(g.count * 3);
    for (let i = 0; i < g.count; i++) {
      const x = g.getX(i);
      const turn = (g.getZ(i) / PERIOD) * Math.PI * 2;
      const k =
        0.94 +
        0.07 * Math.sin(turn * 2 + x * 0.05) * Math.sin(x * 0.031 + turn) +
        0.05 * Math.sin(turn * 5 - x * 0.11);
      shades.set([k, k * 0.99, k * 0.975], i * 3);
    }
    groundGeo.setAttribute('color', new THREE.BufferAttribute(shades, 3));
    const groundMat = keep(new THREE.MeshLambertMaterial({ map: ripple, vertexColors: true }));
    // the built sand never changes; the card levels it around a pond
    groundMat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, pondUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${LAND_GLSL}${POND_GLSL}`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          transformed.y = settledOf(position.y, position.x, -position.z);`,
        );
    };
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
    const roadMat = keep(
      new THREE.MeshLambertMaterial({
        // any texture: the look sets the right one before the first frame
        map: ripple,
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
    const pebbles = Array.from({ length: PEBBLE_VARIANTS }, (_, i) =>
      instanced(keep(rockGeometry(i + 20, high ? 2 : 1, 3)), stone, PEBBLE_CAPACITY),
    );
    const propMat = keep(
      new THREE.MeshLambertMaterial({ map: grain, vertexColors: true, side: THREE.DoubleSide }),
    );
    // far off it dissolves: in the colour of the air it would stand out against the far rocks
    propMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        #ifdef USE_FOG
          float grainOf = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
          if (smoothstep(0.7, 0.96, fogFactor) > grainOf) discard;
        #endif`,
      );
    };

    const patch = keep(new THREE.PlaneGeometry(2, 2));
    patch.rotateX(-Math.PI / 2);
    const shadowTex = keep(
      glowTexture([
        [0, 'rgba(24,10,18,.8)'],
        [0.45, 'rgba(24,10,18,.5)'],
        [1, 'rgba(24,10,18,0)'],
      ]),
    );
    const shadows = instanced(
      patch,
      keep(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -30,
        }),
      ),
      SHADOWS,
    );

    const grass = createGrass(high, reduced, keep);
    scene.add(grass.mesh);
    const life = createLife(quality, reduced, keep);
    scene.add(life.group);
    const range = new THREE.Mesh(
      undefined,
      keep(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })),
    );
    range.frustumCulled = false;
    scene.add(range);
    const fire = new THREE.Sprite(
      keep(
        new THREE.SpriteMaterial({
          map: haloTex,
          color: 0xff8a3c,
          fog: false,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      ),
    );
    fire.visible = false;
    scene.add(fire);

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

    let cinema: Cinema | undefined;
    if (quality === 'cinema') {
      const samples = wantsAntialias(renderPixelRatio(width, height, true)) ? 4 : 0;
      cinema = keep(
        createCinema(renderer, {
          scene,
          sun: sunDisc,
          reduced,
          samples,
          near: cam.near,
          far: cam.far,
          // beyond the horizon range (345), up to the sun (380)
          skyFrom: 365,
          hazeMax: 0.88,
          streakSide: 4.6,
        }),
      );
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
      high,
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
      roadTex: new Map(),
      seam,
      seamMat,
      rocks: [],
      pebbles,
      pyramids: [],
      shadows,
      grass,
      life,
      range,
      ranges: new Map(),
      propMat,
      landmarks: new Map(),
      fire,
      storm: undefined,
      chevrons,
      arch: undefined,
      instanced,
      stone,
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

  /** From the map, or made now and kept until the world ends. */
  function made<K, T extends object>(map: Map<K, T>, key: K, make: () => T): T {
    let v = map.get(key);
    if (!v) {
      v = make();
      map.set(key, v);
      if ('dispose' in v) s?.disposables.push(v as T & Disposable);
    }
    return v;
  }
  const backdropOf = (id: DesertLookId) => made(s!.backdrops, id, () => backdrop(DESERT[id]));
  const roadTexOf = (road: DesertRoad) =>
    made(s!.roadTex, road, () => {
      const tex = roadTexture(road);
      tex.repeat.set(1, LAND_LENGTH / ROAD_TILE);
      return tex;
    });
  /** One more step of a section's horizon; false when it is ready. */
  function rangePiece(id: DesertLookId): boolean {
    const cur = s!;
    if (cur.ranges.has(id)) return false;
    if (rangeWork?.id !== id) rangeWork = { id, pieces: horizonPieces(DESERT[id], cur.high) };
    const step = rangeWork.pieces.next();
    if (!step.done) return true;
    rangeWork = undefined;
    cur.ranges.set(id, keepLate(step.value));
    return false;
  }
  function rangeOf(id: DesertLookId): THREE.BufferGeometry {
    while (rangePiece(id));
    return s!.ranges.get(id)!;
  }
  /** One more landmark of a section; false when all of them stand ready. */
  function landmarkPiece(id: DesertLookId): boolean {
    const cur = s!;
    const list = made(cur.landmarks, id, () => []);
    if (list.length >= landmarkCount(id)) return false;
    const geo = keepLate(landmarkGeometry(id, list.length, cur.high));
    geo.computeBoundingBox();
    const m = new THREE.Mesh(geo, cur.propMat);
    m.visible = false;
    cur.scene.add(m);
    list.push(m);
    return true;
  }
  function landmarksOf(id: DesertLookId): THREE.Mesh[] {
    while (landmarkPiece(id));
    return s!.landmarks.get(id)!;
  }

  /** The driver builds the shaders on its own while the ride goes on. */
  function warm(...things: THREE.Object3D[]): void {
    if (!s) return;
    for (const o of things) {
      if (s.cinema) s.cinema.compile(o, s.scene, s.cam);
      else s.renderer.compile(o, s.cam, s.scene);
    }
  }
  const keepLate = <T extends Disposable>(d: T): T => {
    s!.disposables.push(d);
    return d;
  };
  /** One more wall rock of the canyon, then its arch. */
  function canyonPiece(): void {
    const cur = s!;
    const i = cur.rocks.length;
    if (i < ROCK_VARIANTS) {
      const geo = keepLate(rockGeometry(i, cur.high ? 7 : 4, 9));
      cur.rocks.push(cur.instanced(geo, cur.stone, ROCK_CAPACITY));
    } else if (!cur.arch) {
      cur.arch = new THREE.Mesh(keepLate(archGeometry(cur.high)), cur.propMat);
      cur.arch.visible = false;
      cur.scene.add(cur.arch);
    }
  }
  function pyramidsOf(): THREE.InstancedMesh[] {
    const cur = s!;
    if (cur.pyramids.length === 0) {
      const courses = keepLate(coursesTexture());
      courses.repeat.set(3, 3);
      const mat = keepLate(
        new THREE.MeshLambertMaterial({
          map: courses,
          color: 0xffe2b8,
          vertexColors: true,
          emissive: 0x3a1f0c,
        }),
      );
      for (const kind of [0, 1, 2] as const) {
        cur.pyramids.push(cur.instanced(keepLate(pyramidGeometry(kind)), mat, PYRAMIDS_EACH));
      }
    }
    return cur.pyramids;
  }

  function stormOf(): Storm {
    const cur = s!;
    if (!cur.storm) {
      const storm = createStorm(
        cur.high,
        cur.cinema !== undefined,
        reduced,
        cur.ground.geometry,
        (d) => {
          cur.disposables.push(d);
          return d;
        },
      );
      storm.setLook(DESERT.storm);
      cur.storm = storm;
      cur.scene.add(storm.group);
      cur.land.add(storm.drift);
      warm(storm.group, storm.drift);
      storm.group.visible = storm.drift.visible = false;
    }
    return cur.storm;
  }

  /** Builds the next section ahead of time, one piece per frame. */
  function getReady(chapters: readonly { startSec: number; look: string }[], t: number): void {
    const piece = queue.shift();
    if (piece) {
      piece();
      return;
    }
    let next: DesertLookId | undefined;
    for (const c of chapters) {
      if (c.startSec > t && c.startSec < t + AHEAD_SEC && c.look in DESERT) {
        next = c.look as DesertLookId;
        break;
      }
    }
    if (!next || next === queuedFor) return;
    const id = next;
    queuedFor = id;
    queue = [
      () => backdropOf(id),
      () => s!.renderer.initTexture(roadTexOf(DESERT[id].road)),
      ...Array.from({ length: landmarkCount(id) }, () => () => void landmarkPiece(id)),
    ];
    if (DESERT[id].range !== 'none')
      for (let i = 0; i < HORIZON_PIECES; i++) queue.push(() => void rangePiece(id));
    if (id === 'storm') queue.push(() => stormOf());
    if (id === 'dunes') queue.push(() => pyramidsOf());
    if (id === 'canyon') for (let i = 0; i <= ROCK_VARIANTS; i++) queue.push(canyonPiece);
  }

  /**
   * The first picture is sky, sand, road and horizon; what stands on the sand gets its shapes and
   * shaders in the frames after it, and then grows in. So the ride starts at once.
   */
  function begin(): void {
    const cur = s!;
    const look0 = shownLook!;
    queue.push(
      () => warm(cur.grass.mesh),
      () => warm(...cur.pebbles),
      () => warm(cur.life.group),
      () => warm(cur.shadows),
      ...Array.from({ length: landmarkCount(look0) }, () => () => void landmarkPiece(look0)),
      () => warm(...landmarksOf(look0)),
    );
  }

  function applyLook(id: DesertLookId): void {
    if (!s) return;
    shownLook = id;
    look = DESERT[id];
    s.scene.background = backdropOf(id);
    for (const [other, list] of s.landmarks)
      if (other !== id) for (const m of list) m.visible = false;
    // the start does not wait for them (see `begin`)
    if (grown > 0) landmarksOf(id);
    const range: DesertRange = look.range;
    s.range.visible = range !== 'none';
    if (range !== 'none') s.range.geometry = rangeOf(id);
    s.grass.setLook(look);
    s.life.setLook(id, look);
    const storm = id === 'storm' ? stormOf() : s.storm;
    if (storm) storm.group.visible = storm.drift.visible = id === 'storm';
    stormLevel = -1;
    s.fire.visible = false;
    s.cinema?.setFire(s.fire.position, 0);
    s.fog.color.set(look.horizon);
    s.fog.near = look.fogNear;
    s.fog.far = look.fogFar;
    s.hemi.intensity = 1.3 * look.light;
    s.sunLight.intensity = 1.8 * look.light;
    s.sunLight.color.set(look.sun);
    (s.sunDisc.material as THREE.MeshBasicMaterial).color.set(look.sun).lerp(WHITE, 0.6);
    s.halo.material.color.set(look.sun);
    s.halo.material.opacity = 1;
    s.sunDisc.position.set(id === 'canyon' ? 20 : -110, CAM_HEIGHT + look.sunHeight * 220, -380);
    // just in front of the disc, or the disc would cut a dull hole into its own glow
    s.halo.position.copy(s.sunDisc.position).multiplyScalar(0.96);
    s.stars.visible = id === 'night';
    sandColor.set(look.sand);
    s.groundMat.color.copy(sandColor);
    s.roadMat.map = roadTexOf(look.road);
    s.seam.visible = look.road === 'slabs';
    s.veilMat.color.set(look.horizon);
    if (s.cinema) {
      s.cinema.setLook(CINEMA_LOOKS[id]);
      // brighter than white, so they glow
      (s.sunDisc.material as THREE.MeshBasicMaterial).color
        .set(look.sun)
        .multiplyScalar(CINEMA_LOOKS[id].sunPower);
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

  const inPond = (x: number, d: number): boolean =>
    ponds.some((p) => p.rx > 0 && pondReach(p, x + bendOf(dist), dist + d) < POND_CLEAR);

  /** Loose stones: uneven heaps here and there, one bigger stone and its crumbs, half in the sand. */
  function stones(): void {
    if (!s) return;
    const every = 13;
    const last = Math.floor((dist + 80) / every);
    for (let k = Math.floor((dist - 12) / every); k <= last; k++) {
      // hash01(h + n): the n-th number of this slot (no closure per slot)
      const h = k * 47 + 1;
      if (hash01(h) > 0.45) continue;
      const w = (k + hash01(h + 1)) * every;
      const side = hash01(h + 2) > 0.5 ? 1 : -1;
      const off = 5.6 + hash01(h + 3) * 11;
      const n = 2 + Math.floor(hash01(h + 4) * 5);
      for (let i = 0; i < n; i++) {
        const q = h + 5 + i * 8;
        const reach = i === 0 ? 0 : 0.5 + hash01(q) * 1.6;
        const a = hash01(q + 1) * 6.28;
        const size = i === 0 ? 0.25 + hash01(q + 2) * 0.4 : 0.06 + hash01(q + 2) * 0.16;
        const d = w + Math.sin(a) * reach - dist;
        const x = bendAt(w) + side * off + Math.cos(a) * reach;
        if (inPond(x, d)) continue;
        tint.copy(sandColor).multiplyScalar(0.42 + hash01(q + 3) * 0.3);
        place(
          s.pebbles,
          pebbleCount,
          Math.floor(hash01(q + 4) * PEBBLE_VARIANTS),
          x,
          groundY(x, d) + size * 0.1,
          d,
          size * (0.9 + hash01(q + 5) * 0.7),
          size * (0.5 + hash01(q + 6) * 0.4),
          size,
          a,
          tint,
        );
      }
    }
  }

  /** A soft dark patch on the sand, away from the sun; `n` is its place in the list. */
  function shade(n: number, x: number, d: number, wide: number, tall: number): void {
    if (!s || n >= SHADOWS) return;
    const long = wide + Math.min(wide * 2.2, tall * 0.55);
    // the sun stands ahead, so shadows come towards the rider, a little to the right
    const cx = x + (long - wide) * 0.45;
    const cd = d - (long - wide) * 0.8;
    const y = groundY(cx, cd);
    normal.set(y - groundY(cx + 2, cd), 2, groundY(cx, cd + 2) - y).normalize();
    tmp.position.set(cx, y + 0.12, -cd);
    tmp.rotation.set(0, 0.42, 0);
    tmp.quaternion.premultiply(lie.setFromUnitVectors(flat, normal));
    tmp.scale.set(wide, 1, long);
    tmp.updateMatrix();
    s.shadows.setMatrixAt(n, tmp.matrix);
    shadowCount = n + 1;
  }

  /** The landmarks of the section, each at its own uneven place; the same one never twice in view. */
  function placeLandmarks(): void {
    let pondCount = 0;
    for (const p of ponds) p.rx = p.rz = 0;
    if (!s || look.landmarkEvery === 0) return;
    const list = landmarksOf(shownLook!);
    const every = look.landmarkEvery;
    for (const m of list) m.visible = false;
    s.fire.visible = false;
    s.cinema?.setFire(s.fire.position, 0);
    const first = Math.floor((dist - 22) / every);
    for (let k = first; k < first + list.length; k++) {
      const i = ((k % list.length) + list.length) % list.length;
      const m = list[i]!;
      const h = k * 29 + 11;
      const w = (k + 0.15 + hash01(h) * 0.6) * every;
      const d = w - dist;
      if (d < -14 || d > VIEW) continue;
      const box = m.geometry.boundingBox!;
      const size = 0.85 + hash01(h + 1) * 0.35;
      const wide = Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z) * size;
      const side = hash01(h + 2) > 0.5 ? 1 : -1;
      // some near, some well off; never on the road
      const far = hash01(h + 3);
      const x = bendAt(w) + side * (ROAD_WIDTH / 2 + 2 + wide + far * far * 20);
      const turn = side * (hash01(h + 4) - 0.5) * 1.2;
      const [cs, sn] = [Math.cos(turn) * size, Math.sin(turn) * size];
      const pond = landmarkPond(shownLook!, i);
      const site = pond && ponds[pondCount];
      if (pond && site) {
        pondCount += 1;
        site.x = x + pond.x * cs + pond.z * sn + bendOf(dist);
        site.w = w + pond.x * sn - pond.z * cs;
        site.level = terrainOf(site.x, site.w);
        site.turn = turn;
        site.rx = pond.rx * size;
        site.rz = pond.rz * size;
      }
      // on the lowest sand under it, so nothing hovers on a slope (a pond has its own level sand)
      const reach = wide * 0.4;
      const y = site
        ? (site.level - rollOf(dist)) * look.dunes + climb * d * 0.5 - 0.06
        : Math.min(
            groundY(x, d),
            groundY(x - reach, d),
            groundY(x + reach, d),
            groundY(x, d - reach),
            groundY(x, d + reach),
          );
      m.position.set(x, y, -d);
      // still water lies as the land does on a climb
      m.rotation.set(site ? s.land.rotation.x : 0, turn, 0);
      m.scale.setScalar(size * grown);
      m.visible = true;
      if (pond) {
        // only the palms: one patch for the lot would lie on the water
        for (const [px, pz, tall] of pond.palms) {
          const [sx, sd] = [x + px * cs + pz * sn, d + px * sn - pz * cs];
          shade(shadowCount, sx, sd, tall * size * 0.17, tall * size * 0.12);
        }
      } else {
        shade(shadowCount, x, d, wide * 0.9, box.max.y * size);
        // on the uneven sand of the storm the long shadow alone would lie apart from the rock
        if (shownLook === 'storm') shade(shadowCount, x, d, wide * 0.75, 0);
      }
      if (shownLook === 'night' && m === list[0]) {
        const [fx, fy, fz] = CAMP_FIRE;
        // the Cinematic picture lights the air itself (see `setFire`)
        s.fire.visible = !s.cinema;
        s.fire.position.set(fx, fy, fz).applyEuler(m.rotation).multiplyScalar(size).add(m.position);
        s.fire.scale.setScalar(
          13 + (reduced ? 0 : Math.sin(weather * 9) * 0.35 + Math.sin(weather * 5.3) * 0.4),
        );
        s.cinema?.setFire(s.fire.position, s.fire.scale.x * 0.5 * grown);
      }
    }
  }

  /** The canyon walls: tall layered rock on both sides, now and then a spire. */
  function walls(): void {
    if (!s) return;
    while (!s.arch) canyonPiece();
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
    const meshes = pyramidsOf();
    const first = Math.floor((dist - 40) / PYRAMID_EVERY);
    for (let k = first; k <= first + 3; k++) {
      const m = k * 53;
      const w = (k + hash01(m) * 0.55) * PYRAMID_EVERY;
      const d = w - dist;
      if (d > VIEW + 60) continue;
      const kind = ((k % 3) + 3) % 3;
      const side = hash01(m + 5) > 0.5 ? 1 : -1;
      const h = [30, 15, 23][kind]! * (0.8 + hash01(m + 2) * 0.5);
      // the rider passes right under some and sees others far off
      const near = hash01(m + 1);
      const off = h * 0.72 + 8 + near * near * 34;
      const x = bendAt(w) + side * off;
      // stands on the lowest sand under it, so no corner hangs in the air
      const half = h * 0.6;
      let foot = groundY(x, d);
      for (let i = 0; i < 4; i++) {
        foot = Math.min(foot, groundY(x + (i & 1 ? half : -half), d + (i & 2 ? half : -half)));
      }
      place(
        meshes,
        pyramidCount,
        kind,
        x,
        foot - 0.6,
        d,
        h,
        h,
        h,
        0.18 + (hash01(m + 4) - 0.5) * 0.5,
        tint.setScalar(0.88 + hash01(m + 3) * 0.12),
      );
    }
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
    if (s.storm) {
      s.storm.drift.position.set(x, y + 0.02, z);
      s.storm.drift.scale.y = look.dunes;
    }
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
    const chapters = d ? d.scenes : (frame.theme?.chapters ?? NO_CHAPTERS);
    const second = d ? d.timeSec : frame.workoutSec;
    const at = desertAt(chapters, second, now);
    if (at.look !== shownLook) applyLook(at.look);
    getReady(chapters, second);
    if (age < 0) {
      age = 0;
      begin();
    } else if (grown < 1) {
      age += dt;
      grown = Math.min(1, Math.max(0, (age - GROW_AFTER_SEC) / GROW_SEC));
    }

    slideLand();
    // the seam glows with the effort (slowly: no flicker)
    s.seamMat.opacity = 0.35 + 0.65 * frame.effortGlow;

    rockCount.fill(0);
    pebbleCount.fill(0);
    pyramidCount.fill(0);
    shadowCount = 0;

    if (grown > 0) {
      placeLandmarks();
      stones();
    }
    packPonds(
      ponds,
      pondUniforms.uPondAt.value,
      pondUniforms.uPondTo.value,
      Math.floor(dist / PERIOD) * PERIOD,
    );
    if (shownLook === 'dunes') {
      placePyramids();
      const a = d?.announce;
      placeChevrons(
        Math.round(frame.effortGlow * 10),
        a?.kind === 'road' && !reduced ? { from: announcedAt(d!), effort: a.effort } : undefined,
      );
    } else {
      s.chevrons.count = 0;
    }
    if (shownLook === 'canyon') walls();
    for (let i = 0; i < s.rocks.length; i++) flush(s.rocks[i]!, rockCount[i]!);
    for (let i = 0; i < s.pebbles.length; i++) flush(s.pebbles[i]!, pebbleCount[i]!);
    for (let i = 0; i < s.pyramids.length; i++) flush(s.pyramids[i]!, pyramidCount[i]!);
    flush(s.shadows, shadowCount);
    flush(s.chevrons, s.chevrons.count);

    // one arch over the road at a time, the next one far ahead
    // (with a script it is the gate of an effort: only there, and only when one is announced)
    const gate = d && !reduced;
    if (s.arch) {
      s.arch.visible = shownLook === 'canyon' && (!gate || d.announce?.kind === 'gate');
      if (s.arch.visible) {
        const w = gate ? announcedAt(d) : Math.ceil((dist - 14) / ARCH_EVERY) * ARCH_EVERY;
        s.arch.position.set(bendAt(w), roadY(w - dist) - 0.4, -(w - dist));
      }
    }
    blow(frame);
    s.cam.position.set(bendAt(dist), roadY(0) + CAM_HEIGHT, CAM_BACK);
    s.cam.lookAt(bendAt(dist + 16), s.cam.position.y + climb * 8, -16);
    direct(d);
    s.range.position.set(s.cam.position.x, 0, 0);
    Object.assign(lifeFrame, { dtSec: dt, dist, climb, x: bendAt(dist), grown });
    s.life.update(lifeFrame);
    if (shownLook === 'storm') s.storm?.update(stormFrame, s.cam);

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

  const lifeFrame = { dtSec: 0, dist: 0, climb: 0, bendAt, x: 0, grown: 0 };
  const stormFrame = { dtSec: 0, dist: 0, climb: 0, level: 0, gust: 0, lightning };

  /** Wind for the grass; in the storm also how thick the air is and how bright (the effort sets it). */
  function blow(frame: WorldFrame): void {
    if (!s) return;
    const { dtSec } = frame;
    if (!reduced) weather += dtSec;
    let wind = shownLook === 'dunes' ? 0.16 : 0.08;
    let light = 1;
    if (shownLook === 'storm') {
      const target = stormFor(frame.effortGlow * 10);
      if (stormLevel < 0) stormLevel = target;
      else stormLevel += (target - stormLevel) * Math.min(1, (dtSec * 3) / STORM_LAG);
      const level = stormLevel;
      const gust = 0.5 + 0.5 * Math.sin(weather * 0.9) * Math.sin(weather * 0.37 + 1);
      lightningAt(weather, lightning);
      const flash = reduced ? 0 : lightning.flash * Math.max(0, (level - 0.55) / 0.45);
      const thick = level * (0.86 + 0.14 * gust);
      s.fog.near = 40 - 32 * thick;
      s.fog.far = look.fogFar - 82 * thick;
      s.fog.color.set(look.horizon).multiplyScalar(1 - 0.42 * level + 0.2 * flash);
      s.halo.material.opacity = 1 - level;
      light = (1 - 0.22 * level) * (1 + 0.9 * flash);
      s.hemi.intensity = 1.3 * look.light * light;
      s.sunLight.intensity = 1.8 * look.light * (1 - 0.5 * level) * (1 + flash);
      wind = 0.25 + 0.75 * level * (0.75 + 0.25 * gust);
      Object.assign(stormFrame, { dtSec, dist, climb, level, gust });
    }
    s.grass.mesh.visible = grown > 0;
    s.grass.update({ dtSec, dist, climb, wind, light, grown, ponds });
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
    mesh.visible = count > 0;
    if (count === 0) return;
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
      // nothing grows in with reduced motion: it all stands from the first frame on
      grown = reduced ? 1 : 0;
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
          if (!s) return;
          if (!s.cinema) {
            await renderer.compileAsync(s.scene, s.cam);
            return;
          }
          // the benchmark judges the full picture: everything stands from its first frame on
          age = 0;
          grown = 1;
          while (!s.arch) canyonPiece();
          pyramidsOf();
          for (const id of ['dunes', 'canyon'] as const) {
            backdropOf(id);
            roadTexOf(DESERT[id].road);
            landmarksOf(id);
          }
          await s.cinema.prepare(s.scene, s.cam);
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
      // pieces still waiting belong to the scene that goes away
      queue = [];
      queuedFor = undefined;
      rangeWork = undefined;
      age = -1;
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
