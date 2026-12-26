import * as THREE from 'three';
import { segmentAt, type Segment } from '../../../domain/segments';
import { FOV_NORMAL } from '../frame';
import type { WorldQuality, WorldRenderer, WorldFrame } from '../world';
import { createRoadFollower } from '../director-player';
import { prefersReducedMotion } from './motion';
import { renderPixelRatio, watchDevicePixelRatio, wantsAntialias } from './pixel-ratio';
import { buildExtra, type Disposable, type SceneExtra } from './scenes-extras';
import { BASE_VFOV_DEG, baseVerticalFov, dashOffset, gateDepth, hash01 } from './road-model';
import { approach, scenePulse, terrainHeight, type TerrainShape } from './scenes-model';
import { bendTable, elevationTable, sampleTable, windX } from './scenes-path';
import {
  createGpuTimer,
  publishRenderStats,
  clearRenderStats,
  type GpuTimer,
} from '../render-stats';
import { SCENES, SCENE_VARIANT_COUNTS, type SceneExtraId, type SceneLook } from './scenes-registry';
import {
  workoutSeed,
  buildSceneSchedule,
  buildThemedSchedule,
  lerpLookInto,
  sceneChangeAllowed,
  sceneStateAt,
  type SceneScheduleEntry,
} from './scenes-schedule';
import { createBloom, type Bloom } from './scenes-bloom';
import { createCinema, type Cinema } from './cinema-picture';
import { neonCinemaLook, type NeonCinemaLook } from './scenes-cinema';
import {
  announceFade,
  directedRoll,
  fovShrink,
  markTilt,
  MAX_ROAD_MARKS,
  roadMarkDepths,
} from './scenes-director';
import {
  cameraRigAt,
  NO_POSE,
  type CameraPose,
  type CameraRig,
  type RigInput,
} from '../../../domain/camera-rig';
import {
  NO_FX,
  sceneFxAt,
  type FxChapter,
  type FxInput,
  type SceneFx,
} from '../../../domain/scene-kit';
import {
  ALL_LAYERS,
  lightBarDepths,
  roadHalfAt,
  roadStateAt,
  type RoadInput,
  type RoadState,
  type RoadVariant,
} from '../../../domain/living-road';
import { THEMES, lookVariant, type ThemeDef } from './scenes-themes';
import {
  applySkyLook,
  overlayMaterial,
  setHex,
  skyMaterial,
  terrainMaterial,
} from './scenes-shaders';

/**
 * "Scenes" (working name): a calm road through abstract, stylised scenes (synthwave grid valley,
 * pattern fields, aurora night, data city; registry in scenes-registry.ts, schedule in
 * scenes-schedule.ts, terrain helpers in scenes-model.ts; design note
 * .superpowers/sdd/2026-10-30-spinning-tutor-v2/road-scenes-design.md). A separate world from the
 * plain Road (road.ts), which stays as it is.
 *
 * The road is the spine: one thin continuous edge line per side in the CURRENT zone colour
 * (smooth change at block boundaries), a subtle dashed centre line, and a round gate at the start
 * of the next block, the only preview of the next block's colour. The road follows the terrain:
 * climbs rise toward the horizon and lift the side terrain, recovery runs down into a valley.
 * Effort drives the scene's intensity (pattern pulse, light strips, aurora brightness), sprints
 * add speed streaks. Scene changes wash the view in light while the rider passes the gate.
 * `low` quality: fewer road sections, coarser terrain, fewer extras, no glow, fewer streaks.
 * Reduced motion: nothing streams or animates; scenes still change with fades.
 * With a director script (WorldFrame.director) the script sets the speed and moves the camera, the
 * gate stands where an announced effort starts and marks on the road announce the others.
 * Quality `cinema` draws the same world through cinema-picture (glow, mist, shafts, motes, streaks,
 * a wet road; looks in scenes-cinema); the other qualities know nothing of it.
 */

const CAM_HEIGHT = 4;
/** Scene Kit PostFX: the vignette of a look is at least this strong, and never above this. */
const VIGNETTE_MIN = 0.12;
const VIGNETTE_MAX = 0.75;
/** SK0: at most this many light bars, drawn up to this depth, each this long (world units). */
const MAX_LIGHT_BARS = 24;
/** A chevron bar is two arms (instances); this many instances at most. */
const MAX_BAR_INSTANCES = MAX_LIGHT_BARS * 2;
/** Angle of the arms of a chevron bar, radians (they sweep back from the centre line). */
const CHEVRON_ANGLE = 0.85;
const LIGHT_BAR_VIEW = 160;
const LIGHT_BAR_LENGTH = 1.8;
/** Marks of an announced effort (director script) fade out toward this depth. */
const MARK_VIEW = 300;
/** Scene Kit: how high a `lift` moment or a `rise` transition takes the camera, world units. */
const LIFT_HEIGHT = 10;
/** Scene Kit SK3: the grade (slopeTarget) that counts as a full climb, and how fast a rig is eased in. */
const CLIMB_FULL = 0.15;
const RIG_EASE = 1.2;
/** Scene Kit: strongest soft wash of a `glow` moment and darkest dip of a `dark` transition. */
const GLOW_WASH = 0.5;
/** Scene Kit: an `ignite` moment also swells the pulse and adds a faint wash of light. */
const IGNITE_BEAT = 0.45;
const IGNITE_WASH = 0.12;
const DARK_WASH = 0.85;
const ROAD_HALF = 5.4;
/** Farthest depth the road and gate are drawn to; the terrain goes a little farther. */
const VIEW = 560;
const TERRAIN_VIEW = 720;
const NEAR_DEPTH = 0.5;
const LOOK_AHEAD = 30;
/** The camera pitches by this share of the road's rise ahead (the rest reads as the hill). */
const PITCH_SHARE = 0.6;
/** Bank into bends: roll per unit of lateral acceleration (speed² · curvature), capped. */
const BANK_PER_ACCEL = 0.05;
const MAX_BANK = 0.12;
/** Elevation table step (world units) on high / low quality. */
const PROFILE_STEP_HIGH = 8;
const PROFILE_STEP_LOW = 12;
const HORIZON_LANDSCAPE = 0.45;
const HORIZON_PORTRAIT = 0.4;

const EDGE_INNER = 0.935;
const EDGE_OUTER = 0.985;
const GLOW_INNER = 0.7;
const GLOW_OUTER = 1.32;
const DASH_PERIOD = 10.4;
const DASH_LENGTH = 4.2;
const DASH_HALF = 0.07;
const GATE_RADIUS = ROAD_HALF * 1.05;
const GATE_CENTER_Y = GATE_RADIUS * 0.82;
const GATE_TUBE = 0.16;
const FOG_NEAR = 40;
const CAM_NEAR = 0.3;
const CAM_FAR = 1500;
/** Cinematic: how much brighter than their colour the edge lines, the marks and the gate shine. */
const EDGE_POWER = 1.5;
/** Cinematic: the painted glow beside the edges leaves most of the work to the real one. */
const GLOW_SHARE = 0.3;
const MARK_POWER = 1.8;
const GATE_POWER = 2.2;
/** Cinematic: how far off the sun of the shafts stands (only its direction counts). */
const SUN_FAR = 900;

