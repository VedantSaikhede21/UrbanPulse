// The 3D town: buildings, their shadows, trees and the metro line, drawn as one
// MapLibre custom layer. Everything lies flat when far away and pops up at street level.
import earcut from 'earcut';
import type { CustomLayerInterface, Map as GlMap, MercatorCoordinate as Mercator } from 'maplibre-gl';

type Gl = WebGL2RenderingContext;
type Route = { /** metres east and north of the origin, one after the other */ p: number[]; /** ground height at each point */ z: number[] };
export interface TownData {
  origin: [number, number];
  /** height, ground, kind, outline, name */
  buildings: [number, number, number, number[], string?][];
  /** x, y, ground, size */
  trees: number[];
  metro: Route[];
}
/** Metres east and north of the origin, and up. */
export type Spot = [number, number, number];
export interface TownLayer extends CustomLayerInterface {
  /** Flat building shapes, hidden over satellite pictures. */
  flat: boolean;
  /** After sunset: windows and shops are lit. */
  dark: boolean;
  /** False: no moving traffic, and buildings stand at once. */
  moving: boolean;
  /** The building under a spot on the screen (-1 to 1 both ways), and where on it, in metres. */
  pick(x: number, y: number): { id: number; at: Spot } | null;
  /** Where a spot in the town is on the screen, -1 to 1 both ways. Null when it is behind the camera. */
  place(at: Spot): [number, number] | null;
  /** Not on screen: stop asking for new frames. */
  asleep: boolean;
}

const M_PER_DEG = 110650;
// How far a shadow falls, in metres per metre of height: by day, and with the sun low.
const SUNS = [[-0.95, 0.62], [-1.5, 0.9]];
const POP_AT = 16.1, SINK_AT = 15.75;    // zoom at which the town pops up, and lies down again
const WAVE = 760, POP = 0.8, WAIT = 0.35; // metres a second the wave runs outwards; seconds one building takes; seconds it may hesitate
const FAR = 3200, CLOCK_END = FAR / WAVE + POP + WAIT;

// How far up something is: it shoots past its height, then settles.
const RISE = `
uniform float clock; uniform vec2 heart;
float rise(vec2 at, float seed){
  float t = clamp((clock - min(distance(at, heart), ${FAR.toFixed(1)}) / ${WAVE.toFixed(1)} - seed * ${WAIT}) / ${POP}, 0., 1.) - 1.;
  return 1. + 2.9 * t * t * t + 1.9 * t * t;
}`;

