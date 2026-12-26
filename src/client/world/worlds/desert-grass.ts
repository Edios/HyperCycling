import * as THREE from 'three';
import type { DesertLook } from '../../../domain/desert-world';
import { sequence } from './desert-textures';
import { LAND_GLSL, packPonds, POND_CLEAR, POND_GLSL, PONDS, type PondSite } from './desert-land';

/**
 * Grass of the Desert world: dry tussocks in loose clumps, reeds in the oasis. One draw call. Each
 * tuft finds its own place on the graphics card from the distance ridden, and gets a new place, size
 * and tint every time it comes round, so the page does nothing per tuft and no stretch repeats.
 */

export interface Grass {
  mesh: THREE.Mesh;
  setLook(look: DesertLook): void;
  update(f: GrassFrame): void;
}

export interface GrassFrame {
  dtSec: number;
  dist: number;
  climb: number;
  /** Wind 0..1: a breeze to the full storm (bends the grass over). */
  wind: number;
  /** Light on the sand now, on top of the look's own (a lightning flash). */
  light: number;
  /** How far it has grown in at the start of the ride, 0..1. */
  grown: number;
  /** Ponds in view: no grass in the water, and the sand around them is level. */
  ponds: readonly PondSite[];
}

const PER_CLUMP = 9;

/** One tuft: `blades` curved blades leaning out from the middle, `steps` pieces each. */
function tuftGeometry(blades: number, steps: number): THREE.InstancedBufferGeometry {
  const rnd = sequence(6100);
  const mid: number[] = [];
  const shape: number[] = [];
  const index: number[] = [];
  for (let b = 0; b < blades; b++) {
    const turn = ((b + rnd() * 0.9) / blades) * Math.PI * 2;
    const root = 0.04 + rnd() * 0.13;
    const out = 0.12 + rnd() * rnd() * 0.75;
    const tall = 0.4 + rnd() * 0.6;
    const droop = out * (0.25 + rnd() * 0.4);
    const tint = rnd();
    const first = mid.length / 3;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const reach = root + out * Math.pow(t, 1.6);
      const y = tall * t - droop * t * t * t;
      // the last step is the single point of the blade
      for (const side of i === steps ? [0] : [-1, 1]) {
        mid.push(Math.cos(turn) * reach, y, Math.sin(turn) * reach);
        shape.push(t, side * (1 - t * 0.75), tint);
      }
      const at = first + i * 2;
      if (i < steps - 1) index.push(at, at + 1, at + 2, at + 2, at + 1, at + 3);
      else if (i === steps - 1) index.push(at, at + 1, at + 2);
    }
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(mid, 3));
  geo.setAttribute('aShape', new THREE.Float32BufferAttribute(shape, 3));
  geo.setIndex(index);
  return geo;
}

