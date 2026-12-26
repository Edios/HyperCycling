import * as THREE from 'three';
import { hash01 } from './road-model';

/**
 * The Cinematic picture: everything the `cinema` quality adds on top of `high`, for the Desert
 * (looks in desert-cinema.ts) and Neon Grid (scenes-cinema.ts). The world is drawn into an HDR
 * target with its depth; then come a glow around what is brighter than white, light shafts from the
 * sun, haze lying in layers over the ground, and a grade; on a `wet` road also reflections. In the
 * scene itself: dust in the air and streaks that grow with the speed. All of it is made here (no
 * asset files), moves on the graphics card and allocates nothing per frame.
 */

export interface CinemaLook {
  /** Haze: thickness at the ground, and how fast it thins out with height (per world unit). */
  haze: number;
  hazeFalloff: number;
  hazeColor: string;
  /** Light of the sun in the haze, the shafts and the lit side of the dust. */
  sunColor: string;
  rays: number;
  bloom: number;
  /** How much brighter than white the sun's disc is. */
  sunPower: number;
  /** Dust in the air 0..1 and its wind (world units per second, sideways). */
  dust: number;
  wind: number;
  saturation: number;
  contrast: number;
  /** Tint of the dark parts. */
  shadow: string;
}

const DUST = 2600;
const STREAKS = 150;
/** The dust and the streaks repeat every this many units along the ride. */
const DUST_SPAN = 80;
const STREAK_SPAN = 120;
/** Speeds (units per second) between which the streaks grow from none to full. */
const RUSH_FROM = 22;
const RUSH_TO = 44;
/** The glow is gathered over this many halvings, starting at a quarter of the picture. */
const MIPS = 4;

/** How strong the speed streaks are, 0..1. */
export function rushOf(speed: number): number {
  const u = Math.min(1, Math.max(0, (speed - RUSH_FROM) / (RUSH_TO - RUSH_FROM)));
  return u * u * (3 - 2 * u);
}

