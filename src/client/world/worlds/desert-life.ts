import * as THREE from 'three';
import type { DesertLook, DesertLookId } from '../../../domain/desert-world';
import type { WorldQuality } from '../world';
import { LAND_GLSL } from './desert-land';
import { sequence } from './desert-textures';
import { hash01 } from './road-model';

/**
 * What moves in the Desert world besides the ride: a skein of birds crossing the sky, soaring birds
 * that circle on warm air, wisps of dust running over the sand and small dust devils beside the
 * road. Each flock is one draw call and all the dust is one more; wings, wisps and grains move on
 * the graphics card. With reduced motion the birds hang still and there is no moving dust.
 */

export interface LifeLook {
  /** A skein passes now and then; soaring birds circle ahead. */
  skein: boolean;
  soaring: boolean;
  /** Wisps of dust over the sand, 0..1. */
  dust: number;
  /** Dust devils beside the road. */
  devils: boolean;
}

/** The storm brings its own sand, and nothing flies in it; the night is still. */
export const LIFE: Readonly<Record<DesertLookId, LifeLook>> = {
  dawn: { skein: true, soaring: false, dust: 0.35, devils: false },
  caravan: { skein: true, soaring: true, dust: 0.9, devils: true },
  dunes: { skein: true, soaring: true, dust: 1, devils: true },
  oasis: { skein: true, soaring: true, dust: 0.25, devils: false },
  canyon: { skein: false, soaring: true, dust: 0.6, devils: false },
  storm: { skein: false, soaring: false, dust: 0, devils: false },
  sunset: { skein: true, soaring: true, dust: 0.8, devils: true },
  night: { skein: false, soaring: false, dust: 0.15, devils: false },
};

export interface LifeCounts {
  skein: number;
  soaring: number;
  wisps: number;
  /** Puffs of one dust devil. */
  devil: number;
}

/** Light qualities get fewer particles; the phone's own (`low`) the fewest. */
export const LIFE_COUNTS: Readonly<Record<WorldQuality, LifeCounts>> = {
  low: { skein: 9, soaring: 4, wisps: 9, devil: 18 },
  high: { skein: 15, soaring: 6, wisps: 16, devil: 32 },
  cinema: { skein: 21, soaring: 8, wisps: 30, devil: 64 },
};

/**
 * Dust devils that can be in view at once, and the way from one to the next: long enough that the
 * next one is still out of sight when it takes the place of the one ridden past.
 */
export const DEVILS = 2;
const DEVIL_EVERY = 130;
/** A devil rises this far ahead and is gone before the rider reaches it. */
const DEVIL_FROM = 165;
const DEVIL_GONE = 14;

export interface DevilSite {
  /** Off the middle of the road, and place along the ride. */
  off: number;
  w: number;
  /** 0 = none, 1 = at its full height. */
  strength: number;
}