export function createGrass(
  high: boolean,
  reduced: boolean,
  keep: <T extends { dispose(): void }>(d: T) => T,
): Grass {
  const geo = keep(high ? tuftGeometry(26, 3) : tuftGeometry(12, 2));
  const count = high ? 700 : 400;
  const span = high ? 170 : 120;
  const rnd = sequence(8800);
  const clumps = Math.ceil(count / PER_CLUMP);
  const seeds = new Float32Array(count * 4);
  const offs = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const c = Math.floor(i / PER_CLUMP);
    const lead = i % PER_CLUMP === 0;
    const r = lead ? 0 : 0.5 + 3.4 * Math.pow(rnd(), 1.4);
    const a = rnd() * Math.PI * 2;
    seeds.set([c / clumps, c + 1, i % 97, rnd()], i * 4);
    // a clump has one or two big tufts and small ones around
    offs.set(
      [Math.cos(a) * r, Math.sin(a) * r * 1.5, lead ? 1.35 : 0.25 + rnd() * rnd() * 0.95, a],
      i * 4,
    );
  }
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(offs, 4));
  geo.instanceCount = count;

  const u = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uDist: { value: 0 },
    uClimb: { value: 0 },
    uDunes: { value: 1 },
    uAmount: { value: 0 },
    uHeight: { value: 1 },
    uTime: { value: 0 },
    uWind: { value: 0 },
    uLight: { value: 1 },
    uRoot: { value: new THREE.Color() },
    uTip: { value: new THREE.Color() },
    uSun: { value: new THREE.Color() },
    uPondAt: { value: Array.from({ length: PONDS }, () => new THREE.Vector4()) },
    uPondTo: { value: Array.from({ length: PONDS }, () => new THREE.Vector4()) },
  };
  const mat = keep(
    new THREE.ShaderMaterial({
      uniforms: u,
      fog: true,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec3 aShape;
        attribute vec4 aSeed, aOff;
        uniform float uDist, uClimb, uDunes, uAmount, uHeight, uTime, uWind;
        varying float vT, vTint, vPatch, vFar;
        #include <fog_pars_vertex>
        ${LAND_GLSL}
        ${POND_GLSL}
        float hash(float a, float b) {
          return fract(sin(a * 12.9898 + b * 78.233) * 43758.5453);
        }
        void main() {
          const float SPAN = ${span.toFixed(1)};
          // where this clump comes round next, and which time that is
          float from = uDist - 10.0;
          float ahead = mod(aSeed.x * SPAN - from, SPAN);
          float lap = mod(floor((from + ahead) / SPAN + 0.5 - aSeed.x), 61.0);
          float id = aSeed.y + lap * 3.7;
          float w = from + ahead + (hash(id, 1.0) - 0.5) * 7.0 + aOff.y;
          float side = hash(id, 2.0) < 0.5 ? -1.0 : 1.0;
          float far = hash(id, 3.0);
          float x = bendOf(w) + side * (6.6 + 25.0 * far * far) + aOff.x;
          float grows = step(hash(id, 4.0), uAmount) * step(5.0, abs(x - bendOf(w)));
          for (int i = 0; i < ${PONDS}; i++) {
            grows *= 1.0 - uPondAt[i].w * (1.0 - step(${POND_CLEAR.toFixed(2)}, pondReach(i, x, w)));
          }
          float own = hash(id + aSeed.z, 5.0);
          float size = grows * uHeight * aOff.z * (0.7 + 0.6 * own);
          float d = w - uDist;

          vec3 p = position;
          float wide = 0.65 + 0.9 * hash(id + aSeed.z, 6.0);
          float turn = aOff.w + lap;
          p.xz = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p.xz * wide;
          // gusts run over the land from left to right; a strong wind lays the grass over
          float gust = sin(uTime * (1.6 + uWind * 2.6) - x * 0.22 + w * 0.13)
            + 0.5 * sin(uTime * (3.9 + uWind * 5.0) + own * 40.0 - x * 0.5);
          float lean = uWind * 0.95 + gust * (0.05 + uWind * 0.13);
          float t2 = aShape.x * aShape.x;
          p.x += lean * t2 * 0.9;
          p.y *= 1.0 - 0.5 * min(1.0, abs(lean)) * aShape.x;

          vec3 at = vec3(x - bendOf(uDist), 0.0, -d) + p * size;
          at.y += (settledOf(terrainOf(x, w), x, w) - rollOf(uDist)) * uDunes + uClimb * d * 0.5 - 0.1;
          vec4 mvPosition = viewMatrix * vec4(at, 1.0);
          // blades face the rider, and never get thinner than about a pixel
          float blade = max(${high ? '0.024' : '0.034'} * size, 0.0007 * -mvPosition.z * grows);
          mvPosition.x += aShape.y * blade;
          gl_Position = projectionMatrix * mvPosition;
          vT = aShape.x;
          vTint = aShape.z;
          vPatch = own;
          vFar = -mvPosition.z;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uRoot, uTip, uSun;
        uniform float uLight;
        varying float vT, vTint, vPatch, vFar;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          vec3 c = mix(uRoot, uTip, smoothstep(0.0, 0.95, vT * (0.75 + 0.45 * vTint)));
          c *= 0.55 + 0.35 * vPatch + 0.2 * vTint;
          // low sun shines through the tips
          c += uSun * uTip * vT * vT * 0.16;
          // far off a tuft is a soft smudge, not a bright star
          c = mix(c, mix(uRoot, uTip, 0.4) * 0.8, smoothstep(25.0, 80.0, vFar));
          gl_FragColor = vec4(c * uLight, 1.0);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    }),
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  let height = 1;

  return {
    mesh,
    setLook(look) {
      height = look.grass.height;
      u.uAmount.value = look.grass.amount;
      u.uDunes.value = look.dunes;
      u.uRoot.value.set(look.grass.root);
      u.uTip.value.set(look.grass.tip);
      u.uSun.value.set(look.sun);
    },
    update(f) {
      if (!reduced) u.uTime.value += f.dtSec;
      u.uHeight.value = height * f.grown;
      u.uDist.value = f.dist;
      u.uClimb.value = f.climb;
      u.uWind.value = f.wind;
      u.uLight.value = f.light;
      packPonds(f.ponds, u.uPondAt.value, u.uPondTo.value);
    },
  };
}