const FULLSCREEN = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/** Distance along the view axis from a depth value, for a camera's near and far. */
const depthOf = (near: number, far: number): string => /* glsl */ `
  float distanceOf(float z) {
    return ${near.toFixed(1)} * ${far.toFixed(1)} / (${far.toFixed(1)} - z * ${(far - near).toFixed(1)});
  }
`;

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
`;

type Uniforms = Record<string, THREE.IUniform>;

function pass(fragmentShader: string, uniforms: Uniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });
}

export interface CinemaFrame {
  dtSec: number;
  /** Distance ridden, world units, and the speed. */
  dist: number;
  speed: number;
  /** Streaks at least this strong, whatever the speed (0..1). */
  rush?: number;
}

export interface Cinema {
  setLook(look: CinemaLook): void;
  /** The glow of a fire in the scene: where it is and how far it reaches (0 = none). */
  setFire(at: THREE.Vector3, reach: number): void;
  /** Draws the scene with everything the Cinematic level adds, onto the canvas. */
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, f: CinemaFrame): void;
  /** Starts building the shaders of something that joins the scene later in the ride. */
  compile(object: THREE.Object3D, scene: THREE.Scene, cam: THREE.PerspectiveCamera): void;
  /** Gets every shader ready without blocking the page. */
  prepare(scene: THREE.Scene, cam: THREE.PerspectiveCamera): Promise<void>;
  dispose(): void;
}

export interface CinemaOptions {
  /** Dust and streaks are added here. */
  scene: THREE.Scene;
  sun: THREE.Object3D;
  /** No movement: the dust hangs still and nothing streaks. */
  reduced: boolean;
  /** Smooth edges (MSAA samples of the HDR target, 0 = none). */
  samples: number;
  /** The camera's near and far. */
  near: number;
  far: number;
  /** Everything from this distance on is open sky (the shafts start there). */
  skyFrom: number;
  /** The haze never covers more than this share of what is behind it. */
  hazeMax: number;
  /** Streaks fly past this far from the middle of the road. */
  streakSide: number;
  /** Dust and streaks are light (they add up), not grains lit by the sun. */
  shining?: boolean;
  /** What leaves alpha 0 in the picture is wet and mirrors the scene. */
  wet?: boolean;
}

export function createCinema(renderer: THREE.WebGLRenderer, opts: CinemaOptions): Cinema {
  const DEPTH = depthOf(opts.near, opts.far);
  const gl = renderer.getContext();
  // without float targets there is no HDR: the caller goes back to the usual picture
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float'))
    throw new Error('no float render targets');
  // a shader this driver cannot build must not leave a black screen (see WorldCanvas)
  renderer.debug.onShaderError = (context, program) => {
    throw new Error(`shader failed: ${context.getProgramInfoLog(program) ?? ''}`);
  };

  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(d: T): T => {
    disposables.push(d);
    return d;
  };
  const size = new THREE.Vector2();
  const target = (depth = false): THREE.WebGLRenderTarget =>
    keep(
      new THREE.WebGLRenderTarget(2, 2, {
        type: THREE.HalfFloatType,
        depthBuffer: depth,
        samples: depth ? opts.samples : 0,
        ...(depth ? { depthTexture: new THREE.DepthTexture(2, 2, THREE.UnsignedIntType) } : {}),
      }),
    );
  const main = target(true);
  const downs = Array.from({ length: MIPS }, () => target());
  const ups = Array.from({ length: MIPS - 1 }, () => target());
  const rays = target();
  const wet = opts.wet ? target() : undefined;

  // ---- passes ----
  const texel = (): THREE.IUniform<THREE.Vector2> => ({ value: new THREE.Vector2() });
  const sunUv = { value: new THREE.Vector2(0.5, 0.5) };
  const bright = keep(
    pass(
      /* glsl */ `
      uniform sampler2D tMap, tDepth;
      uniform vec2 uTexel, uSun;
      uniform float uAspect;
      varying vec2 vUv;
      ${DEPTH}
      void main() {
        vec3 c = texture2D(tMap, vUv + uTexel * vec2(-1.0, -1.0)).rgb
          + texture2D(tMap, vUv + uTexel * vec2(1.0, -1.0)).rgb
          + texture2D(tMap, vUv + uTexel * vec2(-1.0, 1.0)).rgb
          + texture2D(tMap, vUv + uTexel).rgb;
        c = min(c * 0.25, vec3(12.0));
        float peak = max(c.r, max(c.g, c.b));
        // the shafts start from the open sky around the sun
        vec2 d = (vUv - uSun) * vec2(uAspect, 1.0);
        float sky = step(${opts.skyFrom.toFixed(1)}, distanceOf(texture2D(tDepth, vUv).r));
        gl_FragColor = vec4(c * smoothstep(0.95, 1.7, peak), sky * exp(-dot(d, d) * 9.0));
      }
    `,
      {
        tMap: { value: main.texture },
        tDepth: { value: main.depthTexture },
        uTexel: texel(),
        uSun: sunUv,
        uAspect: { value: 1 },
      },
    ),
  );
  const down = keep(
    pass(
      /* glsl */ `
      uniform sampler2D tMap;
      uniform vec2 uTexel;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tMap, vUv).rgb * 4.0;
        c += texture2D(tMap, vUv + uTexel).rgb + texture2D(tMap, vUv - uTexel).rgb;
        c += texture2D(tMap, vUv + uTexel * vec2(1.0, -1.0)).rgb;
        c += texture2D(tMap, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
        gl_FragColor = vec4(c / 8.0, 1.0);
      }
    `,
      { tMap: { value: null }, uTexel: texel() },
    ),
  );
  const up = keep(
    pass(
      /* glsl */ `
      uniform sampler2D tMap, tFine;
      uniform vec2 uTexel;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tMap, vUv + vec2(uTexel.x, 0.0)).rgb
          + texture2D(tMap, vUv - vec2(uTexel.x, 0.0)).rgb
          + texture2D(tMap, vUv + vec2(0.0, uTexel.y)).rgb
          + texture2D(tMap, vUv - vec2(0.0, uTexel.y)).rgb;
        gl_FragColor = vec4(texture2D(tFine, vUv).rgb + c * 0.2, 1.0);
      }
    `,
      { tMap: { value: null }, tFine: { value: null }, uTexel: texel() },
    ),
  );
  const shafts = keep(
    pass(
      /* glsl */ `
      uniform sampler2D tMap;
      uniform vec2 uSun;
      varying vec2 vUv;
      void main() {
        vec2 d = (uSun - vUv) / 20.0 * 0.92;
        float jitter = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
        vec2 p = vUv + d * jitter;
        float s = 0.0;
        float w = 1.0;
        for (int i = 0; i < 20; i++) {
          s += texture2D(tMap, p).a * w;
          w *= 0.945;
          p += d;
        }
        gl_FragColor = vec4(vec3(s / 20.0), 1.0);
      }
    `,
      { tMap: { value: downs[0]!.texture }, uSun: sunUv },
    ),
  );
  const inverse = { value: new THREE.Matrix4() };
  const eye = { value: new THREE.Vector3() };
  const ridden = { value: 0 };
  // reflections on a wet road: follows the mirrored ray over the picture until it meets something
  const mirror = wet
    ? keep(
        pass(
          /* glsl */ `
      uniform sampler2D tMap, tDepth, tGlow;
      uniform mat4 uInverse, uView;
      uniform vec3 uEye;
      uniform float uDist;
      varying vec2 vUv;
      ${DEPTH}
      ${NOISE}
      vec3 seen(vec2 at) {
        // sharp and soft together: wet asphalt, not a mirror
        vec4 c = texture2D(tMap, at);
        return (min(c.rgb, vec3(3.0)) * 0.5 + texture2D(tGlow, at).rgb * 0.6) * min(c.a, 1.0);
      }
      void main() {
        float dry = texture2D(tMap, vUv).a;
        vec4 w = uInverse * vec4(vec3(vUv, texture2D(tDepth, vUv).r) * 2.0 - 1.0, 1.0);
        vec3 p = w.xyz / w.w;
        vec3 n = cross(dFdx(p), dFdy(p));
        n = dot(n, n) > 0.0 ? normalize(n) : vec3(0.0, 1.0, 0.0);
        n *= sign(n.y);
        // the edge of the road and a crest give no true slope
        if (n.y < 0.9) n = vec3(0.0, 1.0, 0.0);
        gl_FragColor = vec4(0.0);
        if (dry > 0.98) return;
        vec2 ground = vec2(p.x, p.z - uDist);
        n.x += (noise(ground * vec2(2.6, 0.7)) - 0.5) * 0.03;
        n = normalize(n);
        vec3 view = normalize(p - uEye);
        vec3 dir = reflect(view, n);
        vec2 hit = vec2(-1.0);
        float t = 0.8;
        for (int i = 0; i < 15; i++) {
          vec4 q = uView * vec4(p + dir * t, 1.0);
          vec2 at = q.xy / q.w * 0.5 + 0.5;
          if (q.w <= 0.0 || at.y > 1.0 || abs(at.x - 0.5) > 0.5) break;
          float behind = q.w - distanceOf(texture2D(tDepth, at).r);
          if (behind > 0.0 && behind < 1.0 + t * 0.3) {
            hit = at;
            break;
          }
          t *= 1.5;
        }
        if (hit.x < 0.0) {
          // nothing on the way: the sky
          vec4 q = uView * vec4(p + dir * 4000.0, 1.0);
          vec2 at = q.xy / q.w * 0.5 + 0.5;
          if (q.w > 0.0 && distanceOf(texture2D(tDepth, clamp(at, 0.0, 1.0)).r) > ${opts.skyFrom.toFixed(1)}) hit = at;
        }
        vec2 rim = smoothstep(vec2(0.0), vec2(0.12, 0.08), hit) * smoothstep(vec2(0.0), vec2(0.12, 0.08), 1.0 - hit);
        float shine = mix(0.1, 0.75, pow(1.0 - max(dot(-view, n), 0.0), 3.0));
        // puddles and drier patches
        shine *= mix(0.4, 1.0, smoothstep(0.25, 0.7, noise(ground * vec2(0.32, 0.09))));
        gl_FragColor = vec4(seen(clamp(hit, 0.0, 1.0)) * rim.x * rim.y * shine * clamp(1.0 - dry, 0.0, 1.0), 1.0);
      }
    `,
          {
            tMap: { value: main.texture },
            tDepth: { value: main.depthTexture },
            tGlow: { value: ups[0]!.texture },
            uInverse: inverse,
            uView: { value: new THREE.Matrix4() },
            uEye: eye,
            uDist: ridden,
          },
        ),
      )
    : undefined;
  const finish = keep(
    pass(
      /* glsl */ `
      uniform sampler2D tMap, tDepth, tGlow, tRays${wet ? ', tWet' : ''};
      uniform mat4 uInverse;
      uniform vec3 uEye, uToSun, uHazeColor, uSunColor, uShadow;
      uniform vec4 uFire;
      uniform float uHaze, uFalloff, uFloor, uDist, uTime, uBloom, uRays, uSaturation, uContrast;
      varying vec2 vUv;
      ${DEPTH}
      ${NOISE}
      void main() {
        vec3 c = texture2D(tMap, vUv).rgb;
        ${wet ? 'c += texture2D(tWet, vUv).rgb;' : ''}
        float z = texture2D(tDepth, vUv).r;
        vec4 q = uInverse * vec4(vUv * 2.0 - 1.0, min(z, 0.9999) * 2.0 - 1.0, 1.0);
        vec3 ray = q.xyz / q.w - uEye;
        float len = length(ray);
        vec3 dir = ray / len;
        float solid = len;
        len = min(len, 300.0);

        // haze thins out with height: the amount along the ray, from 16 units on
        float path = max(len - 16.0, 0.0);
        float rise = dir.y * uFalloff;
        float t = path * rise;
        float along = abs(t) < 0.001 ? path : (1.0 - exp(-t)) / rise;
        // two drifting sheets make the layers
        vec2 at = vec2(uEye.x + ray.x, uEye.z + ray.z - uDist);
        float sheets = noise(at * 0.045 + vec2(uTime * 0.06, 0.0)) * 0.6
          + noise(at * 0.13 - vec2(uTime * 0.09, 0.0)) * 0.4;
        sheets = mix(0.45 + 1.1 * sheets, 1.0, smoothstep(160.0, 300.0, len));
        float haze = 1.0 - exp(-uHaze * exp(-(uEye.y - uFloor) * uFalloff) * along * sheets);
        float facing = max(dot(dir, uToSun), 0.0);
        vec3 air = mix(uHazeColor, uSunColor, 0.75 * pow(facing, 8.0));
        c = mix(c, air, clamp(haze, 0.0, ${opts.hazeMax.toFixed(2)}));

        // a fire lights the air around itself: added after the haze (which only knows how far off the
        // thing behind is, so it would fog the glow like the sky), and faded into what stands in it
        if (uFire.w > 0.0) {
          vec3 f = uFire.xyz - uEye;
          float near = dot(f, dir);
          float g = max(1.0 - length(f - dir * near) / uFire.w, 0.0);
          g *= g * g * step(0.0, near) * smoothstep(-0.6, 0.2, (solid - near) / uFire.w);
          c += vec3(1.0, 0.25, 0.045) * g * 0.75 * exp(-near * 0.006);
        }

        c += texture2D(tGlow, vUv).rgb * uBloom;
        c += uSunColor * texture2D(tRays, vUv).r * uRays;

        // the edges close in a little
        vec2 e = vUv - 0.5;
        c *= 1.0 - 0.42 * smoothstep(0.14, 0.62, dot(e, e) * 1.5);
        // as it is up to 0.6, then a soft shoulder towards white
        c = mix(c, 0.6 + 0.4 * (1.0 - exp(-(c - 0.6) / 0.4)), step(0.6, c));
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = max(mix(vec3(l), c, uSaturation), 0.0);
        c = clamp(c + uShadow * (1.0 - l) * (1.0 - l) * 0.05, 0.0, 1.0);
        c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
        // a grain too fine to see hides the bands of the sky
        c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.012;
        gl_FragColor = vec4(c, 1.0);
      }
    `,
      {
        tMap: { value: main.texture },
        tDepth: { value: main.depthTexture },
        tGlow: { value: ups[0]!.texture },
        tRays: { value: rays.texture },
        ...(wet ? { tWet: { value: wet.texture } } : {}),
        uInverse: inverse,
        uEye: eye,
        uFire: { value: new THREE.Vector4() },
        uToSun: { value: new THREE.Vector3(0, 0, -1) },
        uHazeColor: { value: new THREE.Color() },
        uSunColor: { value: new THREE.Color() },
        uShadow: { value: new THREE.Color() },
        uHaze: { value: 0 },
        uFalloff: { value: 0.1 },
        uFloor: { value: 0 },
        uDist: ridden,
        uTime: { value: 0 },
        uBloom: { value: 0 },
        uRays: { value: 0 },
        uSaturation: { value: 1 },
        uContrast: { value: 0 },
      },
    ),
  );
  const quad = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), bright);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // ---- dust and streaks ----
  const blending = opts.shining ? THREE.AdditiveBlending : THREE.NormalBlending;
  let seed = 5000;
  const rnd = (): number => hash01(seed++);
  const air: Uniforms = {
    uDist: { value: 0 },
    uWind: { value: 0 },
    uAmount: { value: 0 },
    uPixels: { value: 1 },
    uColor: { value: new THREE.Color() },
  };
  const seeds = new Float32Array(DUST * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rnd();
  const dustGeo = keep(new THREE.BufferGeometry());
  // the real place is worked out in the shader; three only needs the number of points
  dustGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DUST * 3), 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  const dustMat = keep(
    new THREE.ShaderMaterial({
      uniforms: air,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uDist, uWind, uAmount, uPixels;
        varying float vAlpha;
        void main() {
          vec3 p;
          p.x = mod(aSeed.x * 56.0 + uWind * (0.6 + aSeed.w), 56.0) - 28.0;
          p.y = 0.1 + aSeed.y * aSeed.y * 9.0 + sin(uWind * 0.4 + aSeed.w * 40.0) * 0.25;
          p.z = mod(aSeed.z * ${DUST_SPAN.toFixed(1)} + uDist, ${DUST_SPAN.toFixed(1)}) - 72.0;
          vec4 view = viewMatrix * vec4(p, 1.0);
          float d = max(-view.z, 0.01);
          float r = 0.018 + 0.05 * aSeed.w * aSeed.w;
          gl_PointSize = clamp(r * uPixels / d, 1.0, uPixels * 0.012);
          vAlpha = uAmount * (0.25 + 0.5 * aSeed.y) * smoothstep(1.5, 6.0, d) * (1.0 - smoothstep(45.0, 72.0, d));
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          gl_FragColor = vec4(uColor, vAlpha * smoothstep(0.25, 0.02, dot(q, q)));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending,
    }),
  );
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  dust.renderOrder = 5;

  const streakSeeds = new Float32Array(STREAKS * 4 * 4);
  const corners = new Float32Array(STREAKS * 4 * 2);
  const index: number[] = [];
  for (let i = 0; i < STREAKS; i++) {
    const own = [rnd(), rnd(), rnd(), rnd()];
    for (let c = 0; c < 4; c++) {
      streakSeeds.set(own, (i * 4 + c) * 4);
      corners.set([c % 2 === 0 ? -1 : 1, c < 2 ? 0 : 1], (i * 4 + c) * 2);
    }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
  }
  const streakGeo = keep(new THREE.BufferGeometry());
  streakGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(STREAKS * 4 * 3), 3),
  );
  streakGeo.setAttribute('aSeed', new THREE.BufferAttribute(streakSeeds, 4));
  streakGeo.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
  streakGeo.setIndex(index);
  const rush = { value: 0 };
  const streakDist = { value: 0 };
  const streakMat = keep(
    new THREE.ShaderMaterial({
      uniforms: { uDist: streakDist, uRush: rush, uColor: air.uColor! },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        attribute vec2 aCorner;
        uniform float uDist, uRush;
        varying vec2 vAt;
        varying float vAlpha;
        void main() {
          float side = aSeed.x < 0.5 ? -1.0 : 1.0;
          vec3 p;
          // beside the road, never over it: the road and its marks stay clear
          p.x = side * (${opts.streakSide.toFixed(1)} + aSeed.y * aSeed.y * 13.0);
          p.y = 0.25 + aSeed.w * aSeed.w * 6.0;
          // a little faster than the ground, as sand carried by the wind of the ride
          p.z = mod(aSeed.z * ${STREAK_SPAN.toFixed(1)} + uDist * 1.25, ${STREAK_SPAN.toFixed(1)}) - 108.0;
          p.z -= aCorner.y * (2.0 + 9.0 * uRush) * (0.5 + aSeed.w);
          vec3 across = normalize(cross(vec3(0.0, 0.0, 1.0), cameraPosition - p));
          float d = distance(cameraPosition, p);
          p += across * aCorner.x * (0.018 + 0.0012 * d);
          vAt = vec2(aCorner.x, aCorner.y);
          vAlpha = uRush * (0.2 + 0.4 * aSeed.y) * smoothstep(3.0, 9.0, d) * (1.0 - smoothstep(60.0, 105.0, d));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying vec2 vAt;
        varying float vAlpha;
        void main() {
          float a = (1.0 - vAt.x * vAt.x) * sin(vAt.y * 3.14159);
          gl_FragColor = vec4(uColor * 1.15, a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending,
      side: THREE.DoubleSide,
    }),
  );
  const streaks = new THREE.Mesh(streakGeo, streakMat);
  streaks.frustumCulled = false;
  streaks.renderOrder = 6;
  streaks.visible = false;
  opts.scene.add(dust, streaks);

  let shown: CinemaLook | undefined;
  const sunAt = new THREE.Vector3();
  const mul = new THREE.Matrix4();
  const F = finish.uniforms;

  const draw = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void => {
    quad.material = m;
    renderer.setRenderTarget(to);
    renderer.render(quadScene, quadCam);
  };

  /** Follows the canvas size (window, screen, render scale). */
  const fit = (): void => {
    renderer.getDrawingBufferSize(size);
    if (main.width === size.x && main.height === size.y) return;
    main.setSize(size.x, size.y);
    const part = (n: number): [number, number] => [
      Math.max(1, Math.floor(size.x / n)),
      Math.max(1, Math.floor(size.y / n)),
    ];
    downs.forEach((t, i) => t.setSize(...part(4 << i)));
    ups.forEach((t, i) => t.setSize(...part(4 << i)));
    rays.setSize(...part(4));
    wet?.setSize(...part(3));
  };
  const step = (m: THREE.ShaderMaterial, of: { width: number; height: number }): void => {
    (m.uniforms.uTexel!.value as THREE.Vector2).set(1 / of.width, 1 / of.height);
  };

  return {
    setLook(look) {
      shown = look;
      F.uHazeColor!.value.set(shown.hazeColor);
      F.uSunColor!.value.set(shown.sunColor);
      F.uShadow!.value.set(shown.shadow);
      F.uHaze!.value = shown.haze;
      F.uFalloff!.value = shown.hazeFalloff;
      F.uBloom!.value = shown.bloom;
      F.uSaturation!.value = shown.saturation;
      F.uContrast!.value = shown.contrast;
      (air.uColor!.value as THREE.Color).set(shown.hazeColor).lerp(F.uSunColor!.value, 0.5);
      air.uAmount!.value = shown.dust;
    },

    setFire(at, reach) {
      F.uFire!.value.set(at.x, at.y, at.z, reach);
    },

    render(scene, cam, f) {
      if (!shown) return;
      fit();
      if (!opts.reduced) {
        F.uTime!.value += f.dtSec;
        air.uWind!.value += f.dtSec * shown.wind;
        air.uDist!.value = f.dist % DUST_SPAN;
        // the span over 1.25, the streaks' own speed
        streakDist.value = f.dist % (STREAK_SPAN * 4);
        rush.value = Math.max(rushOf(f.speed), f.rush ?? 0);
      }
      streaks.visible = rush.value > 0.01;
      air.uPixels!.value = size.y;

      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(main);
      renderer.clear();
      renderer.render(scene, cam);

      // where the sun is on the picture; out of it, or behind, the shafts fade
      sunAt.copy(opts.sun.position).sub(cam.position).normalize();
      F.uToSun!.value.copy(sunAt);
      sunAt.copy(opts.sun.position).project(cam);
      sunUv.value.set(sunAt.x * 0.5 + 0.5, sunAt.y * 0.5 + 0.5);
      const out = Math.max(Math.abs(sunAt.x), Math.abs(sunAt.y));
      const seen = sunAt.z < 1 ? Math.min(1, Math.max(0, (1.7 - out) / 0.7)) : 0;
      F.uRays!.value = shown.rays * seen;

      bright.uniforms.uAspect!.value = size.x / size.y;
      step(bright, main);
      draw(bright, downs[0]!);
      for (let i = 1; i < MIPS; i++) {
        const from = downs[i - 1]!;
        down.uniforms.tMap!.value = from.texture;
        step(down, from);
        draw(down, downs[i]!);
      }
      let last = downs[MIPS - 1]!;
      for (let i = MIPS - 2; i >= 0; i--) {
        up.uniforms.tMap!.value = last.texture;
        up.uniforms.tFine!.value = downs[i]!.texture;
        step(up, last);
        draw(up, ups[i]!);
        last = ups[i]!;
      }
      if (seen > 0) draw(shafts, rays);

      mul.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      inverse.value.copy(mul).invert();
      eye.value.copy(cam.position);
      ridden.value = f.dist;
      if (mirror && wet) {
        mirror.uniforms.uView!.value.copy(mul);
        draw(mirror, wet);
      }
      draw(finish, null);
      renderer.autoClear = autoClear;
    },

    compile(object, scene, cam) {
      // for the HDR target the world is drawn into, not for the canvas
      renderer.setRenderTarget(main);
      renderer.compile(object, cam, scene);
      renderer.setRenderTarget(null);
    },

    async prepare(scene, cam) {
      fit();
      const all = new THREE.Scene();
      for (const m of [bright, down, up, shafts, finish]) all.add(new THREE.Mesh(quad.geometry, m));
      if (mirror) all.add(new THREE.Mesh(quad.geometry, mirror));
      const wasOn = streaks.visible;
      streaks.visible = true;
      renderer.setRenderTarget(main);
      const ready = [renderer.compileAsync(scene, cam), renderer.compileAsync(all, quadCam)];
      renderer.setRenderTarget(null);
      streaks.visible = wasOn;
      await Promise.all(ready);
    },

    dispose() {
      main.depthTexture?.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
