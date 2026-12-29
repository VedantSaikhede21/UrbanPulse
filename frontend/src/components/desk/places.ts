/** Where each page lies on the desk, and how the camera and the sun look at it. Z points up. */
import * as T from 'three';

export type PlaceName = 'home' | 'signin' | 'write' | 'row' | 'reply';

export interface View {
  cam: T.Vector3;
  look: T.Vector3;
  /** Focal length in millimetres. */
  lens: number;
  sun: T.Vector3;
  power: number;
  /** Shift of the leaf shade. */
  leaf: [number, number];
  /** The main thing on screen, for narrow windows: centre x, centre y, half width. */
  focus: [number, number, number];
}

type Three = [number, number, number];
interface Spot { at: [number, number]; cam: Three; look: Three; lens: number; sun: Three; power?: number; leaf: [number, number]; focus: Three }

// Three pages look at cards lying flat, from the same height and angle.
const FLAT = { cam: [0.62, -3.7, 10.9] as Three, look: [0.62, 0.42, 0] as Three, lens: 50, sun: [0.62, -0.55, -0.62] as Three, leaf: [0, 0] as [number, number] };

const SPOTS: Record<PlaceName, Spot> = {
  home: { at: [-18, 8], cam: [0, -9.6, 3], look: [0, 0, 1.86], lens: 39, sun: [0.52, 0.58, -0.62], power: 4.6, leaf: [0.3, 0.45], focus: [0, -0.05, 0.36] },
  signin: { ...FLAT, at: [-16, -14], focus: [0.05, -0.1, 0.8] },
  write: { ...FLAT, at: [16, -6], focus: [0.36, -0.1, 0.48] },
  reply: { ...FLAT, at: [16, 12], focus: [0.42, -0.1, 0.5] },
  row: { at: [0, 20], cam: [0, -6.6, 1.7], look: [0, 2.6, 0.74], lens: 31, sun: [0.04, 0.8, -0.6], power: 3.9, leaf: [0.3, 0.45], focus: [0, -0.2, 0.42] },
};

export const originOf = (name: PlaceName): T.Vector3 => new T.Vector3(...SPOTS[name].at, 0);

export function viewOf(name: PlaceName): View {
  const { cam, look, lens, sun, power = 5, leaf, focus } = SPOTS[name];
  const origin = originOf(name);
  return {
    cam: new T.Vector3(...cam).add(origin), look: new T.Vector3(...look).add(origin), lens, power,
    sun: new T.Vector3(...sun).normalize(), leaf: [...leaf], focus: [...focus],
  };
}

const rad = (degrees: number) => (degrees * Math.PI) / 180;
export const turn = (x: number, y: number, z: number): T.Quaternion => new T.Quaternion().setFromEuler(new T.Euler(rad(x), rad(y), rad(z), 'ZYX'));

export type Curve = (t: number) => number;
export const ease: Curve = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const easeOut: Curve = t => 1 - (1 - t) ** 4;
export const steady: Curve = t => t;