const RIBBON_SEGMENTS_HIGH = 150;
const RIBBON_SEGMENTS_LOW = 80;
const TERRAIN_ROWS_HIGH = 110;
const TERRAIN_ROWS_LOW = 60;
const TERRAIN_COLS_HIGH = [0, 4, 9, 15, 23, 33, 46, 63, 84, 110, 142, 180, 225, 280, 340];
const TERRAIN_COLS_LOW = [0, 9, 23, 46, 84, 142, 225, 340];
const STREAKS_HIGH = 160;
const STREAKS_LOW = 70;
const STREAK_VIEW = 240;

export interface ScenesOptions {
  /** Static scene (no streaming); defaults to the prefers-reduced-motion media query. */
  reducedMotion?: boolean;
}

/** One strip along the road between two lateral offsets (fractions of ROAD_HALF). */
interface Strip {
  inner: number;
  outer: number;
  lift: number;
}

/** One mesh (one draw call) holding one or more strips that share a material. */
interface Ribbon {
  mesh: THREE.Mesh;
  pos: Float32Array;
  strips: readonly Strip[];
}

interface Streak {
  x: number;
  y: number;
  depth: number;
}

interface Scene3D {
  renderer: THREE.WebGLRenderer;
  gpuTimer?: GpuTimer;
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
  fog: THREE.Fog;
  bgScene: THREE.Scene;
  overlayScene: THREE.Scene;
  flatCam: THREE.OrthographicCamera;
  sky: ReturnType<typeof skyMaterial>;
  wash: ReturnType<typeof overlayMaterial>;
  terrain: THREE.Mesh;
  terrainMat: ReturnType<typeof terrainMaterial>;
  terrainPos: Float32Array;
  terrainGrid: Float32Array;
  terrainCols: number[];
  terrainDepths: Float32Array;
  road: THREE.MeshBasicMaterial;
  ribbons: Ribbon[];
  ribbonDepths: Float32Array;
  edge: THREE.MeshBasicMaterial;
  glow?: THREE.MeshBasicMaterial;
  dashes: THREE.InstancedMesh;
  dashMat: THREE.MeshBasicMaterial;
  dashCount: number;
  /** SK0: light bars across the road on the beat (instanced, one draw call). */
  bars: THREE.InstancedMesh;
  gate: THREE.Group;
  gateSolid: THREE.MeshBasicMaterial;
  gateFill: THREE.MeshBasicMaterial;
  streaks: THREE.LineSegments;
  streakMat: THREE.LineBasicMaterial;
  streakPos: Float32Array;
  streakData: Streak[];
  extras: Map<SceneExtraId, SceneExtra>;
  high: boolean;
  /** Only at the `cinema` quality. */
  cinema: Cinema | undefined;
  /** Where the light shafts come from (an empty object, the sun itself is in the sky picture). */
  sun: THREE.Object3D;
  /** Owned by the scene for its whole life (geometries, materials, textures). */
  disposables: Disposable[];
  unwatchDpr(): void;
}

const isPortrait = (w: number, h: number): boolean => h > w;
const horizonFraction = (w: number, h: number): number =>
  isPortrait(w, h) ? HORIZON_PORTRAIT : HORIZON_LANDSCAPE;