const VERT = `#version 300 es
layout(location=0) in vec2 pos; layout(location=1) in float ground; layout(location=2) in float up;
layout(location=3) in vec3 norm; layout(location=4) in vec4 info; // along the wall, height, seed, kind
layout(location=5) in vec2 mid; // the building's middle, so it rises as one piece
uniform mat4 m; uniform float exag, shadow; uniform vec2 sun; uniform vec3 scale;
out vec3 n; out vec4 i; out float h, r; flat out float seed;
${RISE}
void main(){
  r = rise(mid, info.z);
  h = up; n = norm; i = info; seed = info.z;
  float z = up * r, on = min(shadow, 1.); // shadow: 0 solid, 1 shadow, 2 the flat shape on the ground
  vec2 p = pos + (shadow > 1.5 ? 0. : shadow) * sun * z;
  gl_Position = m * vec4(p * scale.xy, (ground * exag + mix(z, .35, on)) * scale.z, 1.);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec3 n; in vec4 i; in float h, r; flat in float seed; uniform float shadow, fade, dusk; uniform vec3 light; out vec4 o;
const vec3 INK = vec3(.031,.137,.102), FOREST = vec3(.043,.353,.235), SAGE = vec3(.616,.718,.604);
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p){ vec2 a = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(a), hash(a+vec2(1,0)), f.x), mix(hash(a+vec2(0,1)), hash(a+vec2(1,1)), f.x), f.y); }
void main(){
  if (shadow > 1.5) { if (n.z < .5 || i.w > 3.5) discard; o = vec4(mix(vec3(.62,.66,.61), vec3(.24,.31,.28), dusk), 1.) * fade; return; }
  if (shadow > .5) { o = vec4(INK, 1.) * mix(.36,.42,dusk) * fade * min(r, 1.); return; }
  float kind = i.w, tall = i.y;
  float pick = fract(seed * 7.3);
  // Concrete, plaster and painted plaster.
  vec3 wall = pick < .30 ? vec3(.955,.955,.935) : pick < .55 ? vec3(.86,.86,.83) : pick < .75 ? vec3(.77,.785,.755) : pick < .90 ? vec3(.74,.80,.72) : vec3(.62,.72,.63);
  if (kind > 5.5) wall = vec3(.10,.13,.12);
  else if (kind > 4.5) wall = vec3(.84,.85,.82);
  else if (kind > 3.5) wall = vec3(.76,.78,.75);
  float sunny = max(dot(normalize(n), light), 0.);
  float grain = noise(vec2(i.x * 1.3, h * 1.3)) * .5 + noise(vec2(i.x * 5., h * 5.)) * .5;
  vec3 c = wall * (dusk > .5 ? .50 + .56 * sunny : .66 + .50 * sunny);
  float glow = 0.;
  if (n.z > .5) {
    c = mix(vec3(.93,.935,.915), vec3(.80,.82,.785), step(.5, fract(seed * 13.7))) * (.92 + .1 * grain);
    if (kind > 1.5 && kind < 2.5) c = mix(c, SAGE, .45);
    if (kind > 2.5 && kind < 3.5) c = mix(c, FOREST, .55);
    if (kind > 5.5) c = vec3(.16,.19,.17);
  } else {
    c *= .93 + .12 * grain;
    if (kind < 3.5) {
      float floors = max(1., floor(tall / 3.1)), fh = tall / floors;
      vec2 cell = vec2(i.x / 3.3, h / fh), d = fwidth(cell), f = fract(cell), id = floor(cell);
      float near = 1. - smoothstep(.22, .75, max(d.x, d.y));
      vec2 lo = smoothstep(vec2(.20,.30) - d, vec2(.20,.30) + d, f), hi = 1. - smoothstep(vec2(.80,.82) - d, vec2(.80,.82) + d, f);
      float win = lo.x * hi.x * lo.y * hi.y;
      bool office = kind > .5 && kind < 1.5;
      if (office) win = lo.y * hi.y * (1. - .8 * (1. - smoothstep(.03, .05 + d.x, f.x)));
      float lit = hash(id + seed * 91.);
      // Glass mirrors the sky towards the top
      vec3 glass = mix(vec3(.10,.17,.15), vec3(.50,.60,.57), .20 + .55 * smoothstep(.3, .82, f.y) * (.35 + .65 * lit)) * (.75 + .45 * sunny);
      // The window sits deep in the wall: a dark line at its top and side
      float deep = max(smoothstep(.70, .80, f.y), 1. - smoothstep(.20, .27, f.x)) * (office ? .3 : 1.);
      glass *= 1. - .55 * deep;
      c = mix(c, glass, mix(.25, win * .95, near) * step(tall, 400.));
      // Balconies on some of the bays.
      float bay = step(.62, hash(vec2(id.x, floor(seed * 40.)))) * (office ? 0. : 1.) * step(9., tall);
      float rail = bay * (1. - smoothstep(.30, .33 + d.y, f.y)) * step(.06, f.x) * step(f.x, .94);
      c = mix(c, wall * (.74 + .42 * sunny) * mix(1., .8, step(.5, fract(f.x * 9.))), rail * near);
      float under = bay * smoothstep(.86, .99, f.y);
      c *= 1. - .45 * under * near;
      // The floor edge catches light, rain streaks run below it
      float slab = 1. - smoothstep(.0, .06 + d.y, f.y);
      c = mix(c, wall * (.78 + .4 * sunny), slab * near * .65);
      c *= 1. - .16 * near * smoothstep(.45, 1., noise(vec2(i.x * 2.6, h * .18 + seed * 50.)));
      // Shops at the street.
      if (id.y < .5 && tall > 6. && tall < 60. && hash(vec2(seed, 3.)) > .45) {
        float bayx = hash(vec2(floor(i.x / 4.2), seed));
        vec3 shop = mix(vec3(.12,.17,.15), vec3(.34,.40,.37), smoothstep(.1,.7,f.y) * bayx);
        vec3 awning = bayx > .72 ? FOREST : bayx > .45 ? SAGE : vec3(.90,.91,.88);
        c = mix(c, f.y > .72 ? awning * (.65 + .5 * sunny) : shop, near * step(.05, fract(i.x / 4.2)));
        glow = max(glow, dusk * near * step(f.y, .72) * step(.35, bayx) * .8);
      }
      // From far away a window is less than a dot, so more of them are lit to be seen at all.
      glow = max(glow, dusk * win * step(mix(.25, .60, near), lit) * (office ? .55 : .9) * step(tall, 400.));
      c *= 1. - .22 * near * smoothstep(1.6, .2, tall - h) * step(tall - h, .9);
    }
    c *= mix(.58, 1., smoothstep(0., 8., h));
  }
  if (dusk > .5) { c = c * vec3(.30,.38,.36) + vec3(.015,.04,.035); c += vec3(.10,.09,.07) * sunny; c = mix(c, vec3(1.,.93,.80), glow); }
  o = vec4(c, 1.) * fade;
}`;

