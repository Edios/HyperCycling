import * as THREE from 'three';

/**
 * Scene Kit SK4 bloom (WebGL, Standard quality only): after the world is drawn, the frame is copied
 * from the canvas, its bright parts are taken at a quarter of the resolution, blurred in two passes
 * and added back. The world itself renders exactly as before, and with the bloom off no pass runs.
 * Three targets and one quad are made once; a frame allocates nothing.
 */

export interface Bloom {
  /** Adds the glow to what is on the canvas; `strength` 0..1. */
  render(strength: number): void;
  dispose(): void;
}

/** Luminance from which a pixel glows. */
const THRESHOLD = 0.55;
/** The blur works on the frame shrunk this many times each way. */
const SHRINK = 4;

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

function material(fragmentShader: string, additive = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: null },
      uStep: { value: new THREE.Vector2() },
      uStrength: { value: 0 },
    },
    vertexShader: VERTEX,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    transparent: additive,
    blending: additive ? THREE.AdditiveBlending : THREE.NoBlending,
  });
}

export function createBloom(renderer: THREE.WebGLRenderer): Bloom {
  const size = new THREE.Vector2();
  let frame: THREE.FramebufferTexture | undefined;
  const target = (): THREE.WebGLRenderTarget =>
    new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
  const a = target();
  const b = target();

  const bright = material(/* glsl */ `
    uniform sampler2D uMap;
    uniform vec2 uStep;
    varying vec2 vUv;
    void main() {
      // four taps cover the shrunk pixel, then only what is brighter than the threshold stays
      vec3 c = texture2D(uMap, vUv + uStep * vec2(-1.0, -1.0)).rgb
        + texture2D(uMap, vUv + uStep * vec2(1.0, -1.0)).rgb
        + texture2D(uMap, vUv + uStep * vec2(-1.0, 1.0)).rgb
        + texture2D(uMap, vUv + uStep * vec2(1.0, 1.0)).rgb;
      c *= 0.25;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      gl_FragColor = vec4(c * smoothstep(${THRESHOLD.toFixed(2)}, 1.0, l), 1.0);
    }
  `);
  const blur = material(/* glsl */ `
    uniform sampler2D uMap;
    uniform vec2 uStep;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(uMap, vUv).rgb * 0.227;
      c += (texture2D(uMap, vUv + uStep * 1.385).rgb + texture2D(uMap, vUv - uStep * 1.385).rgb) * 0.316;
      c += (texture2D(uMap, vUv + uStep * 3.231).rgb + texture2D(uMap, vUv - uStep * 3.231).rgb) * 0.070;
      gl_FragColor = vec4(c, 1.0);
    }
  `);
  const add = material(
    /* glsl */ `
    uniform sampler2D uMap;
    uniform float uStrength;
    varying vec2 vUv;
    void main() {
      gl_FragColor = vec4(texture2D(uMap, vUv).rgb * uStrength, 1.0);
    }
  `,
    true,
  );

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geometry = new THREE.PlaneGeometry(2, 2);
  const quad = new THREE.Mesh(geometry, bright);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);

  const pass = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void => {
    quad.material = m;
    renderer.setRenderTarget(to);
    renderer.render(scene, camera);
  };
  const uniform = (m: THREE.ShaderMaterial, name: string): THREE.IUniform => m.uniforms[name]!;

  /** (Re)makes the copy texture and the targets when the canvas size changed. */
  const fit = (): THREE.FramebufferTexture => {
    renderer.getDrawingBufferSize(size);
    if (frame && frame.image.width === size.x && frame.image.height === size.y) return frame;
    frame?.dispose();
    frame = new THREE.FramebufferTexture(size.x, size.y);
    frame.minFilter = THREE.LinearFilter;
    frame.magFilter = THREE.LinearFilter;
    const w = Math.max(1, Math.floor(size.x / SHRINK));
    const h = Math.max(1, Math.floor(size.y / SHRINK));
    a.setSize(w, h);
    b.setSize(w, h);
    return frame;
  };

  return {
    render(strength: number): void {
      if (strength <= 0.001) return;
      const map = fit();
      renderer.copyFramebufferToTexture(map);
      uniform(bright, 'uMap').value = map;
      (uniform(bright, 'uStep').value as THREE.Vector2).set(1 / size.x, 1 / size.y);
      pass(bright, a);
      uniform(blur, 'uMap').value = a.texture;
      (uniform(blur, 'uStep').value as THREE.Vector2).set(1 / a.width, 0);
      pass(blur, b);
      uniform(blur, 'uMap').value = b.texture;
      (uniform(blur, 'uStep').value as THREE.Vector2).set(0, 1 / a.height);
      pass(blur, a);
      uniform(add, 'uMap').value = a.texture;
      uniform(add, 'uStrength').value = strength;
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      pass(add, null);
      renderer.autoClear = autoClear;
    },
    dispose(): void {
      frame?.dispose();
      a.dispose();
      b.dispose();
      geometry.dispose();
      bright.dispose();
      blur.dispose();
      add.dispose();
    },
  };
}
