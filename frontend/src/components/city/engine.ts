import { Map as GlMap, Marker, MercatorCoordinate, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { t } from '../../lib/i18n';
import { drawingOf } from './kinds';
import { AREAS, DATA, EDGES, HILLS, cityStyle, ink } from './style';
import { townLayer, type Spot, type TownData, type TownLayer } from './town';

export interface CityReport {
  id: string;
  lat: number;
  lng: number;
  /** 0 to 1, for the heat map. */
  weight: number;
  open: boolean;
  late: boolean;
  /** The type of problem, which picks the drawing on its mark. */
  category: string;
  /** The word that shows when the mouse is on the mark. */
  name: string;
  /** The resident's own photo, for their own reports. */
  photo?: string | null;
  /** Read out for the mark. */
  label: string;
}
/** What the map knows of one building. Every height is an estimate. */
export interface Building { name?: string; kind: number; height: number; lat: number; lng: number; at: Spot }
type Point = [number, number];
interface Place { center: Point; zoom: number; bearing?: number }
interface Group { key: string; reports: CityReport[]; at: Point; marker: Marker; el: HTMLButtonElement }
type Data = [GeoJSON.FeatureCollection, TownData, Parameters<typeof townLayer>[1]];

export const CITY: Place = { center: [73.052, 19.075], zoom: 10.9, bearing: 0 };
export const TOWN: Place = { center: [73.0662, 19.0372], zoom: 16.9, bearing: -24 };
/** What the page opens with: the town standing up, seen from the side. */
const START: Place = { center: [73.0668, 19.0405], zoom: 17.15, bearing: -24 };
const STREET = 16.9;
/** Same as the layer's: from here on the buildings stand. */
const POP = 16.1;

let data: Promise<Data> | undefined;
/** Fetched once for the whole visit. */
export function loadCity(): Promise<Data> {
  setWorkerUrl(workerUrl);
  data ??= Promise.all([
    ...['ground', 'kharghar', 'drives'].map(async name => {
      const r = await fetch(`${DATA}${name}.json`);
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      return r.json();
    }),
    // The map draws its names with the page's fonts, so they have to be there first.
    document.fonts.load('500 16px "Anek Latin"').catch(() => []),
    document.fonts.load('24px Gloock').catch(() => []),
  ]).then(all => all.slice(0, 3) as unknown as Data).catch(e => { data = undefined; throw e; });
  return data;
}

/** The names on the map are set in the fonts of the page around it. */
const fontsOf = (box: HTMLElement) => {
  const style = getComputedStyle(box), name = (variable: string) => style.getPropertyValue(variable).replace(/['"]/g, '').trim();
  return { text: name('--text-font') || 'Anek Latin', title: name('--title-font') || 'Gloock' };
};

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Seen straight from above when far away, leaning over as the buildings rise. */
const lean = (zoom: number) => 55 * smooth(clamp((zoom - 15) / 1.9)) + 7 * clamp((zoom - 16.9) / 1.4);
/** The three jumps from the whole city down to the street, and the stops of + and -. */
const STOPS = [CITY.zoom, 13.1, 15, STREET];
const metres = (a: Point, b: Point) => Math.hypot((a[0] - b[0]) * 105200, (a[1] - b[1]) * 110650);
const middlePoint = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** Where the buildings are. */
const inTown = (lng: number, lat: number) => lng > 73.046 && lng < 73.092 && lat > 19.006 && lat < 19.071;
const middle = (all: CityReport[]): Point => [all.reduce((s, r) => s + r.lng, 0) / all.length, all.reduce((s, r) => s + r.lat, 0) / all.length];

/** A round mark on a stem: the photo or the type of one report, or how many there are. */
function mark(reports: CityReport[]): HTMLButtonElement {
  const el = document.createElement('button'), disc = document.createElement('span'), one = reports.length === 1 ? reports[0] : null;
  el.type = 'button';
  el.className = `city-mark${one ? '' : ' many'}${reports.some(r => r.late) ? ' late' : reports.some(r => r.open) ? '' : ' fixed'}`;
  el.setAttribute('aria-label', one ? one.label : t('{n} reports here', { n: reports.length }));
  if (one) {
    disc.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${drawingOf(one.category)}"/></svg>`;
    el.dataset.name = one.name;
  } else disc.textContent = String(reports.length);
  if (one?.photo) {
    const picture = document.createElement('img');
    picture.alt = '';
    picture.onload = () => { disc.replaceChildren(picture); el.classList.add('photo'); };
    picture.src = one.photo;
  }
  el.append(disc);
  return el;
}

interface Events {
  /** Someone chose a mark (or nothing, when they chose the map). */
  onChoose: (ids: string[]) => void;
  /** Someone chose a building, or the chosen one lay down again. */
  onBuilding: (building: Building | null) => void;
  /** Where the middle of the map is, in words. */
  onPlace: (title: string, note: string) => void;
  onPhotoTrouble: (failed: boolean) => void;
  /** The graphics card dropped the map and gave it back: draw it anew. */
  onLost: () => void;
}

/**
 * The city map: flat with counted reports from far away, roads and building
 * shapes closer by, and at street level the buildings of Kharghar pop up.
 */
export class CityEngine {
  readonly map: GlMap;
  private town: TownLayer;
  private reports: CityReport[] = [];
  private groups: Group[] = [];
  private level = NaN;
  private chosen: string[] = [];
  private flight = 0;
  /** Looking straight down, during a drop from the sky. */
  private above = false;
  private moving = true;
  /** Nothing lies over the map, so it uses the whole window. */
  private bare = false;
  private pinned: { el: HTMLElement; at: Spot } | null = null;
  private ground: GeoJSON.FeatureCollection;
  private onScreen: IntersectionObserver;
  private quit = new AbortController();

  constructor(private box: HTMLElement, [ground, town, drives]: Data, private events: Events, private dark: boolean) {
    this.ground = ground;
    this.map = new GlMap({
      container: box, style: cityStyle(ground, fontsOf(box), dark), ...START, minZoom: 10, maxZoom: 19.2, maxPitch: 65,
      maxBounds: EDGES, attributionControl: false, // the page shows the credits
      canvasContextAttributes: { antialias: true },
      pitchWithRotate: false, fadeDuration: 200, scrollZoom: false,
      transformCameraUpdate: ({ zoom }) => ({ pitch: this.above ? 0 : lean(zoom) }),
    });
    this.town = townLayer(town, drives, MercatorCoordinate, HILLS);
    this.town.dark = dark;
    const { map } = this;
    map.on('load', () => {
      map.addLayer(this.town, 'heat');
      this.nameBuildings(town);
    });
    map.on('zoom', () => this.sort());
    map.on('move', () => this.tell());
    map.on('click', e => { events.onChoose([]); events.onBuilding(this.buildingAt(e.point.x, e.point.y, town)); });
    map.on('dblclick', e => {
      if (!this.bare || map.getZoom() > 15) return; // close by, it zooms one step
      const { lng, lat } = e.lngLat;
      e.preventDefault();
      // Elsewhere there are only roads, which say nothing from close by.
      void this.fly(inTown(lng, lat) ? { ...TOWN, center: [lng, lat] } : { center: [lng, lat], zoom: Math.max(14.5, map.getZoom() + 1), bearing: 0 });
    });
    map.on('render', () => this.pin());
    map.on('error', e => { if ((e as { sourceId?: string }).sourceId === 'photo') events.onPhotoTrouble(true); else console.error(e.error); });
    map.on('data', e => { if ((e as { sourceId?: string; tile?: unknown }).sourceId === 'photo' && (e as { tile?: unknown }).tile) events.onPhotoTrouble(false); });
    map.on('webglcontextrestored', events.onLost);
    this.makeRoom();
    map.on('resize', () => this.makeRoom());
    this.listen();
    this.onScreen = new IntersectionObserver(([seen]) => { this.town.asleep = !seen.isIntersecting; map.triggerRepaint(); });
    this.onScreen.observe(box);
    this.tell();
  }

  private buildingAt(x: number, y: number, { origin, buildings }: TownData): Building | null {
    const { clientWidth: w, clientHeight: h } = this.box, hit = this.map.getZoom() < POP ? null : this.town.pick(x / w * 2 - 1, 1 - y / h * 2);
    if (!hit) return null;
    const [height, , kind, , name] = buildings[hit.id];
    return { name, kind, height, at: hit.at, lng: origin[0] + hit.at[0] / (111320 * Math.cos(origin[1] * Math.PI / 180)), lat: origin[1] + hit.at[1] / 110650 };
  }

  /** Keeps a card at a spot on a building while the map moves. */
  hold(el: HTMLElement | null, at?: Spot) {
    this.pinned = el && at ? { el, at } : null;
    this.pin();
  }

  private pin() {
    if (!this.pinned) return;
    if (this.map.getZoom() < POP) { this.events.onBuilding(null); return; }
    const { el, at } = this.pinned, on = this.town.place(at), { clientWidth: w, clientHeight: h } = this.box;
    el.style.visibility = on ? '' : 'hidden';
    if (!on) return;
    const x = (on[0] + 1) / 2 * w, y = (1 - on[1]) / 2 * h, half = el.clientWidth / 2;
    el.style.transform = `translate(${x}px, ${y}px)`;
    // Stays clear of the window's edges and the buttons on the right.
    el.style.setProperty('--aside', `${Math.max(half + 16, Math.min(w - half - 130, x)) - x}px`);
    el.classList.toggle('under', y < 300);
  }

  /** Words lie over the left side, so the middle of the map moves to the right. */
  private makeRoom() {
    const { clientWidth: w, clientHeight: h } = this.box;
    this.map.setPadding(this.bare ? { left: 0, right: 0, top: 0, bottom: 0 } : w > 900 && w > h ? { left: w * .22, right: w * .06, top: 40, bottom: 60 } : { left: 0, right: 0, top: 0, bottom: h * .35 });
  }

  /** The map alone in the window, starting with the whole city. */
  setBare(on: boolean) {
    if (on === this.bare) return;
    this.bare = on;
    this.stop();
    this.map.resize();
    this.makeRoom();
    if (on) void this.fly(CITY);
  }

  /** The town rises while the camera comes down to it. */
  open() {
    this.map.jumpTo({ ...START, zoom: 15.1, bearing: -4 });
    this.slide(START, 3200);
  }

  destroy() {
    this.stop();
    this.quit.abort();
    this.onScreen.disconnect();
    this.map.remove();
  }

  /**
   * The wheel zooms once the mouse moves over the map. While someone is only
   * scrolling the page past it, the page keeps scrolling.
   */
  private listen() {
    const { box, map } = this, wheel = map.scrollZoom, signal = this.quit.signal;
    wheel.setWheelZoomRate(1 / 150);
    box.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) wheel.enable(); }, { signal });
    box.addEventListener('pointerdown', () => { this.stop(); wheel.enable(); }, { signal, capture: true });
    box.addEventListener('pointerleave', () => wheel.disable(), { signal });
    window.addEventListener('scroll', () => wheel.disable(), { signal, passive: true });
    box.addEventListener('wheel', e => {
      if (!wheel.isEnabled()) return;
      this.stop();
      // Nothing further out to see: let the page have the wheel.
      if (e.deltaY > 0 && map.getZoom() <= this.farthest() + .02) e.stopPropagation();
    }, { signal, capture: true, passive: true });
  }

  /** The zoom at which the whole prepared area just fills the map. */
  private farthest() {
    const { clientWidth: w, clientHeight: h } = this.box;
    const [west, south, east, north] = EDGES, a = MercatorCoordinate.fromLngLat([west, north]), b = MercatorCoordinate.fromLngLat([east, south]);
    return Math.max(this.map.getMinZoom(), Math.log2(Math.max(w / (b.x - a.x), h / (b.y - a.y)) / 512));
  }

  setMoving(on: boolean) {
    this.moving = on;
    this.town.moving = on;
    if (!on) this.stop();
    this.map.triggerRepaint();
  }

  /** Runs now, or as soon as the map has its layers. */
  private ready(act: () => void) {
    if (this.map.getLayer('town')) act(); else this.map.once('load', act);
  }

  setPhoto(on: boolean) {
    this.town.flat = !on;
    this.ready(() => this.map.setLayoutProperty('photo', 'visibility', on ? 'visible' : 'none'));
  }

  /** Day or evening. Only colors change, so the map stays where it is. */
  setDark(on: boolean) {
    if (on === this.dark) return;
    this.dark = this.town.dark = on;
    this.ready(() => {
      for (const { id, paint } of cityStyle(this.ground, fontsOf(this.box), on).layers) {
        for (const [name, color] of Object.entries(paint ?? {})) if (name.endsWith('-color')) this.map.setPaintProperty(id, name as never, color as never);
      }
      for (const [name, color] of Object.entries(ink(on))) this.map.setPaintProperty('building-names', name as never, color as never);
    });
  }

  setHeat(on: boolean) {
    this.ready(() => this.map.setLayoutProperty('heat', 'visibility', on ? 'visible' : 'none'));
  }

  setReports(reports: CityReport[]) {
    this.reports = reports;
    this.level = NaN;
    this.sort();
    this.ready(() => this.map.getSource<GeoJSONSource>('heat')?.setData({
      type: 'FeatureCollection',
      features: reports.filter(r => r.open).map(r => ({ type: 'Feature', properties: { weight: r.weight }, geometry: { type: 'Point', coordinates: [r.lng, r.lat] } })),
    }));
  }

  /** Marks the chosen reports on the map. */
  setChosen(ids: string[]) {
    this.chosen = ids;
    for (const g of this.groups) g.el.classList.toggle('on', g.reports.some(r => ids.includes(r.id)));
  }

  /** Far away, reports close together show as one number, which splits as you zoom in. */
  private sort() {
    const { map } = this, next = Math.round(map.getZoom() * 2) / 2;
    if (next === this.level) return;
    const first = !this.groups.length;
    this.level = next;
    // Closer than this and two marks would touch. The ground looks shorter once the camera leans.
    const reach = (next > 15.5 ? 84 : 64) / (512 * 2 ** next / 360), sets = this.reports.map(r => ({ reports: [r], at: [r.lng, r.lat] as Point }));
    // A group moves as it grows, so look again until no two touch.
    for (let i = 0; i < sets.length; i++) {
      const j = sets.findIndex((s, k) => k !== i && Math.hypot(s.at[0] - sets[i].at[0], (s.at[1] - sets[i].at[1]) * 1.06) < reach);
      if (j < 0) continue;
      const both = [...sets[i].reports, ...sets[j].reports];
      sets[Math.min(i, j)] = { reports: both, at: middle(both) };
      sets.splice(Math.max(i, j), 1);
      i = -1;
    }
    const old = this.groups;
    this.groups = sets.map(({ reports, at }) => {
      const key = reports.map(r => `${r.id}${r.open}${r.late}${r.label}${r.lat}${r.lng}${r.photo ? 'p' : ''}`).join();
      const same = old.find(g => g.key === key);
      if (same) return { ...same, reports };
      const el = mark(reports);
      el.addEventListener('click', e => { e.stopPropagation(); this.press(reports); });
      const marker = new Marker({ element: el, anchor: 'bottom', opacityWhenCovered: '1' }).setLngLat(at).addTo(map);
      const parent = old.find(g => reports.every(r => g.reports.some(o => o.id === r.id)));
      if (!first && this.moving) {
        const a = map.project(at), b = parent ? map.project(parent.at) : a;
        el.firstElementChild!.animate(
          [{ transform: `translate(${b.x - a.x}px,${b.y - a.y}px) scale(.4)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
          { duration: 420, easing: 'cubic-bezier(.3,1.5,.5,1)' },
        );
      }
      return { key, reports, at, marker, el };
    });
    for (const g of old) if (!this.groups.some(n => n.marker === g.marker)) g.marker.remove();
    this.setChosen(this.chosen);
  }

  private press(reports: CityReport[]) {
    const at = middle(reports), apart = Math.max(...reports.map(r => metres([r.lng, r.lat], at)));
    // Some share one spot and never come apart, so they open as a list.
    if (reports.length === 1 || apart < 3 || this.map.getZoom() > 18.6) { this.events.onChoose(reports.map(r => r.id)); return; }
    const wanted = Math.log2(120 / 512 * 360 / (apart / 105200));
    this.slide({ center: at, zoom: Math.min(19, Math.max(this.map.getZoom() + 1.2, Math.min(wanted, this.map.getZoom() + 2.5))) });
  }

  private slide(to: Partial<Place>, duration = 900) {
    this.stop();
    this.map.easeTo({ ...to, duration: this.moving ? duration : 0, essential: true });
  }

  /** One stop closer or further away: three presses from the whole city to the street. */
  step(closer: boolean) {
    const z = this.map.getZoom(), stops = STOPS.filter(s => (closer ? s > z + .3 : s < z - .3));
    this.slide({ zoom: (closer ? stops[0] : stops.pop()) ?? z + (closer ? .8 : -.8) }, 700);
  }
  north() { this.slide({ bearing: 0 }); }
  turn() { this.slide({ bearing: this.map.getBearing() + 45 }); }

  stop() {
    this.flight++;
    this.above = false;
    this.map.getCanvas().style.filter = '';
  }

  /** To a report at street level. Resolves true if we got there. */
  visit(r: CityReport) {
    return this.fly({ center: [r.lng, r.lat], zoom: Math.max(STREET, this.map.getZoom()), bearing: this.map.getBearing() });
  }

  /** Of these, the one closest to the middle of the map. */
  closest<R extends CityReport>(reports: R[]): R | undefined {
    const at = this.map.getCenter().toArray() as Point;
    return reports.reduce<R | undefined>((a, b) => (a && metres([a.lng, a.lat], at) <= metres([b.lng, b.lat], at) ? a : b), undefined);
  }

  /**
   * A flight like changing character in GTA 5: up in one move, then down in three
   * jumps, the last of which leans over the rising buildings. Close by, it just slides.
   */
  async fly(to: Place): Promise<boolean> {
    const { map } = this;
    this.stop();
    map.stop();
    const mine = this.flight, from = map.getCenter().toArray() as Point, z0 = map.getZoom(), b1 = to.bearing ?? map.getBearing();
    if (!this.moving) { map.jumpTo(to); return true; }
    const far = metres(from, to.center);
    if (z0 > 14.8 && to.zoom > 14.8 && far < 700) {
      this.slide(to);
      const now = this.flight;
      await new Promise(done => { map.once('moveend', done); });
      return now === this.flight;
    }
    const phase = (ms: number, draw: (t: number) => Place) => new Promise<void>((done, quit) => {
      const t0 = performance.now();
      let was = map.getZoom(), then = t0;
      const frame = (now: number) => {
        if (mine !== this.flight) { quit(new Error('stopped')); return; }
        const t = clamp((now - t0) / ms);
        map.jumpTo(draw(t));
        const speed = Math.abs(map.getZoom() - was) / Math.max(8, now - then) * 1000, haze = this.above ? Math.min(3, speed * .35) : 0;
        was = map.getZoom();
        then = now;
        map.getCanvas().style.filter = haze > .4 ? `blur(${haze.toFixed(1)}px)` : '';
        if (t < 1) requestAnimationFrame(frame); else done();
      };
      requestAnimationFrame(frame);
    });
    /** From here to there, with the target growing in place. */
    const move = (ms: number, center: Point, zoom: number, bearing: number) => {
      const z = map.getZoom(), a = map.getCenter().toArray() as Point, b = map.getBearing(), still = Math.abs(zoom - z) < .01;
      return phase(ms, t => {
        const e = smooth(t), now = mix(z, zoom, e), k = still ? e : (1 - 2 ** (z - now)) / (1 - 2 ** (z - zoom));
        return { center: [mix(a[0], center[0], k), mix(a[1], center[1], k)], zoom: now, bearing: mix(b, bearing, e) };
      });
    };
    const hold = () => phase(180, () => ({ center: map.getCenter().toArray() as Point, zoom: map.getZoom() }));
    const high = Math.max(this.farthest(), CITY.zoom);
    try {
      this.above = z0 <= 15;
      if (to.zoom <= high) await move(1500, to.center, high, 0);
      else {
        // Too far to the side to drop straight in: up first.
        if (far > 40000 / 2 ** (z0 - high) && z0 > high + .3) { await move(1300, middlePoint(from, to.center), high, 0); await hold(); }
        const down = [...STOPS.filter(s => s > map.getZoom() + .3 && s < to.zoom - .3), to.zoom];
        for (const [i, zoom] of down.entries()) {
          const last = i === down.length - 1;
          this.above = zoom <= 15;
          await move(last && zoom > 15 ? 1500 : 650, to.center, zoom, last && zoom > 15 ? b1 : 0);
          if (!last) await hold();
        }
      }
      this.stop();
      return true;
    } catch {
      return false; // the person took over
    }
  }

  private tell() {
    const { map } = this, z = map.getZoom(), { lng, lat } = map.getCenter();
    this.box.style.setProperty('--up', `${Math.round(48 + 40 * clamp((z - 15.4) / 1.2))}px`);
    if (z < 12.6) { this.events.onPlace('Navi Mumbai', 'Zoom in to see the streets'); return; }
    const near = AREAS.reduce((a, b) => (Math.hypot(b[1] - lng, b[2] - lat) < Math.hypot(a[1] - lng, a[2] - lat) ? b : a));
    if (!inTown(lng, lat)) { this.events.onPlace(near[0], 'Only Kharghar is in 3D for now'); return; }
    if (z < POP) { this.events.onPlace('Kharghar', z < 14 ? 'Keep zooming to see each building' : 'A little closer and the buildings pop up'); return; }
    const c = map.project([lng, lat]), road = map.getLayer('road') && map.queryRenderedFeatures([[c.x - 60, c.y - 60], [c.x + 60, c.y + 60]], { layers: ['road'] }).find(f => f.properties.n);
    this.events.onPlace('Kharghar', road ? String(road.properties.n).split(' - ')[0] : 'Drag to move, right-drag to turn');
  }

  /** Highest first, so the well-known towers keep their names. */
  private nameBuildings({ origin, buildings }: TownData) {
    const east = 111320 * Math.cos(origin[1] * Math.PI / 180);
    const features = buildings.filter(b => b[4] && b[4].length > 4).map(([h, , , ring, n]): GeoJSON.Feature => {
      let x = 0, y = 0;
      for (let i = 0; i < ring.length; i += 2) { x += ring[i]; y += ring[i + 1]; }
      return { type: 'Feature', properties: { n, h }, geometry: { type: 'Point', coordinates: [origin[0] + x * 2 / ring.length / east, origin[1] + y * 2 / ring.length / 110650] } };
    });
    this.map.addSource('named', { type: 'geojson', data: { type: 'FeatureCollection', features } });
    this.map.addLayer({
      id: 'building-names', type: 'symbol', source: 'named', minzoom: 15.9,
      layout: { 'text-field': ['get', 'n'], 'text-font': [fontsOf(this.box).text], 'text-size': 14, 'text-max-width': 7, 'symbol-sort-key': ['-', ['get', 'h']] },
      paint: { ...ink(this.dark), 'text-halo-width': 1.8 },
    });
  }
}