const TREE_VERT = `#version 300 es
layout(location=0) in vec3 v; layout(location=1) in vec4 at; // x, y, ground, size
uniform mat4 m; uniform float exag, shadow; uniform vec2 sun; uniform vec3 scale; out vec3 n; out float s, g;
${RISE}
void main(){
  s = fract(at.x * .137 + at.y * .071);
  g = max(rise(at.xy, s), 0.);
  n = v; float lump = 1. + .16 * sin(v.x * 5. + s * 40.) * sin(v.y * 4. + s * 23.) + .08 * sin(v.z * 7. + s * 9.);
  vec3 p = v * lump * vec3(at.w * .55, at.w * .55, at.w * .5) * g; p.z += at.w * .55 * g;
  vec2 q = at.xy + p.xy + shadow * sun * p.z;
  gl_Position = m * vec4(q * scale.xy, (at.z * exag + mix(p.z, .35, shadow)) * scale.z, 1.);
}`;
const TREE_FRAG = `#version 300 es
precision highp float; in vec3 n; in float s, g; uniform float shadow, dusk; uniform vec3 light; out vec4 o;
void main(){
  if (shadow > .5) { o = vec4(.031,.137,.102,1.) * .22 * min(g, 1.); return; }
  vec3 c = mix(vec3(.043,.353,.235), vec3(.36,.53,.38), s);
  o = vec4(c * (.62 + .62 * max(dot(normalize(n), light), 0.)) * mix(vec3(1.), vec3(.34,.42,.38), dusk), 1.);
}`;

// Cars and metro coaches: one small shape, stretched for each.
const RIDE_VERT = `#version 300 es
layout(location=0) in vec4 v; layout(location=1) in vec3 norm; // v.w is 1 on the cabin
layout(location=2) in vec4 at; layout(location=3) in vec4 box; layout(location=4) in vec2 look; // place and lift; heading, length, width; height, paint
uniform mat4 m; uniform float exag, shadow; uniform vec2 sun; uniform vec3 scale; out vec3 n; out float paint, cab;
${RISE}
void main(){
  float r = clamp(rise(at.xy, .9), 0., 1.), coach = step(3., look.x);
  vec2 a = box.xy, b = vec2(-a.y, a.x), size = box.zw * mix(vec2(1.), vec2(.55, .86), v.w * (1. - coach));
  float z = at.w * r + v.z * look.x * r;
  vec2 p = at.xy + (a * v.x * size.x + b * v.y * size.y) * r + shadow * sun * z;
  n = vec3(a * norm.x + b * norm.y, norm.z); paint = look.y; cab = v.w * (1. - norm.z) * (1. - coach) + coach * v.w * (1. - norm.z);
  gl_Position = m * vec4(p * scale.xy, (at.z * exag + mix(z + .25, .4, shadow)) * scale.z, 1.);
}`;
const RIDE_FRAG = `#version 300 es
precision highp float; in vec3 n; in float paint, cab; uniform float shadow, dusk; uniform vec3 light; out vec4 o;
void main(){
  if (shadow > .5) { o = vec4(.031,.137,.102,1.) * .24; return; }
  vec3 c = paint < .5 ? vec3(.99) : paint < 1.5 ? vec3(.10,.20,.16) : paint < 2.5 ? vec3(.043,.40,.27) : vec3(.72,.80,.70);
  c = mix(c, vec3(.05,.15,.12), cab * .85);
  o = vec4(c * (.62 + .45 * max(dot(normalize(n), light), 0.)) * mix(vec3(1.), vec3(.34,.42,.38), dusk), 1.);
}`;

