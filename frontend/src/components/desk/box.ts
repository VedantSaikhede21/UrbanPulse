/** The pink letterbox of the first page, and the big words that stand behind it. */
import * as T from 'three';
import { paint } from './shade';
import { lathe, picture3D } from './things';

const PINK = '#F2709C';

/** A flat drawing on the round body, `reach` radians to each side of the front. */
function label(reach: number, z0: number, z1: number, radius: number, material: T.Material) {
  const mesh = new T.Mesh(new T.CylinderGeometry(radius, radius, z1 - z0, 48, 1, true, -reach, 2 * reach).rotateX(Math.PI / 2), material);
  mesh.position.z = (z0 + z1) / 2;
  mesh.receiveShadow = true;
  return mesh;
}

/** A rounded border around such a label. */
function border(reach: number, z0: number, z1: number, width: number, material: T.Material) {
  const at = (angle: number, z: number) => new T.Vector3(Math.sin(angle), -Math.cos(angle), z);
  const path: T.Vector3[] = [];
  for (let i = 0; i < 24; i++) path.push(at(-reach + (i / 12) * reach, z0));
  for (let i = 0; i < 8; i++) path.push(at(reach, z0 + (i / 8) * (z1 - z0)));
  for (let i = 0; i < 24; i++) path.push(at(reach - (i / 12) * reach, z1));
  for (let i = 0; i < 8; i++) path.push(at(-reach, z1 - (i / 8) * (z1 - z0)));
  const mesh = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(path, true), 160, width, 10, true), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** An Indian pillar box, almost four units high. Its front looks to -y. */
export class Letterbox extends T.Group {
  private readonly plate: T.Mesh<T.CylinderGeometry, T.MeshStandardMaterial>;

  constructor(band: HTMLCanvasElement) {
    super();
    const pink = paint({ color: PINK, roughness: 0.3 });
    const ink = paint({ color: '#08231A', roughness: 0.45 });
    const dome = Array.from({ length: 16 }, (_, i): [number, number] => {
      const a = 0.05 + (i / 15) * 1.41;
      return [1.2 * Math.cos(a), 3.36 + 0.4 * Math.sin(a)];
    });
    this.add(
      lathe([[1.14, 0], [1.14, 0.1], [1.1, 0.16], [1.1, 0.4], [1.06, 0.46], [0, 0.46]], ink),
      lathe([
        [1, 0.44], [1.05, 0.48], [1.05, 0.56], [1, 0.6], [1, 2.72], [1.04, 2.75], [1.04, 2.82], [1, 2.85], [1, 3.1], [1.1, 3.16], [1.22, 3.18], [1.24, 3.23], [1.24, 3.31], [1.2, 3.36],
        ...dome, [0.12, 3.78], [0.14, 3.84], [0.1, 3.91], [0, 3.93],
      ], pink),
      label(0.76, 2.36, 2.56, 1.004, paint({ color: '#04110C', roughness: 0.95, envMapIntensity: 0.2 })),
      border(0.76, 2.36, 2.56, 0.035, pink),
      border(0.6, 0.78, 1.62, 0.03, pink),
      border(0.8, 0.7, 2, 0.014, paint({ color: '#C94E79' })),
      label(0.62, 2.87, 3.08, 1.004, paint({ map: picture3D(band), roughness: 0.3 })),
    );
    this.plate = label(0.6, 0.78, 1.62, 1.012, paint({ color: '#F3F6EF', roughness: 0.4 })) as typeof this.plate;
    const knob = new T.Mesh(new T.SphereGeometry(0.055, 24, 16), paint({ color: '#C9CCC8', roughness: 0.25, metalness: 1 }));
    knob.position.set(0.7, -0.8, 1.36);
    knob.castShadow = true;
    this.add(this.plate, knob, this.footShade());
  }

  /** The dark soft shade where the box meets the cloth. */
  private footShade() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const g = canvas.getContext('2d')!;
    const round = g.createRadialGradient(64, 64, 36, 64, 64, 64);
    round.addColorStop(0, '#04110cb0');
    round.addColorStop(1, '#04110c00');
    g.fillStyle = round;
    g.fillRect(0, 0, 128, 128);
    const mesh = new T.Mesh(new T.PlaneGeometry(3.9, 3.9), new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false }));
    mesh.position.z = 0.004;
    return mesh;
  }

  /** What the white plate on the door says. */
  say(drawing: HTMLCanvasElement) {
    const { material } = this.plate;
    if (!material.map) material.needsUpdate = true;
    material.map?.dispose();
    material.map = picture3D(drawing);
    material.color.set('#fff');
  }
}

/** Letters standing on the cloth. They take shadows but throw none. */
export class Letters extends T.Mesh<T.PlaneGeometry, T.MeshStandardMaterial> {
  constructor(width: number, height: number) {
    super(new T.PlaneGeometry(width, height).rotateX(Math.PI / 2), paint({ color: '#F3F6EF', roughness: 0.8, matte: true, transparent: true, depthWrite: false }));
    this.receiveShadow = true;
    this.visible = false;
  }

  say(drawing: HTMLCanvasElement) {
    this.material.map?.dispose();
    this.material.map = picture3D(drawing);
    this.material.needsUpdate = true;
    this.visible = true;
  }
}