/** Soft horizontal falloff (glow ribbon) or vertical ramp (gate fill). */
function rampTexture(kind: 'vertical' | 'soft'): THREE.CanvasTexture | null {
  const c = document.createElement('canvas');
  c.width = kind === 'soft' ? 64 : 4;
  c.height = kind === 'soft' ? 4 : 64;
  const g = c.getContext('2d');
  if (!g) return null;
  const grad =
    kind === 'soft'
      ? g.createLinearGradient(0, 0, c.width, 0)
      : g.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  if (kind === 'soft') {
    grad.addColorStop(0.5, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
  } else {
    grad.addColorStop(1, 'rgba(255,255,255,1)');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function stripIndex(segments: number, columns = 2): number[] {
  const idx: number[] = [];
  for (let i = 0; i < segments; i++) {
    for (let c = 0; c < columns - 1; c++) {
      const a = i * columns + c;
      const b = a + columns;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return idx;
}

export function createScenes(opts: ScenesOptions = {}): WorldRenderer {
  let s: Scene3D | undefined;
  let renderScale = 1;
  let width = 1;
  let height = 1;
  let viewOffsetX = 0;
  let reduced = false;

  // smoothed state; the road starts already rolling like the tunnel
  let dist = 0;
  let speed = 12;
  let fov = BASE_VFOV_DEG;
  /** Director script: degrees its shot adds to the field of view, and the script's road. */
  let shotFov = 0;
  const follower = createRoadFollower();
  let appliedFov = NaN;
  let bank = 0;
  let seed = 0;
  let profile = new Float32Array(0);
  let bendT = new Float32Array(0);
  /** Look's bend / hills factors for this frame (read by the road closures). */
  let bendK = 1;
  let profileStep = PROFILE_STEP_HIGH;
  let intensity: number | undefined;
  let sprint = 0;
  /** Scenery speed factor of the look (eased) and the phase (cycles) of the beat pulse. */
  let speedMul = 1;
  let beatPhase = 0;
  let beat = 0;
  let time = 0;
  let edgeReady = false;
  const edgeColor = new THREE.Color();
  const washColor = new THREE.Color();
  const white = new THREE.Color(0xffffff);

  let scheduleFor: readonly Segment[] | undefined;
  /** Scene Kit state, rebuilt with the schedule. */
  let blockStarts = new Map<string, number>();
  let fxChapters: readonly FxChapter[] = [];
  let hasKit = false;
  /** Made on first use, disposed with the scene. */
  let bloom: Bloom | undefined;
  let cinemaLook: NeonCinemaLook | undefined;
  const cinemaFrame = { dtSec: 0, dist: 0, speed: 0, rush: 0 };
  const rigInput: RigInput = {
    rig: undefined,
    chapterSec: 0,
    timeSec: 0,
    climb: 0,
    reducedMotion: false,
  };
  const rigTarget: CameraPose = { ...NO_POSE };
  const rigPose: CameraPose = { ...NO_POSE };
  const fxOut: SceneFx = { ...NO_FX };
  const fxInput: FxInput = {
    chapters: [],
    workoutSec: 0,
    blockStart: (id) => blockStarts.get(id),
    music: undefined,
  };
  const roadInput: RoadInput = {
    layers: ALL_LAYERS,
    variant: 'classic',
    music: undefined,
    workoutSec: 0,
    rpm: 85,
    effort: 0,
    reducedMotion: false,
  };
  const roadOut = roadStateAt(roadInput);
  const barDepths = new Float32Array(MAX_LIGHT_BARS);
  const markDepths = new Float32Array(MAX_ROAD_MARKS);
  const barColor = new THREE.Color();
  const barTint = new THREE.Color();
  const tintA = new THREE.Color();
  const tintB = new THREE.Color();
  let scheduleTheme: WorldFrame['theme'];
  let scheduleScenes: readonly { startSec: number; look: string }[] | undefined;
  let activeTheme: ThemeDef | undefined;
  let schedule: SceneScheduleEntry[] = [];

  const tmp = new THREE.Object3D();
  tmp.rotation.order = 'YXZ';
  // per-frame road sampling state: closures are created once, not per update()
  let frameX0 = 0;
  const roadX = (d: number): number =>
    windX(dist + d, seed, bendK * sampleTable(bendT, profileStep, d)) - frameX0;
  const roadY = (d: number): number => sampleTable(profile, profileStep, d);
  const yawAt = (d: number): number => -Math.atan(roadX(d + 0.5) - roadX(d - 0.5));
  const shape: TerrainShape = { height: 0, flat: 0, rise: 0, roughness: 0, terrace: 0 };
  const lookBuf: Record<string, number | string> = {};
  const extraFrame = {
    dist: 0,
    time: 0,
    intensity: 0,
    hot: 0,
    beat: 0,
    look: lookBuf as unknown as SceneLook,
    roadX,
    roadY,
    fogNear: FOG_NEAR,
  };
  const colorCache = new Map<string, THREE.Color>();
  const parsed = (hex: string): THREE.Color => {
    let c = colorCache.get(hex);
    if (!c) {
      // colorAtDepth yields arbitrary strings: keep the cache bounded
      if (colorCache.size >= 64) colorCache.clear();
      c = new THREE.Color(hex);
      colorCache.set(hex, c);
    }
    return c;
  };

  /** Fov (sprint widening relative to 70°) and both view offsets: x for the HUD, y for the horizon. */
  function applyProjection(): void {
    if (!s) return;
    const { cam } = s;
    cam.aspect = width / height;
    cam.fov = baseVerticalFov(width / height) * (fov / BASE_VFOV_DEG) + shotFov;
    const shiftY = height * (0.5 - horizonFraction(width, height));
    cam.setViewOffset(width, height, width * viewOffsetX, shiftY, width, height);
    s.sky.uniforms.uAspect.value = width / height;
    s.wash.uniforms.uAspect.value = width / height;
    appliedFov = fov + shotFov;
  }

  function makeRibbon(
    segments: number,
    strips: readonly Strip[],
    mat: THREE.Material,
    order: number,
    created: Disposable[],
    extra?: (geo: THREE.BufferGeometry) => void,
  ): Ribbon {
    const per = (segments + 1) * 2;
    const pos = new Float32Array(strips.length * per * 3);
    const geo = new THREE.BufferGeometry();
    created.push(geo);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const one = stripIndex(segments);
    const idx: number[] = [];
    for (let k = 0; k < strips.length; k++) for (const v of one) idx.push(v + k * per);
    geo.setIndex(idx);
    extra?.(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    return { mesh, pos, strips };
  }

  function build(
    renderer: THREE.WebGLRenderer,
    quality: WorldQuality,
    created: Disposable[],
  ): Scene3D {
    const high = quality !== 'low';
    const cinematic = quality === 'cinema';
    renderer.setPixelRatio(renderPixelRatio(width, height, high, undefined, renderScale));
    renderer.setSize(width, height, false);
    renderer.autoClear = false;

    const flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    created.push(quadGeo);
    const bgScene = new THREE.Scene();
    const sky = skyMaterial(cinematic);
    sky.uniforms.uDetail.value = high ? 2 : 1;
    created.push(sky);
    const skyQuad = new THREE.Mesh(quadGeo, sky);
    skyQuad.frustumCulled = false;
    bgScene.add(skyQuad);
    const overlayScene = new THREE.Scene();
    const wash = overlayMaterial();
    created.push(wash);
    const washQuad = new THREE.Mesh(quadGeo, wash);
    washQuad.frustumCulled = false;
    overlayScene.add(washQuad);

    const scene = new THREE.Scene();
    const fog = new THREE.Fog(0x000000, FOG_NEAR, 600);
    scene.fog = fog;
    const cam = new THREE.PerspectiveCamera(BASE_VFOV_DEG, width / height, CAM_NEAR, CAM_FAR);
    cam.position.set(0, CAM_HEIGHT, 0);

    // terrain: a height field around the road, columns at fixed offsets from the road centre
    const half = high ? TERRAIN_COLS_HIGH : TERRAIN_COLS_LOW;
    const terrainCols = [
      ...half
        .slice(1)
        .map((x) => -x)
        .reverse(),
      ...half,
    ];
    const rows = high ? TERRAIN_ROWS_HIGH : TERRAIN_ROWS_LOW;
    const terrainDepths = new Float32Array(rows + 1);
    for (let i = 0; i <= rows; i++) {
      const u = i / rows;
      terrainDepths[i] = NEAR_DEPTH + (TERRAIN_VIEW - NEAR_DEPTH) * u * u;
    }
    const nCols = terrainCols.length;
    const terrainPos = new Float32Array((rows + 1) * nCols * 3);
    const terrainGrid = new Float32Array((rows + 1) * nCols * 3);
    const terrainGeo = new THREE.BufferGeometry();
    created.push(terrainGeo);
    terrainGeo.setAttribute('position', new THREE.BufferAttribute(terrainPos, 3));
    terrainGeo.setAttribute('aGrid', new THREE.BufferAttribute(terrainGrid, 3));
    terrainGeo.setIndex(stripIndex(rows, nCols));
    const terrainMat = terrainMaterial(cinematic);
    terrainMat.side = THREE.DoubleSide;
    created.push(terrainMat);
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.frustumCulled = false;
    terrain.renderOrder = 0;
    scene.add(terrain);

    profileStep = high ? PROFILE_STEP_HIGH : PROFILE_STEP_LOW;
    profile = new Float32Array(Math.ceil(TERRAIN_VIEW / profileStep) + 2);
    bendT = new Float32Array(profile.length);
    const segs = high ? RIBBON_SEGMENTS_HIGH : RIBBON_SEGMENTS_LOW;
    const ribbonDepths = new Float32Array(segs + 1);
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      ribbonDepths[i] = NEAR_DEPTH + (VIEW - NEAR_DEPTH) * u * u;
    }
    const road = new THREE.MeshBasicMaterial({
      color: 0x101018,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
    });
    if (cinematic) {
      // alpha 0 tells the Cinematic picture that this is the wet road
      road.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          '#include <dithering_fragment>\n  gl_FragColor.a = 0.0;',
        );
      };
    }
    created.push(road);
    const edge = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -8,
    });
    created.push(edge);
    const ribbons = [
      makeRibbon(segs, [{ inner: -1, outer: 1, lift: 0 }], road, 1, created),
      // both edge lines share a material and render order: one mesh, one draw call
      makeRibbon(
        segs,
        [
          { inner: -EDGE_OUTER, outer: -EDGE_INNER, lift: 0.01 },
          { inner: EDGE_INNER, outer: EDGE_OUTER, lift: 0.01 },
        ],
        edge,
        4,
        created,
      ),
    ];
    let glow: THREE.MeshBasicMaterial | undefined;
    if (high) {
      const soft = rampTexture('soft');
      if (soft) created.push(soft);
      glow = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: soft,
        vertexColors: true,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -6,
      });
      created.push(glow);
      // u across the strip for the soft texture; brightness fades with depth (fixed per section)
      const glowAttrs = (geo: THREE.BufferGeometry): void => {
        const uv = new Float32Array((segs + 1) * 4 * 2);
        const col = new Float32Array((segs + 1) * 6 * 2);
        for (let k = 0; k < 2; k++) {
          for (let i = 0; i <= segs; i++) {
            const n = k * (segs + 1) + i;
            uv.set([0, 0.5, 1, 0.5], n * 4);
            const fade = Math.max(0, 1 - (ribbonDepths[i] ?? 0) / 220);
            col.fill(fade * fade, n * 6, n * 6 + 6);
          }
        }
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      };
      ribbons.push(
        makeRibbon(
          segs,
          [
            { inner: -GLOW_OUTER, outer: -GLOW_INNER, lift: 0.005 },
            { inner: GLOW_INNER, outer: GLOW_OUTER, lift: 0.005 },
          ],
          glow,
          3,
          created,
          glowAttrs,
        ),
      );
    }
    for (const r of ribbons) scene.add(r.mesh);

    const quad = new THREE.PlaneGeometry(1, 1);
    quad.rotateX(-Math.PI / 2);
    created.push(quad);
    const dashCount = Math.ceil(VIEW / DASH_PERIOD) + 1;
    const dashMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -8,
    });
    created.push(dashMat);
    const dashes = new THREE.InstancedMesh(quad, dashMat, dashCount);
    created.push(dashes);
    dashes.frustumCulled = false;
    dashes.renderOrder = 5;
    scene.add(dashes);
    // SK0: light bars across the road (off until the living road asks for them)
    const barMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      // additive light fogged toward the dark sky would vanish: the bars fade by depth instead
      fog: false,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -16,
    });
    created.push(barMat);
    const bars = new THREE.InstancedMesh(quad, barMat, MAX_BAR_INSTANCES + MAX_ROAD_MARKS * 2);
    created.push(bars);
    bars.frustumCulled = false;
    bars.renderOrder = 5;
    bars.count = 0;
    bars.setColorAt(0, new THREE.Color(0xffffff));
    scene.add(bars);

    // gate: a ring over the road, a stripe across the road and a translucent round fill
    const gate = new THREE.Group();
    const gateSolid = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      fog: false,
    });
    created.push(gateSolid);
    const ringGeo = new THREE.TorusGeometry(GATE_RADIUS, GATE_TUBE, 8, high ? 72 : 40);
    created.push(ringGeo);
    const ring = new THREE.Mesh(ringGeo, gateSolid);
    ring.position.set(0, GATE_CENTER_Y, 0);
    gate.add(ring);
    const stripe = new THREE.Mesh(quad, gateSolid);
    stripe.scale.set(ROAD_HALF * 2, 1, 0.9);
    stripe.position.set(0, 0.03, -0.45);
    gate.add(stripe);
    const fillTex = rampTexture('vertical');
    if (fillTex) created.push(fillTex);
    const gateFill = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: fillTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    created.push(gateFill);
    const fillGeo = new THREE.CircleGeometry(GATE_RADIUS, high ? 72 : 40);
    created.push(fillGeo);
    const fill = new THREE.Mesh(fillGeo, gateFill);
    fill.position.set(0, GATE_CENTER_Y, 0);
    gate.add(fill);
    gate.visible = false;
    gate.renderOrder = 11;
    scene.add(gate);

    // sprint streaks: short lines rushing past beside and above the road
    const nStreaks = high ? STREAKS_HIGH : STREAKS_LOW;
    const streakPos = new Float32Array(nStreaks * 6);
    const streakGeo = new THREE.BufferGeometry();
    created.push(streakGeo);
    streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
    const streakMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    created.push(streakMat);
    const streaks = new THREE.LineSegments(streakGeo, streakMat);
    streaks.frustumCulled = false;
    streaks.renderOrder = 12;
    streaks.visible = false;
    scene.add(streaks);
    const streakData: Streak[] = [];
    for (let i = 0; i < nStreaks; i++) {
      const side = hash01(i * 3) < 0.5 ? -1 : 1;
      streakData.push({
        x: side * (ROAD_HALF * 1.4 + hash01(i * 3 + 1) * 22),
        y: 0.4 + hash01(i * 3 + 2) * 12,
        depth: hash01(i + 500) * STREAK_VIEW,
      });
    }

    const sun = new THREE.Object3D();
    let cinema: Cinema | undefined;
    if (cinematic) {
      const samples = wantsAntialias(renderPixelRatio(width, height, true)) ? 4 : 0;
      cinema = createCinema(renderer, {
        scene,
        sun,
        reduced,
        samples,
        near: CAM_NEAR,
        far: CAM_FAR,
        skyFrom: TERRAIN_VIEW + 80,
        hazeMax: 0.5,
        streakSide: ROAD_HALF * 1.25,
        shining: true,
        wet: true,
      });
      created.push(cinema);
      // after everything solid, see skyMaterial
      skyQuad.renderOrder = 100;
      scene.add(skyQuad);
    }

    const out: Scene3D = {
      renderer,
      scene,
      cam,
      fog,
      bgScene,
      overlayScene,
      flatCam,
      sky,
      wash,
      terrain,
      terrainMat,
      terrainPos,
      terrainGrid,
      terrainCols,
      terrainDepths,
      road,
      ribbons,
      ribbonDepths,
      edge,
      dashes,
      dashMat,
      dashCount,
      bars,
      gate,
      gateSolid,
      gateFill,
      streaks,
      streakMat,
      streakPos,
      streakData,
      extras: new Map(),
      high,
      cinema,
      sun,
      disposables: created,
      unwatchDpr: () => undefined,
    };
    if (glow) out.glow = glow;
    if (high) {
      out.unwatchDpr = watchDevicePixelRatio(() => {
        renderer.setPixelRatio(renderPixelRatio(width, height, true, undefined, renderScale));
        renderer.setSize(width, height, false);
      });
    }
    return out;
  }

  function extraFor(id: SceneExtraId): SceneExtra | undefined {
    if (!s) return undefined;
    let e = s.extras.get(id);
    if (!e) {
      e = buildExtra(id, s.high, s.disposables, s.cinema !== undefined);
      s.extras.set(id, e);
      s.scene.add(e.object);
    }
    return e;
  }

  /** One light bar at depth `d`, straight or a V of two arms, as instances from `n` on, its far side lifted by `tilt`; returns the next. */
  function placeBar(n: number, d: number, half: number, chevron: boolean, tilt = 0): number {
    if (!s) return n;
    for (let arm = 0; arm < (chevron ? 2 : 1); arm++) {
      if (chevron) {
        // the arms meet on the centre line and sweep back toward the edges
        const side = arm === 0 ? -1 : 1;
        const y = roadY(d) + 0.06 + LIGHT_BAR_LENGTH * 0.7 * Math.sin(tilt);
        tmp.position.set(roadX(d) + side * half * 0.42, y, -d - half * 0.35);
        tmp.rotation.set(tilt, yawAt(d) + side * CHEVRON_ANGLE, 0);
        tmp.scale.set(half * 1.1, 1, LIGHT_BAR_LENGTH * 1.4);
      } else {
        tmp.position.set(roadX(d), roadY(d) + 0.06, -d);
        tmp.rotation.set(0, yawAt(d), 0);
        tmp.scale.set(half * 1.84, 1, LIGHT_BAR_LENGTH);
      }
      tmp.updateMatrix();
      s.bars.setMatrixAt(n, tmp.matrix);
      s.bars.setColorAt(n, barTint);
      n++;
    }
    return n;
  }

  function update(frame: WorldFrame): void {
    if (!s) return;
    const { cam, ribbons, ribbonDepths, dashes, gate } = s;
    const dt = frame.dtSec;
    const d = frame.director;
    // with a script the picture runs on its smooth time; reduced motion keeps the usual camera
    const sec = d ? d.timeSec : frame.workoutSec;
    const shot = reduced ? undefined : d?.shot;
    const announce = reduced ? undefined : d?.announce;

    // the speed keeps following the effort even when static: colorAtDepth depends on it
    if (d) speed = follower.step(d, dt, speed, dist);
    else speed += (frame.speedTarget - speed) * Math.min(1, dt * 1.5);
    const intensityTarget = Math.min(1, Math.max(0, (frame.effortGlow - 0.2) / 0.7));
    intensity =
      intensity === undefined ? intensityTarget : approach(intensity, intensityTarget, dt, 0.8);
    const sprinting = frame.fovTarget > FOV_NORMAL || frame.effortGlow >= 0.8;
    if (!reduced) {
      time += dt;
      // a script widens the view itself
      fov += ((d ? FOV_NORMAL : frame.fovTarget) - fov) * Math.min(1, dt * 2);
      sprint = approach(sprint, sprinting ? 1 : 0, dt, 1.2);
    }
    shotFov = shot?.fov ?? 0;
    if (Math.abs(fov + shotFov - appliedFov) > 1e-3) applyProjection();

    // which scene / variant (pure schedule keyed to the workout time)
    if (
      scheduleFor !== frame.segments ||
      scheduleTheme !== frame.theme ||
      scheduleScenes !== d?.scenes
    ) {
      scheduleScenes = d?.scenes;
      scheduleFor = frame.segments;
      scheduleTheme = frame.theme;
      const themeDef = frame.theme ? THEMES[frame.theme.id] : undefined;
      activeTheme = themeDef;
      if (themeDef && frame.theme) {
        // an Experience theme: its chapters decide the look, only at song boundaries
        // (with a director script its scenes do)
        const chapters = (d?.scenes ?? frame.theme.chapters).map((c) => ({
          startSec: c.startSec,
          variant: lookVariant(themeDef, c.look),
        }));
        schedule = buildThemedSchedule(frame.segments, chapters);
      } else {
        schedule = buildSceneSchedule(frame.segments, { variantCounts: SCENE_VARIANT_COUNTS });
      }
      seed = workoutSeed(frame.segments);
      // Scene Kit: the chapters' moments and transitions (only present with the flag). A
      // transition is dropped where the schedule refuses the change (sprint, effort 9+).
      blockStarts = new Map();
      for (const sg of frame.segments) {
        if (!blockStarts.has(sg.blockId)) blockStarts.set(sg.blockId, sg.startSec);
      }
      fxChapters = (frame.theme?.chapters ?? []).map((c, i) => {
        if (i === 0 || !c.transition || sceneChangeAllowed(frame.segments, c.startSec)) return c;
        const { transition: _drop, ...rest } = c;
        void _drop;
        return rest;
      });
      hasKit = fxChapters.some(
        (c) =>
          (c.moments?.length ?? 0) > 0 ||
          c.transition !== undefined ||
          c.camera !== undefined ||
          c.road !== undefined,
      );
      fxInput.chapters = fxChapters;
    }
    const st = sceneStateAt(schedule, sec);
    // (one input and one result object are reused: nothing is allocated per frame)
    fxInput.workoutSec = sec;
    fxInput.music = frame.music;
    const fx: SceneFx = hasKit ? sceneFxAt(fxInput, fxOut) : NO_FX;
    // reduced motion: light only, no fly-overs and no change of pace
    // (with a script the camera is the script's: no lifts and no chapter rigs on top of its shots)
    const camLift = reduced || shot ? 0 : fx.lift;
    const calm = reduced ? 0 : fx.calm;
    // SK0, the living road (only when the frame asks for it: sceneKit flag or the preview)
    const seg = frame.segments[segmentAt(frame.segments as Segment[], sec)];
    // (one input and one state object are reused: nothing is allocated per frame)
    let roadState: RoadState | undefined;
    let chapterRoad: RoadVariant | undefined;
    if (hasKit) {
      for (const c of fxChapters) if (c.startSec <= sec) chapterRoad = c.road;
    }
    if (frame.road) {
      roadInput.layers = frame.road;
      roadInput.variant = frame.road.variant ?? chapterRoad ?? 'classic';
      roadInput.music = frame.music;
      roadInput.workoutSec = sec;
      roadInput.rpm = seg?.rpm ?? 85;
      roadInput.effort = frame.effortGlow;
      roadInput.reducedMotion = reduced;
      roadState = roadStateAt(roadInput, roadOut);
    }
    // an `ignite` moment lights the scene up above what the effort alone gives
    const lit = Math.min(1, (intensity ?? 0) + 0.6 * fx.ignite);
    const def = activeTheme ? activeTheme.scene : (SCENES[st.scene] ?? SCENES[0]);
    if (!def) return;
    const fromLook = def.variants[st.fromVariant] ?? def.variants[0];
    const toLook = def.variants[st.toVariant] ?? fromLook;
    if (!fromLook || !toLook) return;
    const look: SceneLook =
      st.variantMix >= 1
        ? toLook
        : lerpLookInto(lookBuf as unknown as SceneLook, fromLook, toLook, st.variantMix);
    // `construct` is an enum id, not a quantity: lerping it would sweep through unrelated
    // constructions (gate -> city passes corridor, terraces...), so it snaps at the midpoint
    if (look === (lookBuf as unknown as SceneLook)) {
      look.construct = st.variantMix < 0.5 ? fromLook.construct : toLook.construct;
    }

    // the look sets how fast the scenery streams (eased, so a chapter change never jerks) and how
    // strongly it pulses; both are off under reduced motion
    speedMul = reduced ? 1 : approach(speedMul, look.speedMul * (1 - 0.8 * calm), dt, 0.6);
    // a script gives the speed of the road itself
    const vspeed = d ? speed : speed * speedMul;
    if (!reduced) {
      dist += vspeed * dt;
      beatPhase += dt * look.pulseHz;
      if (beatPhase > 1e4) beatPhase -= 1e4;
      // with a music clock the swell peaks on the song's beat, else on the look's own sine
      beat =
        (scenePulse(look.pulse, lit, beatPhase, frame.music) + IGNITE_BEAT * fx.ignite) *
        (1 - calm);
    } else {
      beat = 0;
    }

    // road geometry ahead: curves and elevation relative to the camera
    // (scenes-path: winding bends, rolling crests and dips, block grades integrated ahead;
    // under reduced motion the profile ignores the workout so the scene stays still)
    bendK = look.bend;
    bendTable(reduced ? [] : frame.segments, reduced ? 0 : sec, vspeed, profileStep, bendT);
    frameX0 = windX(dist, seed, bendK * (bendT[0] ?? 1));
    elevationTable(
      reduced ? [] : frame.segments,
      reduced ? 0 : sec,
      vspeed,
      dist,
      seed,
      profileStep,
      profile,
      look.hills,
    );

    // camera: pitches with the slope ahead, banks gently into bends
    const lookY = roadY(LOOK_AHEAD) * PITCH_SHARE;
    // a `lift` moment (or a `rise` transition) raises the camera above the road and back; a camera
    // rig of the chapter (SK3) sits it lower or higher, sways it or tilts it up a climb
    let rig: CameraRig | undefined;
    let rigStart = 0;
    if (hasKit && !shot) {
      for (const c of fxChapters) {
        if (c.startSec <= sec) {
          rig = c.camera;
          rigStart = c.startSec;
        }
      }
    }
    rigInput.rig = rig;
    rigInput.chapterSec = sec - rigStart;
    rigInput.timeSec = sec;
    rigInput.climb = Math.min(1, frame.slopeTarget / CLIMB_FULL);
    rigInput.reducedMotion = reduced;
    cameraRigAt(rigInput, rigTarget);
    const k = Math.min(1, dt * RIG_EASE);
    rigPose.height += (rigTarget.height - rigPose.height) * k;
    rigPose.lateral += (rigTarget.lateral - rigPose.lateral) * k;
    rigPose.lookUp += (rigTarget.lookUp - rigPose.lookUp) * k;
    rigPose.roll += (rigTarget.roll - rigPose.roll) * k;
    const liftY = LIFT_HEIGHT * camLift + rigPose.height;
    // the script's shot moves the camera and the point it looks at together, so the horizon stays;
    // only its look-up tilts the view
    const shotX = shot?.side ?? 0;
    const shotY = shot?.height ?? 0;
    const shotUp = shot?.lookUp ?? 0;
    cam.position.set(rigPose.lateral + shotX, CAM_HEIGHT + liftY + shotY, 0);
    cam.lookAt(
      roadX(LOOK_AHEAD) + shotX,
      CAM_HEIGHT + lookY + rigPose.lookUp + shotY + shotUp,
      -LOOK_AHEAD,
    );
    if (!reduced) {
      const curvature = (roadX(30) - 2 * roadX(20) + roadX(10)) / 100;
      const bankTarget = Math.max(
        -MAX_BANK,
        Math.min(MAX_BANK, -BANK_PER_ACCEL * curvature * vspeed * vspeed),
      );
      bank = approach(bank, bankTarget, dt, 1.5);
    }
    const roll = shot ? directedRoll(bank + rigPose.roll, shot.roll) : bank + rigPose.roll;
    cam.rotateZ(roll);
    const pitch = Math.atan((lookY + rigPose.lookUp + shotUp - liftY) / LOOK_AHEAD);
    const halfFov = (cam.fov * Math.PI) / 360;
    const sky = s.sky.uniforms;
    applySkyLook(sky, look);
    if (s.cinema) {
      // changes with the construction, while the change itself is covered
      const variant = st.variantMix < 0.5 ? st.fromVariant : st.toVariant;
      const next = neonCinemaLook(activeTheme?.lookNames[variant]);
      if (next !== cinemaLook) {
        cinemaLook = next;
        s.cinema.setLook(next);
      }
      sky.uHot.value = next.sunPower;
      s.terrainMat.uniforms.uHot.value = next.lines;
    }
    const level = 1 - horizonFraction(width, height);
    sky.uHorizonY.value = level - (0.5 * Math.tan(pitch)) / Math.tan(halfFov);
    sky.uRoll.value = roll;
    sky.uPivot.value.set(0.5 - viewOffsetX, level);
    let { sunX, sunY } = look;
    if (shot) {
      // the sun grows and shrinks with the script's field of view like everything else
      const k = fovShrink(cam.fov - shotFov, cam.fov);
      sunX = 0.5 + (sunX - 0.5) * k;
      sunY *= k;
      sky.uSunSize.value *= k;
      sky.uSunY.value = sunY;
    }
    sky.uSunX.value = sunX - viewOffsetX;
    sky.uTime.value = time;
    sky.uBeat.value = beat;

    s.fog.color.copy(parsed(look.fog));
    // climbs close the view in a little, descents open it up
    const gradeNow = Math.max(
      -1,
      Math.min(1, ((profile[2] ?? 0) - (profile[1] ?? 0)) / (profileStep * 0.12)),
    );
    const fogFar = look.fogFar * (1 - 0.14 * gradeNow);
    s.fog.far = fogFar;
    s.road.color.copy(parsed(look.road));
    // the living road takes a little of the look's line colour as the music gets intense
    // (mixed in sRGB: in linear light a little of a bright colour turns the dark road grey)
    if (roadState && roadState.tint > 0) {
      tintA.copy(s.road.color).convertLinearToSRGB();
      tintB.copy(parsed(look.line)).convertLinearToSRGB();
      if (roadState.accentMix > 0) {
        const m = roadState.accentMix;
        tintB.r += (roadState.accentR - tintB.r) * m;
        tintB.g += (roadState.accentG - tintB.g) * m;
        tintB.b += (roadState.accentB - tintB.b) * m;
      }
      s.road.color.copy(tintA.lerp(tintB, roadState.tint)).convertSRGBToLinear();
    }

    // zone edge: the CURRENT zone colour, easing over at block boundaries
    const target = parsed(frame.effortColor);
    if (!edgeReady) {
      edgeColor.copy(target);
      edgeReady = true;
    } else {
      edgeColor.lerp(target, Math.min(1, dt * 3));
    }
    s.edge.color.copy(edgeColor);
    if (s.cinema) s.edge.color.multiplyScalar(EDGE_POWER);
    s.glow?.color.copy(edgeColor).multiplyScalar((s.cinema ? GLOW_SHARE : 1) * (0.5 + 0.5 * lit));
    s.dashMat.color.copy(parsed(look.road)).lerp(white, 0.55);

    // terrain
    const tm = s.terrainMat.uniforms;
    setHex(tm.uFill.value, look.fill);
    setHex(tm.uLine.value, look.line);
    setHex(tm.uLineB.value, look.lineB);
    tm.uBand.value = look.band;
    tm.uBeat.value = beat;
    setHex(tm.uFog.value, look.fog);
    tm.uFogNear.value = FOG_NEAR;
    tm.uFogFar.value = fogFar;
    tm.uScale.value = look.patternScale;
    tm.uWidth.value = look.lineWidth;
    tm.uPatA.value = fromLook.pattern;
    tm.uPatB.value = toLook.pattern;
    tm.uPatMix.value = st.variantMix;
    tm.uIntensity.value = lit;
    tm.uTime.value = time;
    tm.uDist.value = dist;
    // climbs lift the side terrain, recovery lowers it
    const slopeAhead = roadY(200) / 200;
    const lift = 1 + Math.max(-0.35, Math.min(0.7, slopeAhead * 4));
    shape.height = look.height * lift;
    shape.flat = look.flat;
    shape.rise = look.rise;
    shape.roughness = look.roughness;
    shape.terrace = look.terrace;
    tm.uPeak.value = Math.max(1, shape.height);
    const { terrainPos: tp, terrainGrid: tg, terrainCols: cols, terrainDepths: tds } = s;
    const nCols = cols.length;
    for (let i = 0; i < tds.length; i++) {
      const d = tds[i] ?? 0;
      const rx = roadX(d);
      const ry = roadY(d) - 0.05;
      const z = dist + d;
      for (let c = 0; c < nCols; c++) {
        const off = cols[c] ?? 0;
        const h = terrainHeight(Math.abs(off), z, shape);
        const o = (i * nCols + c) * 3;
        tp[o] = rx + off;
        tp[o + 1] = ry + h;
        tp[o + 2] = -d;
        tg[o] = off;
        tg[o + 1] = z;
        tg[o + 2] = h;
      }
    }
    s.terrain.geometry.getAttribute('position').needsUpdate = true;
    s.terrain.geometry.getAttribute('aGrid').needsUpdate = true;

    // road ribbons
    for (const r of ribbons) {
      const { pos, strips } = r;
      const n = ribbonDepths.length;
      for (let k = 0; k < strips.length; k++) {
        const { inner, outer, lift: up } = strips[k] as Strip;
        for (let i = 0; i < n; i++) {
          const d = ribbonDepths[i] ?? 0;
          const x = roadX(d);
          const y = roadY(d) + up;
          const o = (k * n + i) * 6;
          const half = roadState ? roadHalfAt(d, roadState, ROAD_HALF, vspeed) : ROAD_HALF;
          pos[o] = x + inner * half;
          pos[o + 1] = y;
          pos[o + 2] = -d;
          pos[o + 3] = x + outer * half;
          pos[o + 4] = y;
          pos[o + 5] = -d;
        }
      }
      r.mesh.geometry.getAttribute('position').needsUpdate = true;
    }

    const dashPhase = dashOffset(dist, DASH_PERIOD);
    for (let i = 0; i < s.dashCount; i++) {
      const near = i * DASH_PERIOD - dashPhase;
      const a = Math.max(near, NEAR_DEPTH);
      const b = near + DASH_LENGTH;
      const mid = (a + b) / 2;
      const len = Math.max(b - a, 1e-4);
      tmp.position.set(roadX(mid), roadY(mid) + 0.02, -mid);
      tmp.rotation.set(Math.atan((roadY(b) - roadY(a)) / len), yawAt(mid), 0);
      tmp.scale.set(DASH_HALF * 2, 1, len);
      tmp.updateMatrix();
      dashes.setMatrixAt(i, tmp.matrix);
    }
    dashes.instanceMatrix.needsUpdate = true;

    // SK0 light bars: each reaches the rider on its beat, fading with distance
    const nBars = roadState ? lightBarDepths(roadState, vspeed, LIGHT_BAR_VIEW, barDepths) : 0;
    // a script's announcement: the place on the road where its effort starts, as a depth
    const effortAt = d && announce ? follower.placeOf(d.announceDistance) - dist : 0;
    const nMarks =
      announce?.kind === 'road' ? roadMarkDepths(effortAt, announce.effort, markDepths) : 0;
    let barCount = 0;
    if (nBars > 0 || nMarks > 0) {
      if (roadState && roadState.accentMix > 0) {
        barColor.setRGB(
          roadState.accentR,
          roadState.accentG,
          roadState.accentB,
          THREE.SRGBColorSpace,
        );
        barColor.lerp(white, 0.2);
      } else {
        barColor.copy(parsed(look.line)).lerp(white, 0.35);
      }
      if (s.cinema) barColor.multiplyScalar(MARK_POWER);
      let n = 0;
      if (roadState) {
        // `chevron`: every bar is a V of two arms (twice the instances), else one straight bar
        const chevron = roadState.variant === 'chevron';
        for (let i = 0; i < nBars; i++) {
          const depth = Math.max(barDepths[i] ?? 0, NEAR_DEPTH);
          // the road past an announced start belongs to its marks
          if (nMarks > 0 && depth >= effortAt) break;
          const half = roadHalfAt(depth, roadState, ROAD_HALF, vspeed);
          const fade = (1 - depth / LIGHT_BAR_VIEW) * (0.45 + 0.55 * roadState.energy);
          barTint.copy(barColor).multiplyScalar(Math.max(0, fade));
          n = placeBar(n, depth, half, chevron);
        }
      }
      for (let i = 0; i < nMarks; i++) {
        const depth = markDepths[i] ?? 0;
        // far marks overlap in the picture and their light adds up: dimmer there
        const far = Math.max(0, 1 - depth / MARK_VIEW);
        const fade = 0.8 * far * far * announceFade(announce!, sec);
        barTint.copy(barColor).multiplyScalar(fade);
        n = placeBar(n, depth, ROAD_HALF * 0.8, true, markTilt(depth));
      }
      barCount = n;
      s.bars.instanceMatrix.needsUpdate = true;
      if (s.bars.instanceColor) s.bars.instanceColor.needsUpdate = true;
    }
    s.bars.count = barCount;

    // gate at the start of the next block, in that block's colour
    // (an Experience: only where the chapter changes; otherwise at every block; with a script: only
    // where an effort it announces with a gate starts)
    let gateIn = frame.nextBlockInSec;
    if (frame.theme && !shot) {
      gateIn = null;
      for (const c of frame.theme.chapters) {
        if (c.startSec > sec + 0.01) {
          gateIn = c.startSec - sec;
          break;
        }
      }
    }
    let gd = gateDepth({ speed: vspeed, nextBlockInSec: gateIn, viewDistance: VIEW });
    if (shot) {
      gd = announce?.kind === 'gate' && effortAt > 0 && effortAt < VIEW ? effortAt : null;
    }
    if (gd === null) {
      gate.visible = false;
    } else {
      gate.visible = true;
      gate.position.set(roadX(gd), roadY(gd), -gd);
      gate.rotation.set(0, yawAt(gd), 0);
      const c = parsed((announce && d?.announceColor) || frame.colorAtDepth(gd + 0.5));
      let fade = Math.min(1, (VIEW - gd) / 100) * Math.min(1, Math.max(0, (gd - 2) / 10));
      if (announce) fade *= announceFade(announce, sec);
      s.gateSolid.color.copy(c);
      if (s.cinema) s.gateSolid.color.multiplyScalar(GATE_POWER);
      s.gateSolid.opacity = fade;
      s.gateFill.color.copy(c);
      s.gateFill.opacity = 0.45 * fade;
    }

    // scene extras: only the current scene's extra is visible
    for (const [id, e] of s.extras) e.object.visible = id === def.extra;
    if (def.extra) {
      extraFrame.dist = dist;
      extraFrame.time = time;
      extraFrame.intensity = lit;
      extraFrame.hot = s.cinema ? (cinemaLook?.lines ?? 0) : 0;
      extraFrame.beat = beat;
      extraFrame.look = look;
      extraFor(def.extra)?.update(extraFrame);
    }

    // sprint streaks
    const streakLevel = Math.max(sprint, reduced ? 0 : look.streak);
    // (the Cinematic picture has its own)
    s.streaks.visible = streakLevel > 0.01 && !s.cinema;
    if (s.streaks.visible) {
      const len = Math.max(0.5, vspeed * 0.12);
      const sp = s.streakPos;
      for (let i = 0; i < s.streakData.length; i++) {
        const k = s.streakData[i];
        if (!k) continue;
        k.depth -= vspeed * 1.6 * dt;
        if (k.depth < 0) k.depth += STREAK_VIEW;
        const o = i * 6;
        const x = roadX(k.depth) + k.x;
        const y = roadY(k.depth) + k.y;
        sp[o] = x;
        sp[o + 1] = y;
        sp[o + 2] = -k.depth;
        sp[o + 3] = x;
        sp[o + 4] = y;
        sp[o + 5] = -(k.depth + len);
      }
      s.streaks.geometry.getAttribute('position').needsUpdate = true;
      s.streakMat.color.copy(edgeColor).lerp(white, 0.5);
      s.streakMat.opacity = 0.55 * streakLevel;
    }

    // scene change: a wash in the scene's horizon light, peaking as the rider passes the gate
    // (outgoing scene's colour before the change, incoming after; the swap hides at the peak)
    washColor.copy(parsed(look.horizonGlow)).lerp(white, 0.3);
    const ou = s.wash.uniforms;
    // Scene Kit: a `glow` moment washes softly in the same light; a `dark` transition dips to night
    // portal and dust hide the cut themselves (instead of the light wash); in reduced motion they
    // are a plain dip to night
    const covering = fx.portal > 0.01 || fx.dust > 0.01;
    const dip = reduced ? Math.max(fx.dark, fx.portal, fx.dust) : fx.dark;
    const washLevel = Math.max(
      covering ? 0 : st.wash,
      GLOW_WASH * fx.glow,
      IGNITE_WASH * fx.ignite,
    );
    ou.uIris.value = reduced ? 0 : fx.portal;
    ou.uDust.value = reduced ? 0 : fx.dust;
    ou.uTime.value = time;
    ou.uRing.value.set(washColor.r, washColor.g, washColor.b);
    if (dip > 0.01) {
      // the dip to night also hides the cut of the change (instead of the light wash)
      ou.uColor.value.set(0.004, 0.006, 0.02);
      ou.uWash.value = Math.max(dip * DARK_WASH, st.wash);
    } else {
      ou.uColor.value.set(washColor.r, washColor.g, washColor.b);
      ou.uWash.value = washLevel;
    }
    // the edge vignette needs the extra full-screen pass: Standard only
    // PostFX (sceneKit): the edges close in with the effort, and light shafts leave the sun
    const fxVig = frame.postFx?.vignette === true;
    const vigBase = fxVig
      ? Math.max(look.vignette, VIGNETTE_MIN) * (0.6 + 0.9 * lit)
      : look.vignette;
    const vig = s.high && !reduced && !s.cinema ? Math.min(vigBase, VIGNETTE_MAX) : 0;
    ou.uVig.value = vig;
    ou.uRays.value = frame.postFx?.rays === true && !s.cinema ? look.rays * (0.6 + 0.4 * lit) : 0;
    ou.uSun.value.set(sunX - viewOffsetX, sky.uHorizonY.value + sunY);

    const { renderer } = s;
    renderer.info.reset();
    s.gpuTimer?.begin();
    if (s.cinema) {
      // the sun of the sky picture as a direction in the world
      cam.updateMatrixWorld();
      s.sun.position.set(ou.uSun.value.x * 2 - 1, ou.uSun.value.y * 2 - 1, 0.5).unproject(cam);
      s.sun.position.sub(cam.position).setLength(SUN_FAR).add(cam.position);
      cinemaFrame.dtSec = dt;
      cinemaFrame.dist = dist;
      cinemaFrame.speed = vspeed;
      cinemaFrame.rush = streakLevel * 0.6;
      s.cinema.render(s.scene, cam, cinemaFrame);
    } else {
      renderer.clear();
      renderer.render(s.bgScene, s.flatCam);
      renderer.render(s.scene, cam);
    }
    // bloom (sceneKit, Standard only) goes on the world, under the washes and transitions
    if (s.high && !s.cinema && frame.postFx?.bloom === true && look.bloom > 0) {
      if (!bloom) {
        bloom = createBloom(renderer);
        s.disposables.push(bloom);
      }
      bloom.render(look.bloom * (0.6 + 0.4 * lit));
    }
    if (
      ou.uWash.value > 0.001 ||
      vig > 0.01 ||
      ou.uIris.value > 0.001 ||
      ou.uDust.value > 0.001 ||
      ou.uRays.value > 0.001
    ) {
      renderer.render(s.overlayScene, s.flatCam);
    }
    s.gpuTimer?.end();
    publishRenderStats({
      gpuMs: s.gpuTimer?.ms ?? null,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      mpx: (renderer.domElement.width * renderer.domElement.height) / 1e6,
    });
  }

  return {
    get speed() {
      return speed;
    },
    get distance() {
      return dist;
    },

    init(canvas: HTMLCanvasElement, quality: WorldQuality) {
      reduced = opts.reducedMotion ?? prefersReducedMotion();
      width = Math.max(1, canvas.clientWidth || canvas.width);
      height = Math.max(1, canvas.clientHeight || canvas.height);
      const renderer = new THREE.WebGLRenderer({
        canvas,
        // the cinema picture is smoothed in its own target
        antialias:
          quality !== 'cinema' &&
          wantsAntialias(renderPixelRatio(width, height, quality === 'high')),
      });
      const created: Disposable[] = [];
      try {
        s = build(renderer, quality, created);
        renderer.info.autoReset = false;
        const gl = renderer.getContext();
        const timer = createGpuTimer(gl, gl.getExtension('EXT_disjoint_timer_query_webgl2'));
        if (timer) s.gpuTimer = timer;
        applyProjection();
      } catch (err) {
        s?.unwatchDpr();
        s = undefined;
        for (const c of created) c.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        throw err;
      }
    },

    update,

    async prepare() {
      if (!s) return;
      const { renderer, bgScene, scene, overlayScene, flatCam, cam } = s;
      await Promise.all([
        ...(s.cinema
          ? [s.cinema.prepare(scene, cam)]
          : [renderer.compileAsync(bgScene, flatCam), renderer.compileAsync(scene, cam)]),
        renderer.compileAsync(overlayScene, flatCam),
      ]);
    },

    resize(w: number, h: number) {
      const nw = Math.max(1, Math.round(w));
      const nh = Math.max(1, Math.round(h));
      if (nw === width && nh === height) return;
      width = nw;
      height = nh;
      if (!s) return;
      s.renderer.setPixelRatio(renderPixelRatio(width, height, s.high, undefined, renderScale));
      s.renderer.setSize(width, height, false);
      applyProjection();
    },

    setRenderScale(scale: number) {
      const next = Math.min(1, Math.max(0.25, scale));
      if (next === renderScale) return;
      renderScale = next;
      if (!s) return;
      s.renderer.setPixelRatio(renderPixelRatio(width, height, s.high, undefined, renderScale));
      s.renderer.setSize(width, height, false);
    },

    setViewOffsetX(fraction: number) {
      if (fraction === viewOffsetX) return;
      viewOffsetX = fraction;
      applyProjection();
    },

    dispose() {
      if (!s) return;
      const cur = s;
      s = undefined;
      cur.unwatchDpr();
      cur.gpuTimer?.dispose();
      clearRenderStats();
      cur.scene.clear();
      cur.bgScene.clear();
      cur.overlayScene.clear();
      cur.extras.clear();
      for (const d of cur.disposables) d.dispose();
      cur.renderer.dispose();
      cur.renderer.forceContextLoss();
      colorCache.clear();
    },
  };
}
