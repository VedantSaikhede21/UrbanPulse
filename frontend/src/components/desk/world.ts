/** One desk in 3D that holds the resident pages. The camera travels over it from page to page. */
import * as T from 'three';
import { light, linen, paint, palmShade } from './shade';
import { type Curve, ease, originOf, steady, viewOf, type PlaceName, type View } from './places';
import { type Card, stamper } from './things';

interface Pointer { clientX: number; clientY: number }
interface Tween { at: number; length: number; step: (t: number) => void; done: () => void }

const BASE = 16 / 9;
const FULL_SCREEN = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';

export class World {
  readonly camera = new T.PerspectiveCamera(24, BASE, 0.1, 90);
  readonly scene = new T.Scene();
  motion = true;
  time = 0;
  /** Moves the whole picture up, in window heights, when a page scrolls. */
  lift = 0;
  /** Called before each picture. */
  readonly ticks = new Set<() => void>();
  /** Called after the camera has its place, to line page elements up with things on the desk. */
  readonly aimed = new Set<() => void>();

  private readonly renderer: T.WebGLRenderer;
  private readonly sun = new T.DirectionalLight(new T.Color(1, 0.9, 0.76), 5);
  private readonly stamp = stamper();
  private readonly tweens = new Set<Tween>();
  private readonly stages = new Map<PlaceName, T.Group>();
  private view: View = viewOf('write');
  private place: PlaceName | null = null;
  private flight = 0;
  private quiet = 0;
  private shake = 0;
  private scale = Math.min(window.devicePixelRatio || 1, 1.5);
  private width = 1;
  private height = 1;
  private running = 0;
  private fresh = true;

