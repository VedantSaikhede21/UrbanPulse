/** The things that lie on the desk. */
import * as T from 'three';
import { paint } from './shade';

export const picture3D = (canvas: HTMLCanvasElement): T.CanvasTexture => {
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
};

type Side = 'front' | 'back';
const PAPER = '#F6F3EA';
const AROUND = 100;

/** A postcard: bent paper with a picture side and a written side, 3 by 2. */
export class Card extends T.Group {
  readonly w: number;
  readonly h: number;
  readonly front: T.Mesh<T.PlaneGeometry, T.MeshStandardMaterial>;
  readonly back: T.Mesh<T.PlaneGeometry, T.MeshStandardMaterial>;
  private readonly rim: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
  private curl = 0;

  constructor(front: HTMLCanvasElement | null, back: HTMLCanvasElement | null = null, readonly size = 1, bend = 0.08) {
    super();
    this.w = 3 * size;
    this.h = 2 * size;
    this.front = this.face(false);
    this.back = this.face(true);
    this.rim = this.edge();
    this.bend(bend);
    if (front) this.show(front);
    if (back) this.show(back, 'back');
  }

  private face(flip: boolean) {
    const geometry = new T.PlaneGeometry(this.w, this.h, 30, 20);
    if (flip) {
      const uv = geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
      const index = geometry.index!;
      for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i);
        index.setX(i, index.getX(i + 1));
        index.setX(i + 1, a);
      }
    }
    const mesh = new T.Mesh(geometry, paint({ color: PAPER, roughness: flip ? 0.62 : 0.45, matte: true }));
    mesh.castShadow = mesh.receiveShadow = true;
    this.add(mesh);
    return mesh;
  }

  private edge() {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(AROUND * 6), 3));
    const index: number[] = [];
    for (let i = 0; i < AROUND; i++) {
      const j = (i + 1) % AROUND;
      index.push(2 * i, 2 * j, 2 * j + 1, 2 * i, 2 * j + 1, 2 * i + 1);
    }
    geometry.setIndex(index);
    const mesh = new T.Mesh(geometry, paint({ color: '#EDE8DA', side: T.DoubleSide }));
    mesh.receiveShadow = true;
    this.add(mesh);
    return mesh;
  }

  private bend(bend: number) {
    this.curl = bend;
    const z = (u: number, v: number) => bend * ((u - 0.5) ** 2 * 1.6 + (u - 0.5) * (v - 0.5) * 0.9) * this.size;
    const half = 0.006 * this.size;
    for (const [mesh, side] of [[this.front, 1], [this.back, -1]] as const) {
      const p = mesh.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, z(p.getX(i) / this.w + 0.5, p.getY(i) / this.h + 0.5) + side * half);
      mesh.geometry.computeVertexNormals();
    }
    const border: [number, number][] = [];
    for (let i = 0; i < 30; i++) border.push([i / 30, 0]);
    for (let i = 0; i < 20; i++) border.push([1, i / 20]);
    for (let i = 0; i < 30; i++) border.push([1 - i / 30, 1]);
    for (let i = 0; i < 20; i++) border.push([0, 1 - i / 20]);
    const p = this.rim.geometry.attributes.position;
    border.forEach(([u, v], i) => {
      const x = (u - 0.5) * this.w;
      const y = (v - 0.5) * this.h;
      p.setXYZ(2 * i, x, y, z(u, v) + half);
      p.setXYZ(2 * i + 1, x, y, z(u, v) - half);
    });
    this.rim.geometry.computeVertexNormals();
    this.rim.geometry.computeBoundingSphere();
  }

  /** Prints a drawing on one side. */
  show(drawing: HTMLCanvasElement, side: Side = 'front') {
    const { material } = this[side];
    if (!material.map) material.needsUpdate = true;
    material.map?.dispose();
    material.map = picture3D(drawing);
    material.color.set('#fff');
  }

  drawingOf(side: Side): HTMLCanvasElement | null {
    return (this[side].material.map?.image as HTMLCanvasElement | undefined) ?? null;
  }

  lay(x: number, y: number, z: number, q: T.Quaternion): this {
    this.position.set(x, y, z);
    this.quaternion.copy(q);
    return this;
  }

  /** The corners of the picture side in the world: top left, top right, bottom right, bottom left. */
  corners(): T.Vector3[] {
    const corner = (u: number, v: number) => this.localToWorld(new T.Vector3((u * this.w) / 2, (v * this.h) / 2, this.curl * (0.4 + u * v * 0.225) * this.size));
    return [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)];
  }
}

export function lathe(points: [number, number][], material: T.Material): T.Mesh {
  // A ring is doubled where the outline has a corner, so that edges stay sharp.
  const outline: T.Vector2[] = [];
  points.forEach((q, i) => {
    outline.push(new T.Vector2(Math.max(q[0], 0.0001), q[1]));
    const before = points[i - 1];
    const after = points[i + 1];
    if (!before || !after) return;
    const bend = Math.atan2(after[1] - q[1], after[0] - q[0]) - Math.atan2(q[1] - before[1], q[0] - before[0]);
    if (Math.abs(Math.atan2(Math.sin(bend), Math.cos(bend))) > 0.6) outline.push(new T.Vector2(Math.max(q[0], 0.0001), q[1] + 1e-5));
  });
  const mesh = new T.Mesh(new T.LatheGeometry(outline, 64).rotateX(Math.PI / 2), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** A pink fountain pen from one point towards another. */
export function pen(from: T.Vector3, to: T.Vector3): T.Group {
  const group = new T.Group();
  const pink = paint({ color: '#F2709C', roughness: 0.22 });
  const steel = paint({ color: '#C9CCC8', roughness: 0.22, metalness: 1 });
  const ink = paint({ color: '#08231A', roughness: 0.3 });
  const part = (a: number, b: number, r0: number, r1: number, material: T.Material) => {
    const mesh = new T.Mesh(new T.CylinderGeometry(r1, r0, b - a, 40).rotateX(Math.PI / 2), material);
    mesh.position.z = (a + b) / 2;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  part(0, 1.64, 0.085, 0.085, pink);
  part(1.64, 1.68, 0.09, 0.09, steel);
  part(1.68, 2, 0.084, 0.07, pink);
  part(-0.2, 0, 0.022, 0.078, steel);
  part(-0.26, -0.2, 0.008, 0.022, ink);
  group.position.copy(from);
  group.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), to.clone().sub(from).normalize());
  return group;
}

/** The rubber stamp of the city. */
export function stamper(): T.Group {
  const group = new T.Group();
  group.add(lathe([[0, 0], [0.36, 0], [0.36, 0.07], [0.33, 0.1], [0, 0.1]], paint({ color: '#08231A', roughness: 0.6 })));
  group.add(lathe([[0, 0.1], [0.33, 0.1], [0.34, 0.16], [0.3, 0.26], [0.13, 0.36], [0.09, 0.5], [0.1, 0.68], [0.19, 0.8], [0.215, 0.92], [0.18, 1.04], [0.08, 1.11], [0, 1.12]], paint({ color: '#F2709C', roughness: 0.28 })));
  group.visible = false;
  return group;
}

