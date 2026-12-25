import * as THREE from 'three';
import type { DesertLook, Lightning } from '../../../domain/desert-world';
import { LAND_GLSL } from './desert-land';
import { noiseTexture, sequence } from './desert-textures';

/**
 * The sand storm of the Desert world: a wall of dust that rises over the horizon, sand running over
 * the ground, clouds of it crossing the road, grains flying by, and lightning inside the wall. Built
 * only shortly before a ride reaches the storm. Five draw calls (six in a strike), all moved on the
 * graphics card.
 */

export interface StormFrame {
  dtSec: number;
  dist: number;
  climb: number;
  /** Strength 0..1 (the effort), and the gust of this moment 0..1. */
  level: number;
  gust: number;
  lightning: Lightning;
}

export interface Storm {
  /** The wall, clouds, grains and bolts, placed around the rider. */
  group: THREE.Group;
  /** Sand running over the ground: lies on the built land and slides with it. */
  drift: THREE.Mesh;
  setLook(look: DesertLook): void;
  update(f: StormFrame, cam: THREE.Camera): void;
}

const WALL_FAR = 200;
/** Sand grains repeat every this many units along the ride. */
const GRAIN_SPAN = 60;

export function createStorm(
  high: boolean,
  hdr: boolean,
  reduced: boolean,
  ground: THREE.BufferGeometry,
  keep: <T extends { dispose(): void }>(d: T) => T,
): Storm {
  const noise = keep(noiseTexture(high ? 256 : 128));
  const u = {
    tNoise: { value: noise },
    uTime: { value: 0 },
    uDist: { value: 0 },
    uClimb: { value: 0 },
    uDunes: { value: 1 },
    uLevel: { value: 0 },
    uGust: { value: 0 },
    uFlash: { value: 0 },
    /** Where on the wall the strike is (turn around the rider, radians). */
    uStrike: { value: 0 },
    uAir: { value: new THREE.Color() },
    uLit: { value: new THREE.Color() },
    uDark: { value: new THREE.Color() },
  };
  const group = new THREE.Group();
  const see = (
    geo: THREE.BufferGeometry,
    order: number,
    vertexShader: string,
    fragmentShader: string,
  ): THREE.Mesh => {
    const mat = keep(
      new THREE.ShaderMaterial({
        uniforms: u,
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = order;
    group.add(m);
    return m;
  };

  // ---- the wall ----
  const wallGeo = keep(
    new THREE.CylinderGeometry(WALL_FAR, WALL_FAR, 1, 40, 1, true, Math.PI - 1.45, 2.9),
  );
  const wall = see(
    wallGeo,
    -1,
    /* glsl */ `
      uniform float uLevel;
      varying vec2 vAt;
      void main() {
        // turn around the rider, and height 0..1 of the full wall
        vAt = vec2(atan(position.x, -position.z), position.y + 0.5);
        vec3 p = position;
        p.y = -12.0 + vAt.y * (62.0 + 118.0 * uLevel);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    /* glsl */ `
      uniform sampler2D tNoise;
      uniform float uTime, uLevel, uFlash, uStrike;
      uniform vec3 uAir, uLit, uDark;
      varying vec2 vAt;
      void main() {
        float tall = 0.5 + 0.5 * uLevel;
        // big heaps roll forward and up, smaller ones ride on them
        vec2 p = vec2(vAt.x * 0.55, vAt.y * 0.42 * tall);
        vec2 pa = p + vec2(uTime * 0.006, -uTime * 0.011);
        float a = texture2D(tNoise, pa).r;
        // the same place a little towards the light: brighter where the heap falls away from it
        float a2 = texture2D(tNoise, pa + vec2(-0.02, 0.03)).r;
        vec2 q = p * 2.1 + vec2(uTime * 0.017, -uTime * 0.021) + a * 0.05;
        // round heaps: the noise folded over
        float b = 1.0 - abs(texture2D(tNoise, q).r * 2.0 - 1.0);
        float b2 = 1.0 - abs(texture2D(tNoise, q + vec2(-0.02, 0.03)).r * 2.0 - 1.0);
        float edge = vAt.y + (0.5 - a * 0.75 - b * 0.25) * 0.8;
        float body = 1.0 - smoothstep(0.5, 0.62, edge);
        float lit = clamp(0.34 + (a - a2) * 2.4 + (b - b2) * 0.55 + (a - 0.5) * 0.35, 0.0, 1.0);
        vec3 c = mix(uDark, uLit, lit * (0.65 + 0.5 * vAt.y));
        // the foot is lost in the blowing sand
        c = mix(uAir, c, smoothstep(0.05, 0.3, vAt.y));
        float near = exp(-abs(vAt.x - uStrike) * 3.2);
        c += vec3(1.0, 0.84, 0.72) * uFlash * near * (0.25 + 0.9 * lit);
        gl_FragColor = vec4(c, body);
        #include <colorspace_fragment>
      }
    `,
  );

  // ---- sand running over the ground, across the road too ----
  const drift = see(
    ground,
    4,
    /* glsl */ `
      varying vec2 vAt;
      varying float vFar;
      void main() {
        vAt = position.xz;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vFar = -view.z;
        gl_Position = projectionMatrix * view;
      }
    `,
    /* glsl */ `
      uniform sampler2D tNoise;
      uniform float uTime, uLevel, uGust, uFlash;
      uniform vec3 uLit;
      varying vec2 vAt;
      varying float vFar;
      void main() {
        // z repeats with the land every 240 units: whole tiles only
        float slow = texture2D(tNoise, vec2(vAt.x * 0.011 - uTime * 0.16, vAt.y * 0.025)).r;
        float fast = texture2D(tNoise, vec2(vAt.x * 0.026 - uTime * 0.62, vAt.y * 0.15 + slow * 0.35)).r;
        float s = smoothstep(0.5, 0.86, slow * 0.5 + fast * 0.55 + uGust * 0.1);
        float a = s * (0.25 + 0.65 * uLevel) * smoothstep(4.0, 12.0, vFar) * (1.0 - smoothstep(70.0, 130.0, vFar));
        gl_FragColor = vec4(uLit * (0.95 + uFlash * 0.5), a * 0.8);
        #include <colorspace_fragment>
      }
    `,
  );
  const driftMat = drift.material as THREE.ShaderMaterial;
  driftMat.polygonOffset = true;
  // only a little: seen from low down, more would pull the sand over the foot of every rock
  driftMat.polygonOffsetFactor = -1;
  driftMat.polygonOffsetUnits = -2;
  group.remove(drift);

  // ---- clouds of sand crossing the road ----
  const rnd = sequence(9100);
  const clouds = high ? 9 : 4;
  const cloudGeo = keep(new THREE.InstancedBufferGeometry());
  const plane = new THREE.PlaneGeometry(2, 2);
  cloudGeo.setIndex(plane.index);
  cloudGeo.setAttribute('position', plane.getAttribute('position'));
  cloudGeo.setAttribute(
    'aSeed',
    new THREE.InstancedBufferAttribute(
      Float32Array.from({ length: clouds * 4 }, (_, i) =>
        i % 4 === 0 ? (Math.floor(i / 4) + rnd() * 0.6) / clouds : rnd(),
      ),
      4,
    ),
  );
  cloudGeo.instanceCount = clouds;
  see(
    cloudGeo,
    5,
    /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime, uDist, uLevel, uGust;
      varying vec2 vUv;
      varying vec2 vOwn;
      varying float vAlpha;
      void main() {
        // each one crosses from left to right, slower than the grains, coming nearer with the ride
        float d = 100.0 - mod(aSeed.x * 90.0 + uDist, 90.0);
        float x = mod(aSeed.y * 130.0 + uTime * (13.0 + 9.0 * aSeed.z), 130.0) - 65.0;
        vec2 size = vec2(15.0 + 13.0 * aSeed.z, 3.6 + 4.4 * aSeed.w);
        vec3 p = vec3(x + position.x * size.x, size.y * 0.62 + position.y * size.y, 9.0 - d);
        vUv = position.xy;
        vOwn = aSeed.zw * 7.0;
        vAlpha = (0.12 + 0.5 * uLevel) * (0.7 + 0.5 * uGust)
          * smoothstep(9.0, 26.0, d) * (1.0 - smoothstep(80.0, 99.0, d))
          * (1.0 - smoothstep(48.0, 64.0, abs(x)));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }
    `,
    /* glsl */ `
      uniform sampler2D tNoise;
      uniform float uTime, uFlash;
      uniform vec3 uLit, uAir;
      varying vec2 vUv;
      varying vec2 vOwn;
      varying float vAlpha;
      void main() {
        float n = texture2D(tNoise, vUv * vec2(0.3, 0.16) + vOwn - vec2(uTime * 0.11, uTime * 0.02)).r;
        float r = dot(vUv, vUv);
        float a = smoothstep(0.3, 0.85, n + 0.32 - r * 0.62) * (1.0 - smoothstep(0.55, 1.0, r));
        gl_FragColor = vec4(mix(uAir, uLit, n) * (1.0 + uFlash * 0.35), a * vAlpha);
        #include <colorspace_fragment>
      }
    `,
  );

  // ---- grains flying by ----
  const grains = high ? 420 : 150;
  const grainGeo = keep(new THREE.InstancedBufferGeometry());
  grainGeo.setIndex(plane.index);
  grainGeo.setAttribute('position', plane.getAttribute('position'));
  grainGeo.setAttribute(
    'aSeed',
    new THREE.InstancedBufferAttribute(
      Float32Array.from({ length: grains * 4 }, () => rnd()),
      4,
    ),
  );
  grainGeo.instanceCount = grains;
  see(
    grainGeo,
    6,
    /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime, uDist, uLevel, uGust, uDunes, uClimb;
      varying vec2 vUv;
      varying float vAlpha;
      ${LAND_GLSL}
      void main() {
        float d = ${GRAIN_SPAN.toFixed(1)} - mod(aSeed.x * ${GRAIN_SPAN.toFixed(1)} + uDist * 1.1, ${GRAIN_SPAN.toFixed(1)});
        float speed = 26.0 + 30.0 * aSeed.w;
        float wide = 16.0 + d * 1.3;
        float x = mod(aSeed.y * 2.0 * wide + uTime * speed, 2.0 * wide) - wide;
        float y = 0.15 + aSeed.z * aSeed.z * (3.0 + d * 0.26) + sin(uTime * 3.0 + aSeed.w * 40.0) * 0.15;
        // a streak along its own flight, falling a little
        vec3 along = normalize(vec3(1.0, -0.07 - 0.1 * aSeed.w, 0.16));
        float len = (0.35 + 1.5 * aSeed.w) * (0.5 + 0.7 * uLevel);
        vec3 p = vec3(x, y + uClimb * d * 0.5, 7.0 - d) + along * position.x * len;
        p.y += position.y * (0.008 + 0.0011 * d);
        vUv = position.xy;
        vAlpha = step(aSeed.w * 0.55 + aSeed.x * 0.4, uLevel + 0.12 * uGust)
          * (0.35 + 0.5 * aSeed.z) * smoothstep(3.0, 9.0, d) * (1.0 - smoothstep(44.0, 59.0, d));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }
    `,
    /* glsl */ `
      uniform vec3 uLit;
      uniform float uFlash;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        gl_FragColor = vec4(uLit * (1.35 + uFlash), vAlpha * (1.0 - vUv.x * vUv.x));
        #include <colorspace_fragment>
      }
    `,
  );
  plane.dispose();

  // ---- lightning: three bolts, one shown at a time ----
  const boltMat = keep(
    new THREE.MeshBasicMaterial({
      fog: false,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // flat ribbons: the second pass of a see-through two-sided material would only cost
      forceSinglePass: true,
    }),
  );
  boltMat.color.setRGB(1, 0.93, 0.86).multiplyScalar(hdr ? 5 : 1);
  const bolts = [0, 1, 2].map((k) => {
    const r = sequence(9900 + k * 61);
    const pos: number[] = [];
    const fork = (x: number, y: number, w: number, to: number, drift: number): void => {
      while (y > to) {
        const ny = y - 3 - r() * 7;
        const nx = x + (r() - 0.5) * 9 + drift;
        const nw = Math.max(0.12, w * 0.95);
        pos.push(
          x - w,
          y,
          0,
          x + w,
          y,
          0,
          nx - nw,
          ny,
          0,
          nx - nw,
          ny,
          0,
          x + w,
          y,
          0,
          nx + nw,
          ny,
          0,
        );
        if (w > 0.3 && r() < 0.32) fork(nx, ny, w * 0.45, ny - 14 - r() * 26, r() > 0.5 ? 3 : -3);
        [x, y, w] = [nx, ny, nw];
      }
    };
    fork(0, 112, 0.62, -4, (r() - 0.5) * 2);
    const geo = keep(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(geo, boltMat);
    m.frustumCulled = false;
    m.visible = false;
    group.add(m);
    return m;
  });

  const horizon = new THREE.Color();
  return {
    group,
    drift,
    setLook(look) {
      u.uDunes.value = look.dunes;
      horizon.set(look.horizon);
    },
    update(f, cam) {
      const { level, gust, lightning } = f;
      if (!reduced) u.uTime.value += f.dtSec * (0.45 + 0.55 * level);
      u.uDist.value = f.dist % (90 * GRAIN_SPAN);
      u.uClimb.value = f.climb;
      u.uLevel.value = level;
      u.uGust.value = gust;
      // the harder it blows, the darker and redder the dust
      u.uAir.value.copy(horizon).multiplyScalar(1 - 0.42 * level);
      u.uLit.value.copy(horizon).multiplyScalar(1.1 - 0.3 * level);
      u.uDark.value.setRGB(0.12, 0.05, 0.025).multiplyScalar(1 - 0.45 * level);
      wall.position.set(cam.position.x, 0, cam.position.z);
      const flash = reduced ? 0 : lightning.flash * Math.max(0, (level - 0.55) / 0.45);
      u.uFlash.value = flash;
      const turn = Math.sin(lightning.strike * 5.7) * 0.42;
      u.uStrike.value = turn;
      bolts.forEach((b, i) => {
        b.visible = flash > 0.12 && i === lightning.strike % bolts.length;
        if (!b.visible) return;
        b.position.set(
          cam.position.x + Math.sin(turn) * (WALL_FAR - 12),
          0,
          cam.position.z - Math.cos(turn) * (WALL_FAR - 12),
        );
        b.scale.x = lightning.strike % 2 ? -1 : 1;
      });
      boltMat.opacity = Math.min(1, flash * 1.8);
    },
  };
}
