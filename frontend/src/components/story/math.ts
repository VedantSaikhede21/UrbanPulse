import path from './cameraPath.json';

/** The stage is designed at this size, then scaled to cover the window. */
export const W = 1440;
export const H = 900;

/** Position, view direction, focal length and vertical shift of one film frame. */
type Camera = number[];
export type Point = [x: number, y: number];

export const clamp = (t: number, a = 0, b = 1) => Math.min(b, Math.max(a, t));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 before `a`, 1 after `b`, straight line between. */
export const ramp = ([a, b]: readonly [number, number], t: number) => clamp((t - a) / (b - a));
/** Like `ramp`, but eases in and out. */
export const ease = (a: number, b: number, t: number) => {
  const u = ramp([a, b], t);
  return u * u * (3 - 2 * u);
};

export const DROP_CAMERAS: Camera[] = path.drop;
export const DIVE_CAMERAS: Camera[] = path.dive;

export function cameraAt(cameras: Camera[], t: number): Camera {
  const q = clamp(t) * (cameras.length - 1);
  const i = Math.min(cameras.length - 2, Math.floor(q));
  return cameras[i].map((v, j) => mix(v, cameras[i + 1][j], q - i));
}

/** Where a point of the 3D scene lands on the stage, seen by `camera`. */
export function project(camera: Camera, x: number, y: number, z: number): Point {
  const [cx, cy, cz, dx, dy, dz, lens, shift] = camera;
  const n = Math.hypot(dx, dy);
  const rx = dy / n;
  const ry = -dx / n;
  const ux = ry * dz;
  const uy = -rx * dz;
  const uz = rx * dy - ry * dx;
  const px = x - cx;
  const py = y - cy;
  const pz = z - cz;
  const depth = px * dx + py * dy + pz * dz;
  const f = ((lens / 36) * W) / depth;
  return [W / 2 + (px * rx + py * ry) * f, H / 2 - (px * ux + py * uy + pz * uz) * f + shift * W];
}

// ---------- the pink cable under the road (x and depth, in metres)

const CABLE = path.cable;
const cableLength = CABLE.reduce<number[]>((sum, p, i) => {
  sum.push(i === 0 ? 0 : sum[i - 1] + Math.hypot(p[0] - CABLE[i - 1][0], p[1] - CABLE[i - 1][1]));
  return sum;
}, []);
export const CABLE_END = cableLength[cableLength.length - 1];

export function onCable(distance: number): Point {
  const s = clamp(distance, 0, CABLE_END);
  let i = 1;
  while (i < cableLength.length - 1 && cableLength[i] < s) i++;
  const u = (s - cableLength[i - 1]) / (cableLength[i] - cableLength[i - 1]);
  return [mix(CABLE[i - 1][0], CABLE[i][0], u), mix(CABLE[i - 1][1], CABLE[i][1], u)];
}

// ---------- the underground picture: 2.1 m of road fill the stage

const VIEW_WIDTH = 2.1;
export const PX_PER_M = W / VIEW_WIDTH;
const VIEW_LEFT = -0.166 - VIEW_WIDTH / 2;
const VIEW_DEPTH = -0.705;
export const underX = (x: number) => (x - VIEW_LEFT) * PX_PER_M;
export const underY = (z: number) => H / 2 - (z - VIEW_DEPTH) * PX_PER_M;

/** One stop on the cable per check. */
export const CHECK_STOPS = Array.from({ length: 6 }, (_, i) => {
  const x = 0.8 + i * 1.12;
  let n = 1;
  while (CABLE[n][0] < x) n++;
  return { x: underX(x), y: underY(CABLE[n][1]), distance: cableLength[n] };
});

/** Lamps clipped to the cable in the 3D picture. */
export const LAMPS = [1.17, 1.55, 2.29, 2.67, 3.41, 3.79, 4.53, 4.91, 6.03].map(x => {
  const n = CABLE.findIndex(p => p[0] >= x);
  return { x, left: underX(x), top: underY(CABLE[n][1] + 0.044) };
});

/** The stretch of the water main that is cut open, in stage pixels. */
export const PIPE = {
  left: underX(3.46), top: underY(-1.13 + 0.069), width: 1.08 * PX_PER_M, height: 0.138 * PX_PER_M,
};

/** After the junction box only the roads cable stays pink. */
export const BRANCHES = [
  { team: 'Roads', z: -0.788 }, { team: 'Water', z: -0.93 },
  { team: 'Sanitation', z: -1.02 }, { team: 'Electrical', z: -1.11 },
].map(b => ({ team: b.team, left: underX(5.87), top: underY(b.z) }));

export const CABLE_ENTRY = 0.33;
export const CABLE_EXIT = CABLE_END - 0.12;
const STOPS = [CABLE_ENTRY, ...CHECK_STOPS.map(s => s.distance), CABLE_EXIT];

/** Distance along the cable; slows down at every check so it can be read. */
export function alongCable(t: number) {
  const n = STOPS.length - 1;
  const q = clamp(t) * n;
  const i = Math.min(n - 1, Math.floor(q));
  const u = q - i;
  const rested = u * u * u * (u * (6 * u - 15) + 10);
  return mix(STOPS[i], STOPS[i + 1], mix(u, rested, i === n - 1 ? 0.3 : 0.72));
}
