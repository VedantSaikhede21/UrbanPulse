/** The light on the desk: soft shadows that blur with distance, and the shade of palm leaves at the window. */
import * as T from 'three';

/** Shared by every material: the leaf picture, where it lies and how it moves, and noise that changes each frame. */
export const light = {
  uLeaf: { value: null as T.Texture | null },
  uShift: { value: new T.Vector4(0, 0, 1, 0) },
  uSeed: { value: 0 },
};

const softSun = /* glsl */ `
#if NUM_DIR_LIGHT_SHADOWS > 0
uniform sampler2D uLeaf; uniform vec4 uShift; uniform float uSeed;
vec2 spot(int i, float n, float a){ float r = sqrt((float(i) + .5) / n), t = float(i) * 2.399963 + a; return r * vec2(cos(t), sin(t)); }
float softSun(sampler2D map, vec4 c){
  vec3 p = c.xyz / c.w;
  vec2 q = p.xy + uShift.xy;
  q += .006 * vec2(sin(uShift.w * .9 + q.y * 7.), sin(uShift.w * .7 + q.x * 6.));
  float leaf = mix(1., texture2D(uLeaf, q).r, uShift.z);
  if (p.x < 0. || p.x > 1. || p.y < 0. || p.y > 1. || p.z > 1.) return leaf;
  p.z -= .0009;
  float a = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uSeed);
  // First look how far away the thing is that throws the shadow, then blur by that much.
  float sum = 0., hit = 0.;
  for (int i = 0; i < 10; i++) { float d = unpackRGBAToDepth(texture2D(map, p.xy + spot(i, 10., a) * .006)); if (d < p.z) { sum += d; hit += 1.; } }
  if (hit < .5) return leaf;
  float w = clamp((p.z - sum / hit) * .06, .0005, .006), s = 0.;
  for (int i = 0; i < 16; i++) s += step(p.z, unpackRGBAToDepth(texture2D(map, p.xy + spot(i, 16., a) * w)));
  return min(leaf, s / 16.);
}
#endif`;

const SHADOW_CALL = /getShadow\( directionalShadowMap\[ i \][^?]*?vDirectionalShadowCoord\[ i \] \)/;
const lightsBegin = T.ShaderChunk.lights_fragment_begin.replace(SHADOW_CALL, 'softSun( directionalShadowMap[ i ], vDirectionalShadowCoord[ i ] )');

type PaintOptions = T.MeshStandardMaterialParameters & { matte?: boolean };

/** A painted surface under that light. `matte` takes the shine off paper and cloth. */
export function paint({ matte, ...options }: PaintOptions): T.MeshStandardMaterial {
  const material = new T.MeshStandardMaterial({ roughness: 0.7, ...options });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, light);
    let code = shader.fragmentShader
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${softSun}`)
      .replace('#include <lights_fragment_begin>', lightsBegin);
    if (matte) code = code.replace('#include <lights_physical_fragment>', T.ShaderChunk.lights_physical_fragment.replace('vec3( 0.04 )', 'vec3( 0.008 )'));
    shader.fragmentShader = code;
  };
  material.customProgramCacheKey = () => (matte ? 'desk-matte' : 'desk');
  return material;
}

/** Palm leaves, black on white. */
export function palmShade(): T.Texture {
  const size = 384;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#000';
  const frond = (x: number, y: number, angle: number, length: number) => {
    for (let k = 0; k < 15; k++) {
      const at = k / 14;
      const px = x + Math.cos(angle) * length * at;
      const py = y + Math.sin(angle) * length * at + 7 * Math.sin(at * 3);
      for (const side of [-1, 1]) {
        const a = angle + side * (1 - 0.3 * at);
        const l = 24 * (1 - 0.55 * at);
        const ex = Math.cos(a);
        const ey = Math.sin(a);
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + ex * l * 0.45 - ey * 3.2, py + ey * l * 0.45 + ex * 3.2);
        g.lineTo(px + ex * l, py + ey * l);
        g.lineTo(px + ex * l * 0.45 + ey * 3.2, py + ey * l * 0.45 - ex * 3.2);
        g.fill();
      }
    }
  };
  frond(62, 176, 0.3, 100);
  frond(70, 292, -0.2, 92);
  frond(330, 110, 2.8, 66);
  frond(120, 66, 0.9, 66);
  frond(300, 330, 3.7, 60);
  const texture = new T.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = T.LinearFilter;
  return texture;
}

/** Woven cloth: how its surface leans, and how its color varies. */
export function linen(): [normal: T.DataTexture, color: T.DataTexture] {
  const n = 512;
  const thread = () => {
    const knots = Array.from({ length: 64 }, Math.random);
    return (i: number) => {
      const x = (i / n) * 64;
      const k = Math.floor(x);
      return knots[k % 64] * (1 - x + k) + knots[(k + 1) % 64] * (x - k);
    };
  };
  const across = Array.from({ length: n }, thread);
  const down = Array.from({ length: n }, thread);
  const height = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) height[y * n + x] = across[(y >> 1) << 1](x) + down[(x >> 1) << 1](y);
  const lean = new Uint8Array(n * n * 4);
  const color = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const v = height[y * n + x];
      const dx = v - height[y * n + ((x + 1) % n)];
      const dy = v - height[((y + 1) % n) * n + x];
      const i = (y * n + x) * 4;
      lean.set([128 + dx * 74, 128 + dy * 74, 235, 255], i);
      color.set([215 + v * 20, 215 + v * 20, 215 + v * 20, 255], i);
    }
  }
  const cloth = (data: Uint8Array<ArrayBuffer>) => {
    const texture = new T.DataTexture(data, n, n);
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.repeat.set(80, 80);
    texture.magFilter = T.LinearFilter;
    texture.minFilter = T.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return texture;
  };
  return [cloth(lean), cloth(color)];
}