function rideShape() {
  const v: number[] = [], box = (z0: number, z1: number, cabin: number) => {
    const c = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]];
    c.forEach(([x0, y0], k) => { const [x1, y1] = c[(k + 1) % 4], nx = y1 - y0, ny = x0 - x1; for (const [x, y, z] of [[x0, y0, z0], [x1, y1, z0], [x1, y1, z1], [x0, y0, z0], [x1, y1, z1], [x0, y0, z1]]) v.push(x, y, z, cabin, nx, ny, 0); });
    for (const k of [0, 1, 2, 0, 2, 3]) v.push(...c[k], z1, cabin, 0, 0, 1);
  };
  box(.08, .58, 0); box(.58, 1, 1);
  return new Float32Array(v);
}

/** Keeps the traffic moving. Cars follow the road's own direction, on its left side. */
function traffic(drives: Route[], metro: Route[]) {
  type Road = Route & { at: number[]; len: number };
  type Ride = { road: Road; d: number; v: number; side: number; lift: number; l: number; w: number; h: number; paint: number };
  const route = ({ p, z }: Route): Road => { const at = [0]; for (let k = 2; k < p.length; k += 2) at.push(at[at.length - 1] + Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1])); return { p, z, at, len: at[at.length - 1] }; };
  const roads = drives.map(route), lines = metro.map(route).filter(l => l.len > 2000), rides: Ride[] = [];
  let odd = 7; const chance = () => (odd = (odd * 16807) % 2147483647) / 2147483647;
  for (const road of roads) for (let d = chance() * 60; d < road.len; d += 22 + chance() * 90) rides.push({ road, d, v: 8 + chance() * 6, side: 1.6 + 3 * Math.round(chance()), lift: 0, l: 6, w: 2.6, h: 2.1, paint: [0, 0, 3, 1, 2][Math.floor(chance() * 5)] });
  lines.forEach((road, k) => { for (const start of [.15, .6]) for (let c = 0; c < 3; c++) rides.push({ road, d: road.len * start + k * 900 - c * 21.5, v: 15, side: 0, lift: 12.2, l: 20.5, w: 3, h: 3.7, paint: 0 }); });
  const out = new Float32Array(rides.length * 10);
  const place = (seconds: number) => rides.forEach((r, k) => {
    const { p, z, at, len } = r.road, d = (((r.d + r.v * seconds) % len) + len) % len;
    let lo = 0, hi = at.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (at[mid] <= d) lo = mid; else hi = mid; }
    const seg = at[hi] - at[lo] || 1, t = (d - at[lo]) / seg, dx = (p[hi * 2] - p[lo * 2]) / seg, dy = (p[hi * 2 + 1] - p[lo * 2 + 1]) / seg;
    out.set([p[lo * 2] + dx * seg * t - dy * r.side, p[lo * 2 + 1] + dy * seg * t + dx * r.side, z[lo] + (z[hi] - z[lo]) * t, r.lift, dx, dy, r.l, r.w, r.h, r.paint], k * 10);
  });
  return { out, place, count: rides.length };
}