  private now!: T.WebGLRenderTarget;
  private shown!: T.WebGLRenderTarget;
  private spare!: T.WebGLRenderTarget;
  private readonly flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly mixer: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>;
  private readonly final: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.BasicShadowMap;
    this.renderer.outputColorSpace = T.LinearSRGBColorSpace;
    this.renderer.autoClear = false;
    const far = new T.Color('#1d5d3e');
    this.scene.background = far;
    this.scene.fog = new T.Fog(far, 13, 34);
    this.camera.up.set(0, 0, 1);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 41 });
    this.scene.add(this.sun, this.sun.target, this.stamp);
    light.uLeaf.value = palmShade();
    this.scene.environment = this.room();

    const [normalMap, map] = linen();
    const cloth = new T.Mesh(new T.PlaneGeometry(200, 200), paint({ color: '#0B5A3C', roughness: 0.9, normalMap, map, matte: true }));
    cloth.material.normalScale.set(0.55, 0.55);
    cloth.receiveShadow = true;
    this.scene.add(cloth);

    const quad = new T.PlaneGeometry(2, 2);
    this.mixer = new T.Mesh(quad, new T.ShaderMaterial({
      vertexShader: FULL_SCREEN, depthTest: false,
      uniforms: { now: { value: null }, old: { value: null }, share: { value: 1 } },
      fragmentShader: 'varying vec2 u; uniform sampler2D now, old; uniform float share; void main(){ gl_FragColor = mix(texture2D(old, u), texture2D(now, u), share); }',
    }));
    this.final = new T.Mesh(quad, new T.ShaderMaterial({
      vertexShader: FULL_SCREEN, depthTest: false,
      uniforms: { now: { value: null } },
      fragmentShader: /* glsl */ `varying vec2 u; uniform sampler2D now;
        void main(){
          vec3 c = texture2D(now, u).rgb * .75; vec2 d = u - .5; c = clamp(c * (1. - .34 * dot(d, d)), 0., 1.);
          c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
          gl_FragColor = vec4(c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) - .5) / 255., 1.);
        }`,
    }));
    this.resize();
    window.addEventListener('resize', this.resize);
  }

  /** The soft light of a room with one bright window. */
  private room(): T.Texture {
    const room = new T.Scene();
    room.background = new T.Color('#dce8e4').multiplyScalar(0.46);
    const lamp = new T.Mesh(new T.PlaneGeometry(6, 9), new T.MeshBasicMaterial({ color: new T.Color(4, 3.8, 3.4), side: T.DoubleSide }));
    lamp.position.set(-9, -4, 7);
    lamp.lookAt(0, 0, 0);
    room.add(lamp);
    return new T.PMREMGenerator(this.renderer).fromScene(room, 0.04).texture;
  }

  private resize = () => {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.renderer.setPixelRatio(this.scale);
    this.renderer.setSize(this.width, this.height, false);
    const size = [Math.round(this.width * this.scale), Math.round(this.height * this.scale)] as const;
    this.now?.dispose();
    this.shown?.dispose();
    this.spare?.dispose();
    this.now = new T.WebGLRenderTarget(...size, { type: T.HalfFloatType, samples: 4 });
    this.shown = new T.WebGLRenderTarget(...size, { type: T.HalfFloatType, depthBuffer: false });
    this.spare = this.shown.clone();
    this.fresh = true;
    this.wake();
  };

  /** Something changed: draw again even when nothing moves. */
  wake() { this.quiet = 0; }

  start() {
    if (this.running) return;
    let last = performance.now();
    let slow = 0;
    let seen = 0;
    const loop = (t: number) => {
      this.running = requestAnimationFrame(loop);
      const real = t - last;
      last = t;
      // A slower computer gets a softer picture, not a stutter.
      if (real < 400 && ++seen > 20) {
        slow = Math.max(0, slow + (real > 24 ? 1 : -0.5));
        if (slow > 24 && this.scale > 0.6) {
          slow = seen = 0;
          this.scale *= 0.8;
          this.resize();
        }
      }
      // After the resize, which wipes the canvas.
      this.frame(Math.min(0.05, real / 1000));
    };
    this.wake();
    this.running = requestAnimationFrame(loop);
  }

  /** Off the desk. The next page appears without a flight. */
  stop() {
    cancelAnimationFrame(this.running);
    this.running = 0;
    this.place = null;
    // Whoever waits for a movement must not wait for ever.
    for (const tween of [...this.tweens]) this.finish(tween);
  }

  private finish(tween: Tween) {
    this.tweens.delete(tween);
    tween.step(1);
    tween.done();
  }

  private aim() {
    const { cam, look, lens, sun, power, leaf, focus } = this.view;
    const c = this.camera;
    const aspect = this.width / this.height;
    c.position.copy(cam);
    c.position.z += this.shake * 0.05;
    c.lookAt(look);
    c.fov = T.MathUtils.radToDeg(2 * Math.atan(18 / lens / BASE));
    c.updateProjectionMatrix();
    // A wide window shows the whole picture; a tall one moves in on the main thing and leaves room for words above.
    const tall = T.MathUtils.smoothstep(1.25 - aspect, 0, 0.3);
    const sx = aspect > BASE ? BASE / aspect : 1;
    const sy = aspect > BASE ? 1 : aspect / BASE;
    const zoom = T.MathUtils.lerp(1, 0.94 / focus[2], tall);
    c.projectionMatrix.premultiply(new T.Matrix4().set(
      sx * zoom, 0, 0, -focus[0] * tall * zoom * sx,
      0, sy * zoom, 0, -(focus[1] * sy * zoom + 0.3) * tall + 2 * this.lift,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ));
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.updateMatrixWorld();
    this.sun.target.position.copy(look).setZ(0);
    this.sun.position.copy(this.sun.target.position).addScaledVector(sun, -22);
    this.sun.target.updateMatrixWorld();
    this.sun.intensity = power;
    light.uShift.value.set(leaf[0], leaf[1], 1, this.motion ? this.time : 0);
  }

  frame(dt: number) {
    this.time += dt;
    for (const tween of [...this.tweens]) {
      tween.at += dt / tween.length;
      if (tween.at >= 1) this.finish(tween);
      else tween.step(tween.at);
    }
    for (const tick of this.ticks) tick();
    const busy = this.tweens.size > 0;
    if (busy) this.quiet = 0;
    if (!this.motion && this.quiet > 70) return; // nothing moves, so rest
    if (window.scrollY > this.height * 1.05) return; // scrolled out of sight
    this.quiet += 1;
    this.shake = this.shake < 0.01 ? 0 : this.shake * 0.8;
    this.aim();
    for (const line of this.aimed) line();
    light.uSeed.value = (light.uSeed.value + 0.61803) % 1;

    // Pictures are averaged over time: it smooths the shadows, and without motion one page dissolves into the next.
    const share = this.fresh ? 1
      : this.motion ? (busy ? 0.8 : this.quiet < 12 ? 0.35 : 0.14)
      : this.quiet < 24 ? 0.17 : Math.max(1 / (this.quiet - 23), 0.05);
    this.fresh = false;
    const r = this.renderer;
    r.setRenderTarget(this.now);
    r.clear();
    r.render(this.scene, this.camera);
    Object.assign(this.mixer.material.uniforms, { now: { value: this.now.texture }, old: { value: this.shown.texture }, share: { value: share } });
    r.setRenderTarget(this.spare);
    r.render(this.mixer, this.flat);
    [this.shown, this.spare] = [this.spare, this.shown];
    this.final.material.uniforms.now.value = this.shown.texture;
    r.setRenderTarget(null);
    r.render(this.final, this.flat);
  }

  /** Runs `step` from 0 to 1. Without motion it jumps to the end, and the picture dissolves. */
  tween(length: number, step: (t: number) => void, curve: Curve = ease): Promise<void> {
    if (!this.motion || !this.running) {
      step(1);
      this.wake();
      return Promise.resolve();
    }
    return new Promise(done => this.tweens.add({ at: 0, length, step: t => step(curve(t)), done }));
  }

  wait(seconds: number): Promise<void> {
    return this.tween(seconds, () => {}, steady);
  }

  /** An empty place for a page to lay its things on. */
  stage(name: PlaceName): T.Group {
    this.clear(name);
    const group = new T.Group();
    group.position.copy(originOf(name));
    this.stages.set(name, group);
    this.scene.add(group);
    this.wake();
    return group;
  }

  private clear(name: PlaceName) {
    const group = this.stages.get(name);
    if (!group) return;
    this.stages.delete(name);
    this.scene.remove(group);
    dispose(group);
  }

  /** Brings the camera to a page and then clears the places it left. */
  async go(name: PlaceName, length = 1.7): Promise<void> {
    const to = viewOf(name);
    const flight = ++this.flight;
    const first = this.place === null;
    const same = this.place === name;
    this.place = name;
    if (first || same) {
      this.view = to;
      if (first) this.fresh = true;
      this.wake();
    } else {
      const from = this.view;
      const far = from.look.distanceTo(to.look);
      const rise = 2 + far * 0.16;
      const mix = (a: number, b: number, t: number) => a + (b - a) * t;
      await this.tween(length, t => {
        if (this.flight !== flight) return;
        const cam = from.cam.clone().lerp(to.cam, t);
        cam.z += rise * Math.sin(Math.PI * t);
        this.view = {
          cam, look: from.look.clone().lerp(to.look, t), sun: from.sun.clone().lerp(to.sun, t).normalize(),
          lens: mix(from.lens, to.lens, t), power: mix(from.power, to.power, t),
          leaf: [mix(from.leaf[0], to.leaf[0], t), mix(from.leaf[1], to.leaf[1], t)],
          focus: [mix(from.focus[0], to.focus[0], t), mix(from.focus[1], to.focus[1], t), mix(from.focus[2], to.focus[2], t)],
        };
      });
    }
    if (this.flight !== flight) return;
    for (const other of [...this.stages.keys()]) if (other !== name) this.clear(other);
    this.wake();
  }

  /** Where a point of the world is on the screen. */
  screen(point: T.Vector3): [number, number] {
    const p = point.clone().project(this.camera);
    return [((p.x + 1) / 2) * this.width, ((1 - p.y) / 2) * this.height];
  }

  /** The card under the pointer, if any. */
  cardAt(e: Pointer, cards: Card[]): Card | null {
    const hit = this.hits(e, cards.filter(c => c.visible))[0];
    return cards.find(c => c === hit?.object.parent) ?? null;
  }

  /** What lies under the pointer, closest first. */
  hits(e: Pointer, things: T.Object3D[]): T.Intersection[] {
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((e.clientX / this.width) * 2 - 1, 1 - (e.clientY / this.height) * 2), this.camera);
    return ray.intersectObjects(things, true);
  }

  /** The stamp comes down on a card. `ink` draws the mark at the moment it lands; x and y are in card units (1800 by 1200). */
  async press(card: Card, x: number, y: number, ink: () => void): Promise<void> {
    if (!this.motion || !this.running) {
      ink();
      this.wake();
      return;
    }
    const q = card.getWorldQuaternion(new T.Quaternion());
    const up = new T.Vector3(0, 0, 1).applyQuaternion(q);
    const spot = card.localToWorld(new T.Vector3((x / 1800 - 0.5) * card.w, (0.5 - y / 1200) * card.h, 0.02));
    const hold = (height: number) => this.stamp.position.copy(spot).addScaledVector(up, height);
    this.stamp.quaternion.copy(q);
    this.stamp.scale.setScalar(0.9 * card.getWorldScale(new T.Vector3()).x);
    this.stamp.visible = true;
    await this.tween(0.34, t => hold(3.4 * (1 - t) + 0.02), t => t * t * t);
    ink();
    this.shake = 1;
    await this.wait(0.12);
    await this.tween(0.55, t => hold(0.02 + 5 * t), t => t * t);
    this.stamp.visible = false;
  }

  /** Moves a card to another spot, in an arc if asked. */
  move(card: Card, to: T.Vector3, q: T.Quaternion, length: number, { arc = 0, curve = ease }: { arc?: number; curve?: Curve } = {}): Promise<void> {
    const p0 = card.position.clone();
    const q0 = card.quaternion.clone();
    return this.tween(length, t => {
      card.position.lerpVectors(p0, to, t);
      card.position.z += arc * Math.sin(Math.PI * t);
      card.quaternion.slerpQuaternions(q0, q, t);
    }, curve);
  }
}

export function dispose(object: T.Object3D) {
  object.traverse(part => {
    if (!(part instanceof T.Mesh)) return;
    part.geometry.dispose();
    const material = part.material as T.MeshStandardMaterial;
    material.map?.dispose();
    material.dispose();
  });
}
