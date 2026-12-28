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
export interface TownLayer extends CustomLayerInterface {
  /** Flat building shapes, hidden over satellite pictures. */
  flat: boolean;
  /** False: no moving traffic, and buildings stand at once. */
  moving: boolean;
  /** Not on screen: stop asking for new frames. */
  asleep: boolean;
}

const M_PER_DEG = 110650;
const SUN = [-0.62, 0.46]; // how far a shadow falls, in metres per metre of height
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
out vec3 n; out vec4 i; out float h, r;
${RISE}
void main(){
  r = rise(mid, info.z);
  h = up; n = norm; i = info;
  float z = up * r, on = min(shadow, 1.); // shadow: 0 solid, 1 shadow, 2 the flat shape on the ground
  vec2 p = pos + (shadow > 1.5 ? 0. : shadow) * sun * z;
  gl_Position = m * vec4(p * scale.xy, (ground * exag + mix(z, .35, on)) * scale.z, 1.);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec3 n; in vec4 i; in float h, r; uniform float shadow, fade; uniform vec3 light; out vec4 o;
const vec3 INK = vec3(.031,.137,.102), FOREST = vec3(.043,.353,.235), SAGE = vec3(.616,.718,.604);
void main(){
  if (shadow > 1.5) { if (n.z < .5 || i.w > 3.5) discard; o = vec4(mix(vec3(.57,.68,.56), vec3(.70,.79,.68), fract(i.z * 7.3)), 1.) * fade; return; }
  if (shadow > .5) { o = vec4(INK, 1.) * .26 * fade * min(r, 1.); return; }
  float seed = i.z, kind = i.w, tall = i.y;
  vec3 wall = mix(vec3(.985,.99,.975), vec3(.86,.895,.84), fract(seed * 7.3));
  if (fract(seed * 31.7) > .86) wall = mix(wall, SAGE, .45);
  if (kind > 5.5) wall = INK * 1.6;                       // water tanks
  else if (kind > 4.5) wall = vec3(.93,.95,.91);          // stair rooms on roofs
  else if (kind > 3.5) wall = vec3(.80,.85,.79);          // metro line
  float sunny = max(dot(normalize(n), light), 0.);
  vec3 c = wall * (.60 + .46 * sunny);
  if (n.z > .5) {
    c = wall * 1.0;
    if (kind > 1.5 && kind < 2.5) c = mix(c, SAGE, .35);  // schools and hospitals
    if (kind > 2.5 && kind < 3.5) c = mix(c, FOREST, .55); // places of worship
  } else {
    if (kind < 3.5) {
      float floors = max(1., floor(tall / 3.1)), fh = tall / floors;
      vec2 cell = vec2(i.x / 3.3, h / fh), d = fwidth(cell), f = fract(cell);
      float near = 1. - smoothstep(.22, .75, max(d.x, d.y));
      vec2 lo = smoothstep(vec2(.24,.30) - d, vec2(.24,.30) + d, f), hi = 1. - smoothstep(vec2(.76,.80) - d, vec2(.76,.80) + d, f);
      float win = lo.x * hi.x * lo.y * hi.y;
      if (kind > .5 && kind < 1.5) win = lo.y * hi.y;     // shops and offices: glass bands
      float lit = fract(sin(dot(floor(cell), vec2(12.9, 78.2)) + seed * 91.) * 4375.5);
      vec3 glass = mix(INK, FOREST, .35 + .4 * lit) * (.8 + .5 * sunny);
      c = mix(c, glass, mix(.22, win * .80, near) * step(tall, 400.));
      float slab = 1. - smoothstep(.0, .07 + d.y, f.y);   // floor edges
      c = mix(c, wall * (.72 + .3 * sunny), slab * near * .5);
    }
    c *= mix(.70, 1., smoothstep(0., 9., h));             // darker near the street
  }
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
precision highp float; in vec3 n; in float s, g; uniform float shadow; uniform vec3 light; out vec4 o;
void main(){
  if (shadow > .5) { o = vec4(.031,.137,.102,1.) * .22 * min(g, 1.); return; }
  vec3 c = mix(vec3(.043,.353,.235), vec3(.36,.53,.38), s);
  o = vec4(c * (.62 + .62 * max(dot(normalize(n), light), 0.)), 1.);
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
precision highp float; in vec3 n; in float paint, cab; uniform float shadow; uniform vec3 light; out vec4 o;
void main(){
  if (shadow > .5) { o = vec4(.031,.137,.102,1.) * .24; return; }
  vec3 c = paint < .5 ? vec3(.99) : paint < 1.5 ? vec3(.10,.20,.16) : paint < 2.5 ? vec3(.043,.40,.27) : vec3(.72,.80,.70);
  c = mix(c, vec3(.05,.15,.12), cab * .85);
  o = vec4(c * (.62 + .45 * max(dot(normalize(n), light), 0.)), 1.);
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
  let clock = 0, last = 0, seconds = 0, heart = [0, 0], kept: WebGLBuffer[] = [];
  const len = Math.hypot(SUN[0], SUN[1], 1.05), light = [-SUN[0] / len, -SUN[1] / len, 1.05 / len];

  return {
    id: 'town', type: 'custom', renderingMode: '3d', flat: true, moving: true, asleep: false,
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
      const use = ({ p, u }: Program, shadow: number) => {
        gl.useProgram(p); gl.uniformMatrix4fv(u.m, false, m); gl.uniform1f(u.clock, clock); gl.uniform2fv(u.heart, heart); gl.uniform1f(u.exag, exaggeration);
        gl.uniform1f(u.shadow, shadow); gl.uniform2fv(u.sun, SUN); gl.uniform3fv(u.scale, scale); gl.uniform3fv(u.light, light); gl.uniform1f(u.fade ?? null, fade);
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