function program(gl: Gl, vs: string, fs: string) {
  const p = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'program');
  const u: Record<string, WebGLUniformLocation | null> = {};
  for (let k = 0; k < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); k++) {
    const { name } = gl.getActiveUniform(p, k)!; u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

/** Turns footprints into triangles once, at load. */
function buildTown({ buildings, metro }: TownData) {
  const verts: number[] = [], index: number[] = []; let mx = 0, my = 0;
  const put = (x: number, y: number, g: number, z: number, nx: number, ny: number, nz: number, u: number, tall: number, seed: number, kind: number) => verts.push(x, y, g, z, nx, ny, nz, u, tall, seed, kind, mx, my) / 13 - 1;
  const prism = (ring: number[], g: number, lo: number, hi: number, seed: number, kind: number, underside = false) => {
    const n = ring.length / 2;
    for (let a = 0; a < n; a++) {
      const b = (a + 1) % n, x0 = ring[a * 2], y0 = ring[a * 2 + 1], x1 = ring[b * 2], y1 = ring[b * 2 + 1];
      const len = Math.hypot(x1 - x0, y1 - y0); if (len < 0.2) continue;
      const nx = (y1 - y0) / len, ny = (x0 - x1) / len;
      // Start each wall on a whole window, so none is cut at a corner.
      const w = Math.max(1, Math.round(len / 3.3)) * 3.3;
      const i = put(x0, y0, g, lo, nx, ny, 0, 0, hi, seed, kind);
      put(x1, y1, g, lo, nx, ny, 0, w, hi, seed, kind); put(x1, y1, g, hi, nx, ny, 0, w, hi, seed, kind); put(x0, y0, g, hi, nx, ny, 0, 0, hi, seed, kind);
      index.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    for (const z of underside ? [hi, lo] : [hi]) {
      const first = verts.length / 13;
      for (let a = 0; a < n; a++) put(ring[a * 2], ring[a * 2 + 1], g, z, 0, 0, 1, 0, hi, seed, kind);
      for (const t of earcut(ring)) index.push(first + t);
    }
  };
  const block = (cx: number, cy: number, ax: number, ay: number, l: number, w: number, g: number, lo: number, hi: number, seed: number, kind: number) => {
    const px = -ay, py = ax, c = (s: number, t: number) => [cx + ax * l * s + px * w * t, cy + ay * l * s + py * w * t];
    prism([...c(-.5, -.5), ...c(.5, -.5), ...c(.5, .5), ...c(-.5, .5)], g, lo, hi, seed, kind, lo > 5 && kind === 4);
  };
  buildings.forEach(([h, g, kind, ring], id) => {
    const seed = (id * 0.61803) % 1, n = ring.length / 2;
    mx = my = 0; for (let a = 0; a < n; a++) { mx += ring[a * 2] / n; my += ring[a * 2 + 1] / n; }
    prism(ring, g, 0, h, seed, kind);
    if (h < 10) return;
    // A stair room and dark water tanks, as on nearly every roof here.
    let area = 0, cx = 0, cy = 0, best = 0, ax = 1, ay = 0;
    for (let a = 0, n = ring.length; a < n; a += 2) {
      const x0 = ring[a], y0 = ring[a + 1], x1 = ring[(a + 2) % n], y1 = ring[(a + 3) % n], c = x0 * y1 - x1 * y0, l = Math.hypot(x1 - x0, y1 - y0);
      area += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c;
      if (l > best) { best = l; ax = (x1 - x0) / l; ay = (y1 - y0) / l; }
    }
    cx /= 3 * area; cy /= 3 * area; area /= 2;
    let inside = false;
    for (let a = 0, n = ring.length, b = n - 2; a < n; b = a, a += 2) {
      if ((ring[a + 1] > cy) !== (ring[b + 1] > cy) && cx < (ring[b] - ring[a]) * (cy - ring[a + 1]) / (ring[b + 1] - ring[a + 1]) + ring[a]) inside = !inside;
    }
    if (!inside || area < 90) return;
    const k = Math.min(1.5, Math.sqrt(area) / 16);
    block(cx, cy, ax, ay, 5 * k, 3.6 * k, g, h, h + 3.2, seed, 5);
    for (const d of [-1, 1]) block(cx + ax * d * 4.4 * k, cy + ay * d * 4.4 * k, ax, ay, 2 * k, 2 * k, g, h, h + 1.9, seed, 6);
  });
  for (const { p, z } of metro) {
    let left = 12;
    for (let a = 0; a + 3 < p.length; a += 2) {
      const dx = p[a + 2] - p[a], dy = p[a + 3] - p[a + 1], len = Math.hypot(dx, dy), g = (z[a / 2] + z[a / 2 + 1]) / 2;
      if (len < 0.5) continue;
      mx = p[a] + dx / 2; my = p[a + 1] + dy / 2;
      block(p[a] + dx / 2, p[a + 1] + dy / 2, dx / len, dy / len, len + 1.2, 4.6, g, 10.5, 12.2, 0, 4);
      for (; left < len; left += 28) block(p[a] + dx * left / len, p[a + 1] + dy * left / len, dx / len, dy / len, 1.8, 2, g, 0, 10.5, 0, 4);
      left -= len;
    }
  }
  return { verts: new Float32Array(verts), index: new Uint32Array(index) };
}

/** A ball of 80 faces; the shader makes each one lumpy in its own way. */
function treeShape() {
  const t = 1.618, P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(p => p.map(x => x / Math.hypot(1, t)));
  const F = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1], I: number[] = [];
  const half = (a: number, b: number) => { const m = P[a].map((x, k) => x + P[b][k]), l = Math.hypot(...m); return P.push(m.map(x => x / l)) - 1; };
  for (let k = 0; k < F.length; k += 3) { const [a, b, c] = [F[k], F[k + 1], F[k + 2]], x = half(a, b), y = half(b, c), z = half(c, a); I.push(a, x, z, b, y, x, c, z, y, x, y, z); }
  return { v: new Float32Array(P.flat()), i: new Uint16Array(I) };
}

export function townLayer(data: TownData, drives: Route[], MercatorCoordinate: typeof Mercator, exaggeration: number): TownLayer {
  const o = MercatorCoordinate.fromLngLat(data.origin, 0);
  const unit = o.meterInMercatorCoordinateUnits();
  // The data is metres east and north of the origin, on the scale it was cut with.
  const east = 111320 * Math.cos(data.origin[1] * Math.PI / 180);
  const north = (MercatorCoordinate.fromLngLat([data.origin[0], data.origin[1] + 0.01], 0).y - o.y) / (0.01 * M_PER_DEG);
  const scale = [1 / 360 / east, north, unit];
  type Program = ReturnType<typeof program>;
  let map: GlMap, town: Program, trees: Program, rides: Program, townVao: WebGLVertexArrayObject, treeVao: WebGLVertexArrayObject, rideVao: WebGLVertexArrayObject;
  let rideBuffer: WebGLBuffer, treeBuffer: WebGLBuffer, treesAt: number[] | undefined, count = 0, treeCount = 0, treeIndex = 0, moving: ReturnType<typeof traffic>;
  let view: number[] | undefined, clock = 0, last = 0, seconds = 0, heart = [0, 0], kept: WebGLBuffer[] = [];
  const lights = SUNS.map(([x, y]) => { const l = Math.hypot(x, y, 1.05); return [-x / l, -y / l, 1.05 / l]; });

  /** Across, up and depth, before the division by depth. */
  const clip = ([x, y, z]: Spot, v: number[]): Spot => {
    const at = [x * scale[0], y * scale[1], z * scale[2]], row = (k: number) => v[k] * at[0] + v[4 + k] * at[1] + v[8 + k] * at[2] + v[12 + k];
    return [row(0), row(1), row(3)];
  };

  return {
    place(at) {
      if (!view) return null;
      const [x, y, w] = clip(at, view);
      return w > 0 ? [x / w, y / w] : null;
    },
    pick(px, py) {
      if (!view || !clock) return null;
      let best: { id: number; at: Spot } | null = null, nearest = 0; // the largest 1 / depth is the closest
      for (const [id, [h, g, , ring]] of data.buildings.entries()) {
        const corners: Spot[] = [], n = ring.length / 2;
        for (const z of [g * exaggeration, g * exaggeration + h]) for (let k = 0; k < n; k++) corners.push([ring[k * 2], ring[k * 2 + 1], z]);
        const seen = corners.map(c => clip(c, view!)), xs = seen.map(([x, , w]) => x / w), ys = seen.map(([, y, w]) => y / w);
        if (seen.some(c => c[2] <= 0) || Math.min(...xs) > px || Math.max(...xs) < px || Math.min(...ys) > py || Math.max(...ys) < py) continue;
        const faces = earcut(ring).map(k => k + n);
        for (let k = 0; k < n; k++) { const next = (k + 1) % n; faces.push(k, next, next + n, k, next + n, k + n); }
        for (let f = 0; f < faces.length; f += 3) {
          const [a, b, c] = faces.slice(f, f + 3), area = (xs[b] - xs[a]) * (ys[c] - ys[a]) - (xs[c] - xs[a]) * (ys[b] - ys[a]);
          const s = ((px - xs[a]) * (ys[c] - ys[a]) - (xs[c] - xs[a]) * (py - ys[a])) / area, t = ((xs[b] - xs[a]) * (py - ys[a]) - (px - xs[a]) * (ys[b] - ys[a])) / area;
          if (!(s >= 0 && t >= 0 && s + t <= 1)) continue;
          const parts = [(1 - s - t) / seen[a][2], s / seen[b][2], t / seen[c][2]], close = parts[0] + parts[1] + parts[2];
          if (close <= nearest) continue;
          nearest = close;
          best = { id, at: [0, 1, 2].map(k => (parts[0] * corners[a][k] + parts[1] * corners[b][k] + parts[2] * corners[c][k]) / close) as Spot };
        }
      }
      return best;
    },
    id: 'town', type: 'custom', renderingMode: '3d', flat: true, dark: false, moving: true, asleep: false,
    onAdd(m, context) {
      const gl = context as Gl;
      map = m; kept = [];
      town = program(gl, VERT, FRAG); trees = program(gl, TREE_VERT, TREE_FRAG); rides = program(gl, RIDE_VERT, RIDE_FRAG);
      const mesh = buildTown(data); count = mesh.index.length;
      const buffer = (target: number, bytes: BufferSource) => { const b = gl.createBuffer()!; kept.push(b); gl.bindBuffer(target, b); gl.bufferData(target, bytes, gl.STATIC_DRAW); return b; };
      townVao = gl.createVertexArray()!; gl.bindVertexArray(townVao);
      buffer(gl.ARRAY_BUFFER, mesh.verts); buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.index);
      let at = 0;
      [2, 1, 1, 3, 4, 2].forEach((n, k) => { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, n, gl.FLOAT, false, 52, at); at += n * 4; });
      const shape = treeShape(); treeIndex = shape.i.length; treeCount = 0;
      treeVao = gl.createVertexArray()!; gl.bindVertexArray(treeVao);
      buffer(gl.ARRAY_BUFFER, shape.v); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      treeBuffer = buffer(gl.ARRAY_BUFFER, new Float32Array(data.trees)); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
      buffer(gl.ELEMENT_ARRAY_BUFFER, shape.i);
      moving = traffic(drives, data.metro);
      rideVao = gl.createVertexArray()!; gl.bindVertexArray(rideVao);
      buffer(gl.ARRAY_BUFFER, rideShape());
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
      rideBuffer = gl.createBuffer()!; kept.push(rideBuffer); gl.bindBuffer(gl.ARRAY_BUFFER, rideBuffer); gl.bufferData(gl.ARRAY_BUFFER, moving.out.byteLength, gl.DYNAMIC_DRAW);
      [[2, 4, 0], [3, 4, 16], [4, 2, 32]].forEach(([k, n, off]) => { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, n, gl.FLOAT, false, 40, off); gl.vertexAttribDivisor(k, 1); });
      gl.bindVertexArray(null);
    },
    onRemove(_map, context) {
      const gl = context as Gl;
      kept.forEach(b => gl.deleteBuffer(b));
      [townVao, treeVao, rideVao].forEach(v => gl.deleteVertexArray(v));
      [town, trees, rides].forEach(({ p }) => gl.deleteProgram(p));
    },
    render(context, args) {
      const gl = context as Gl;
      const zoom = map.getZoom(), fade = Math.min(1, Math.max(0, (zoom - 13.4) / 0.8));
      // The clock runs up while we are close and down when we leave. The wave starts under the middle of the screen.
      const now = performance.now() / 1000, passed = Math.min(.1, now - last); last = now;
      const close = zoom >= POP_AT || (clock > 0 && zoom >= SINK_AT);
      if (close && clock === 0) { const c = map.getCenter(); heart = [(c.lng - data.origin[0]) * east, (c.lat - data.origin[1]) * M_PER_DEG]; }
      if (this.moving) { clock = Math.min(CLOCK_END, Math.max(0, clock + (close ? passed : -passed * 4))); seconds += passed; } else clock = close ? CLOCK_END : 0;
      if (!close && clock > 0) clock = Math.min(clock, 3.4); // what is far off is out of sight already
      if (this.moving && !this.asleep && (close || clock > 0)) map.triggerRepaint();
      if (!fade) return;
      // Moved to the origin in double precision, so nothing shakes up close.
      const a = args.defaultProjectionData.mainMatrix, m = Float32Array.from(a as ArrayLike<number>);
      for (let k = 0; k < 4; k++) m[12 + k] = a[k] * o.x + a[4 + k] * o.y + a[12 + k];
      view = Array.from(m);
      const use = ({ p, u }: Program, shadow: number) => {
        gl.useProgram(p); gl.uniformMatrix4fv(u.m, false, m); gl.uniform1f(u.clock, clock); gl.uniform2fv(u.heart, heart); gl.uniform1f(u.exag, exaggeration);
        gl.uniform1f(u.shadow, shadow); gl.uniform2fv(u.sun, SUNS[+this.dark]); gl.uniform3fv(u.scale, scale); gl.uniform3fv(u.light, lights[+this.dark]); gl.uniform1f(u.dusk, +this.dark); gl.uniform1f(u.fade ?? null, fade);
      };
      const drawTown = (s: number) => { use(town, s); gl.bindVertexArray(townVao); gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0); };
      const drawTrees = (s: number) => { if (!clock) return; use(trees, s); gl.bindVertexArray(treeVao); gl.drawElementsInstanced(gl.TRIANGLES, treeIndex, gl.UNSIGNED_SHORT, 0, treeCount); };
      const drawRides = (s: number) => { if (!clock) return; use(rides, s); gl.bindVertexArray(rideVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 60, moving.count); };
      if (clock) {
        // Only the trees around us are drawn.
        const c = map.getCenter(), x = (c.lng - data.origin[0]) * east, y = (c.lat - data.origin[1]) * M_PER_DEG;
        if (!treesAt || Math.hypot(x - treesAt[0], y - treesAt[1]) > 200) {
          const t = data.trees, near: number[] = []; treesAt = [x, y];
          for (let k = 0; k < t.length; k += 4) if (Math.abs(t[k] - x) < 1900 && Math.abs(t[k + 1] - y) < 1900) near.push(t[k], t[k + 1], t[k + 2], t[k + 3]);
          treeCount = near.length / 4; gl.bindBuffer(gl.ARRAY_BUFFER, treeBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(near));
        }
        moving.place(seconds); gl.bindBuffer(gl.ARRAY_BUFFER, rideBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, moving.out);
      }
      gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false); if (this.flat) drawTown(2);
      if (clock) {
        // Each spot is darkened once, however many shadows fall on it.
        gl.enable(gl.STENCIL_TEST); gl.stencilMask(255); gl.clearStencil(0); gl.clear(gl.STENCIL_BUFFER_BIT);
        gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
        gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
        drawTown(1); drawTrees(1); drawRides(1);
        gl.disable(gl.STENCIL_TEST);
      }
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      if (clock) { drawTown(0); drawTrees(0); drawRides(0); }
      gl.bindVertexArray(null);
    },
  };
}