const ramp = (a: number, b: number, v: number): number => {
  const u = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** The dust devils around distance `dist` at second `t`: they wander, but never over the road. */
export function devilsAt(dist: number, t: number, out: DevilSite[]): DevilSite[] {
  const first = Math.floor((dist + DEVIL_GONE) / DEVIL_EVERY);
  for (let i = 0; i < out.length; i++) {
    // every site keeps its own place in the list while it is in view
    const k = first + ((((i - first) % out.length) + out.length) % out.length);
    const h = k * 37 + 400;
    const site = out[i]!;
    const side = hash01(h) > 0.5 ? 1 : -1;
    site.w = (k + 0.2 + hash01(h + 1) * 0.6) * DEVIL_EVERY;
    site.off = side * (19 + hash01(h + 2) * 20 + Math.sin(t * 0.23 + k) * 5);
    const d = site.w - dist;
    site.strength =
      ramp(DEVIL_GONE, DEVIL_GONE + 16, d) * (1 - ramp(DEVIL_FROM - 45, DEVIL_FROM, d));
  }
  return out;
}

/** One pass of the skein: seconds from one to the next, and how long it is on its way. */
const SKEIN_EVERY = 46;
const SKEIN_TIME = 36;

export interface FlockPlace {
  x: number;
  y: number;
  z: number;
  /** Way it flies: turn from straight ahead, radians, to the right positive. */
  heading: number;
  shown: boolean;
}

/** Where the skein is at second `t`, seen from the rider; every pass takes another way. */
export function skeinAt(t: number, out: FlockPlace): FlockPlace {
  const k = Math.floor(t / SKEIN_EVERY);
  const u = (t - k * SKEIN_EVERY) / SKEIN_TIME;
  const side = k % 2 === 0 ? 1 : -1;
  const h = k * 13 + 900;
  const from = -side * (62 + hash01(h) * 20);
  const to = side * (120 + hash01(h + 1) * 50);
  const [near, far] = [-62 - hash01(h + 2) * 20, -165 - hash01(h + 3) * 40];
  out.x = from + (to - from) * u;
  out.z = near + (far - near) * u;
  out.y = 27 + hash01(h + 4) * 10 + 14 * u;
  out.heading = Math.atan2(to - from, near - far);
  out.shown = u <= 1;
  return out;
}

/** A bird seen from above: body, tail and two wings of two parts; 1 = half the wingspan. */
function birdGeometry(): THREE.InstancedBufferGeometry {
  const pos: number[] = [];
  const tri = (...v: number[]): void => void pos.push(...v);
  for (const s of [-1, 1]) {
    tri(s * 0.04, 0, -0.2, s * 0.46, 0, -0.3, s * 0.42, 0, 0.08);
    tri(s * 0.04, 0, -0.2, s * 0.42, 0, 0.08, s * 0.04, 0, 0.16);
    tri(s * 0.46, 0, -0.3, s, 0, 0.1, s * 0.42, 0, 0.08);
    // body, high and low side
    tri(0, 0, -0.52, s * 0.08, 0, -0.08, 0, 0.07, -0.06);
    tri(s * 0.08, 0, -0.08, 0, 0, 0.4, 0, 0.07, -0.06);
    tri(0, 0, -0.52, s * 0.08, 0, -0.08, 0, -0.08, -0.06);
    tri(s * 0.08, 0, -0.08, 0, 0, 0.4, 0, -0.08, -0.06);
  }
  tri(0, 0, 0.26, -0.13, 0, 0.56, 0.13, 0, 0.56);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return geo;
}

/** Both flocks share one shader: `aSoar` 1 = circles on still wings, 0 = keeps its place and flaps. */
const BIRD_VERTEX = /* glsl */ `
  attribute vec4 aPlace;
  attribute float aSoar;
  uniform float uTime, uHeading;
  uniform vec3 uAt;
  varying float vUp;
  void main() {
    float own = aPlace.w * 6.2832;
    // now and then a few strokes, then a glide; the soaring ones hardly ever
    float work = smoothstep(-0.5, 0.4, sin(uTime * 0.55 + own * 1.7));
    work = mix(work, smoothstep(0.9, 1.0, sin(uTime * 0.31 + own)), aSoar);
    float beat = uTime * mix(7.5, 5.0, aSoar) + own;
    float arm = mix(0.2, sin(beat) * 0.75, work);
    float hand = mix(0.12, sin(beat - 0.9) * 1.1, work);
    vec3 p = position;
    float span = abs(p.x);
    p.y += min(span, 0.44) * arm + max(span - 0.44, 0.0) * hand;
    p.x *= 1.0 - 0.14 * work * abs(arm);
    vUp = p.y;

    // the soaring ones lean into their circle
    float turn = own + uTime * (0.3 + 0.08 * aPlace.y);
    float bank = aSoar * 0.5;
    p.xy = mat2(cos(bank), -sin(bank), sin(bank), cos(bank)) * p.xy;
    p *= mix(1.7, 2.1, aSoar) * (0.85 + 0.3 * fract(aPlace.w * 7.3));
    // the nose along the circle, its middle on the side of the lower wing
    float head = mix(uHeading, turn + 3.14159, aSoar);
    vec3 off = aPlace.xyz;
    off.xy += 0.5 * vec2(sin(uTime * 0.6 + own), sin(uTime * 0.83 + own * 2.0));
    vec3 circle = vec3(cos(turn) * aPlace.x, aPlace.y * 7.0 + sin(uTime * 0.2 + own), sin(turn) * aPlace.x);
    float c = cos(uHeading);
    float s = sin(uHeading);
    off = mix(vec3(off.x * c - off.z * s, off.y, off.x * s + off.z * c), circle, aSoar);
    c = cos(head);
    s = sin(head);
    p = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
    gl_Position = projectionMatrix * viewMatrix * vec4(uAt + off + p, 1.0);
  }
`;

const BIRD_FRAGMENT = /* glsl */ `
  uniform vec3 uDark, uRim;
  varying float vUp;
  void main() {
    gl_FragColor = vec4(mix(uDark, uRim, smoothstep(0.02, 0.5, vUp) * 0.35), 1.0);
    #include <colorspace_fragment>
  }
`;

/**
 * Wisps (kind 0) find their own place on the sand from the distance ridden, like the grass; the
 * puffs of a dust devil (kind 1 and up) turn around its axis, narrow at the foot.
 */
const DUST_VERTEX = /* glsl */ `
  attribute vec4 aSeed;
  attribute float aKind;
  uniform float uDist, uClimb, uDunes, uTime, uAmount;
  uniform vec3 uDevil[${DEVILS}];
  varying vec2 vAt;
  varying vec4 vLook;
  ${LAND_GLSL}
  float hash(float a, float b) { return fract(sin(a * 12.9898 + b * 78.233) * 43758.5453); }
  void main() {
    const float SPAN = 110.0;
    vAt = position.xy;
    vec2 size;
    vec3 at;
    float alpha;
    float lit;
    if (aKind < 0.5) {
      float from = uDist + 4.0;
      float ahead = mod(aSeed.x * SPAN - from, SPAN);
      float lap = mod(floor((from + ahead) / SPAN + 0.5 - aSeed.x), 61.0);
      float w = from + ahead;
      float d = ahead + 4.0;
      // blown from left to right: it gathers, runs and settles again
      float run = uTime * (0.1 + 0.05 * aSeed.z) + aSeed.y + hash(aSeed.w * 90.0, lap);
      float go = fract(run);
      float x = mix(-44.0, 44.0, hash(floor(run) + aSeed.w * 50.0, lap + 3.0)) + (go - 0.5) * 30.0;
      size = vec2(6.0 + 8.0 * aSeed.w, 0.55 + 0.8 * aSeed.z) * (0.6 + 0.6 * go);
      float y = (terrainOf(x + bendOf(uDist), w) - rollOf(uDist)) * uDunes + uClimb * d * 0.5;
      at = vec3(x, y + size.y * 0.55, -d);
      alpha = uAmount * 0.6 * sin(go * 3.1416) * smoothstep(0.0, 14.0, ahead)
        * (1.0 - smoothstep(70.0, SPAN, ahead));
      lit = 0.75;
    } else {
      vec3 devil = aKind < 1.5 ? uDevil[0] : uDevil[1];
      float w = devil.y;
      float d = w - uDist;
      // puffs climb as they turn, all at one pace: so the column never tears
      float h = fract(aSeed.x + uTime * 0.09);
      float tall = 14.0 * (0.35 + 0.65 * devil.z);
      float turn = aSeed.z * 6.2832 - uTime * (5.5 - 3.0 * h) + h * 5.0;
      float wide = 0.25 + 1.3 * pow(h, 1.4) + 1.5 * exp(-h * 14.0);
      vec2 sway = vec2(sin(uTime * 0.7 + h * 3.4 + aKind), cos(uTime * 0.5 + h * 2.6)) * 1.5 * h;
      float x = devil.x + sway.x + cos(turn) * wide;
      float y = (terrainOf(devil.x + bendOf(uDist), w) - rollOf(uDist)) * uDunes + uClimb * d * 0.5;
      size = (0.75 + 0.95 * h + 0.35 * aSeed.w) * vec2(0.95, 1.5);
      at = vec3(x, y + h * tall + 0.25, -d + sway.y + sin(turn) * wide);
      alpha = devil.z * step(0.01, devil.z) * (1.0 - smoothstep(0.35, 1.0, h)) * 0.55;
      // the side towards the sun is brighter: that makes it round
      lit = 0.62 - 0.4 * cos(turn);
    }
    vLook = vec4(alpha, lit, aSeed.w * 30.0, aKind);
    vec4 view = viewMatrix * vec4(at, 1.0);
    // what cannot be seen costs nothing
    view.xy += position.xy * size * step(0.004, alpha);
    gl_Position = projectionMatrix * view;
  }
`;

const DUST_FRAGMENT = /* glsl */ `
  uniform vec3 uShade, uLit;
  uniform float uTime;
  varying vec2 vAt;
  varying vec4 vLook;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    float soft = max(1.0 - dot(vAt, vAt), 0.0);
    bool wisp = vLook.w < 0.5;
    // a wisp is torn into long threads that the wind pulls along; a puff only has an uneven rim
    vec2 p = vAt * (wisp ? vec2(1.6, 3.2) : vec2(1.8)) + vLook.z;
    p.x -= uTime * (wisp ? 0.9 : 0.4);
    float torn = noise(p) * 0.65 + noise(p * vec2(2.3, 2.7)) * 0.35;
    float a = wisp
      ? soft * smoothstep(0.38, 0.85, torn + soft * 0.12)
      : soft * soft * smoothstep(0.1, 0.75, torn + soft * 0.35);
    gl_FragColor = vec4(mix(uShade, uLit, clamp(vLook.y + vAt.y * 0.15, 0.0, 1.0)), a * vLook.x);
    #include <colorspace_fragment>
  }
`;

export interface LifeFrame {
  dtSec: number;
  dist: number;
  climb: number;
  /** Turns a place off the road into one seen from the rider. */
  bendAt(w: number): number;
  /** Where the rider is on the road (the birds stay around him). */
  x: number;
  /** How far the things of the world have grown in at the start, 0..1. */
  grown: number;
}

export interface Life {
  /** Two flocks and the dust: one draw call each. */
  group: THREE.Group;
  setLook(id: DesertLookId, look: DesertLook): void;
  update(f: LifeFrame): void;
}

export function createLife(
  quality: WorldQuality,
  reduced: boolean,
  keep: <T extends { dispose(): void }>(d: T) => T,
): Life {
  const n = LIFE_COUNTS[quality];
  const rnd = sequence(7300);
  const group = new THREE.Group();
  const time = { value: 0 };
  const birdColors = { uDark: { value: new THREE.Color() }, uRim: { value: new THREE.Color() } };

  const flock = (places: number[], soar: 0 | 1) => {
    const geo = keep(birdGeometry());
    const count = places.length / 4;
    geo.setAttribute('aPlace', new THREE.InstancedBufferAttribute(new Float32Array(places), 4));
    geo.setAttribute(
      'aSoar',
      new THREE.InstancedBufferAttribute(new Float32Array(count).fill(soar), 1),
    );
    geo.instanceCount = count;
    const at = { value: new THREE.Vector3() };
    const heading = { value: 0 };
    const mat = keep(
      new THREE.ShaderMaterial({
        uniforms: { uTime: time, uAt: at, uHeading: heading, ...birdColors },
        vertexShader: BIRD_VERTEX,
        fragmentShader: BIRD_FRAGMENT,
        side: THREE.DoubleSide,
      }),
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    group.add(mesh);
    return { mesh, at: at.value, heading };
  };

  // an uneven V: the leader, then one on each side in turn
  const wedge: number[] = [];
  for (let i = 0; i < n.skein; i++) {
    const back = Math.ceil(i / 2);
    const side = i % 2 === 0 ? 1 : -1;
    wedge.push(
      side * back * 2.5 + (rnd() - 0.5) * 0.9,
      (rnd() - 0.5) * 1.2,
      back * 2.1 + (rnd() - 0.5) * 1.4,
      rnd(),
    );
  }
  const skein = flock(wedge, 0);
  const circles: number[] = [];
  for (let i = 0; i < n.soaring; i++) {
    circles.push(7 + rnd() * 9, rnd(), 0, (i + rnd() * 0.6) / n.soaring);
  }
  const soaring = flock(circles, 1);

  const dustGeo = keep(new THREE.InstancedBufferGeometry());
  const plane = new THREE.PlaneGeometry(2, 2);
  dustGeo.setIndex(plane.index);
  dustGeo.setAttribute('position', plane.getAttribute('position'));
  const total = n.wisps + n.devil * DEVILS;
  const seeds = new Float32Array(total * 4);
  const kinds = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const inDevil = i - n.wisps;
    const kind = inDevil < 0 ? 0 : 1 + Math.floor(inDevil / n.devil);
    const step = kind === 0 ? i / n.wisps : (inDevil % n.devil) / n.devil;
    seeds.set([step, rnd(), rnd(), rnd()], i * 4);
    kinds[i] = kind;
  }
  dustGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  dustGeo.setAttribute('aKind', new THREE.InstancedBufferAttribute(kinds, 1));
  const u = {
    uTime: time,
    uDist: { value: 0 },
    uClimb: { value: 0 },
    uDunes: { value: 1 },
    uAmount: { value: 0 },
    uDevil: { value: Array.from({ length: DEVILS }, () => new THREE.Vector3()) },
    uShade: { value: new THREE.Color() },
    uLit: { value: new THREE.Color() },
  };
  const dust = new THREE.Mesh(
    dustGeo,
    keep(
      new THREE.ShaderMaterial({
        uniforms: u,
        vertexShader: DUST_VERTEX,
        fragmentShader: DUST_FRAGMENT,
        transparent: true,
        depthWrite: false,
      }),
    ),
  );
  dust.frustumCulled = false;
  dust.renderOrder = 4;
  group.add(dust);

  let shown: LifeLook = LIFE.dawn;
  /** Between the walls of the canyon only the strip of sky over the road is free. */
  let overhead = false;
  const place: FlockPlace = { x: 0, y: 0, z: 0, heading: 0, shown: false };
  const devils: DevilSite[] = Array.from({ length: DEVILS }, () => ({ off: 0, w: 0, strength: 0 }));
  const air = new THREE.Color();

  return {
    group,
    setLook(id, look) {
      shown = LIFE[id];
      overhead = id === 'canyon';
      air.set(look.horizon);
      birdColors.uDark.value.set(0x1d1216).lerp(air, 0.015);
      birdColors.uRim.value.set(0x5a3a30).lerp(air, 0.12);
      u.uDunes.value = look.dunes;
      u.uLit.value
        .set(look.sand)
        .lerp(air, 0.65)
        .multiplyScalar(0.5 + 0.5 * look.light);
      u.uShade.value.set(look.sand).multiplyScalar(0.55).lerp(air, 0.2);
    },
    update(f) {
      if (!reduced) time.value += f.dtSec;
      // the first skein is already in the sky when the ride starts
      const t = time.value + 9;
      skeinAt(t, place);
      skein.mesh.visible = shown.skein && place.shown && f.grown > 0;
      skein.at.set(place.x + f.x, place.y, place.z);
      skein.heading.value = place.heading;
      soaring.mesh.visible = shown.soaring && f.grown > 0;
      soaring.at.set(
        f.x + (overhead ? Math.sin(t * 0.05) * 8 : 34 + Math.sin(t * 0.05) * 22),
        overhead ? 38 : 27,
        -98 + Math.cos(t * 0.037) * 16,
      );

      dust.visible = !reduced && shown.dust > 0 && f.grown > 0;
      if (!dust.visible) return;
      dustGeo.instanceCount = shown.devils ? total : n.wisps;
      u.uDist.value = f.dist;
      u.uClimb.value = f.climb;
      u.uAmount.value = shown.dust * f.grown;
      if (!shown.devils) return;
      devilsAt(f.dist, time.value, devils);
      for (let i = 0; i < DEVILS; i++) {
        const s = devils[i]!;
        u.uDevil.value[i]!.set(f.bendAt(s.w) + s.off, s.w, s.strength * f.grown);
      }
    },
  };
}
