import { createFilm, lastFrame } from './film';
import { createFlock } from './flock';
import {
  CABLE_END, CABLE_ENTRY, CABLE_EXIT, CHECK_STOPS, DIVE_CAMERAS, DROP_CAMERAS, H, LAMPS, PIPE, PX_PER_M, W,
  alongCable, cameraAt, clamp, ease, mix, onCable, project, ramp, underX, underY,
} from './math';
import type { Point } from './math';

/** Scene timings, in screens of scrolling. One scroll value drives everything. */
const SCENE = {
  drop: [0.05, 2.65],
  finder: [3.15, 3.52],
  dive: [4.1, 5.05],
  under: [5.05, 9.0],
  rise: [9.0, 9.95],
  compare: [9.95, 11.25],
  tide: [11.25, 12.45],
  night: [12.0, 12.9],
} as const;
const END = 13.5;
const SHUTTER = 3.5;

export const CHAPTERS = [
  { name: 'Sky', at: 0 },
  { name: 'Street', at: 2.85 },
  { name: 'Photo', at: 3.72 },
  { name: 'Underneath', at: 5.62 },
  { name: 'Repair', at: 10.6 },
  { name: 'City', at: 13.4 },
];

export const TIDE_BANDS = ['#C3D3BD', '#9DB79A', '#5F8A70', '#2C5B45', '#12402F'];
const BAND_OFFSET = [0, 26, 64, 116, 186];

const INK = '#08231A';
const LIGHT = '#F3F7EE';
/** The pothole in the 3D scene: centre of the hole, on the road surface. */
const HOLE = [-0.25, -0.72, -0.1] as const;
/** The before/after line cannot be dragged into the headline or off the edge. */
const CUT_RANGE = [560, 1390] as const;
/** The front of the cable, in metres; and the dot's size once it is in there. */
const CABLE_FACE = -2.23;
const BEAD = 1.5;
const CARD_HEIGHT = 312;
const TICKET = { width: 268, height: 84 };

const wave = (x: number, y: number, p: number) =>
  y + 16 * Math.sin(x / 210 + p * 5) + 8 * Math.sin(x / 97 - p * 7);

function wavePath(y: number, p: number, bottom?: number) {
  let d = '';
  for (let x = -40; x <= W + 40; x += 40) d += `${d ? 'L' : 'M'}${x} ${wave(x, y, p).toFixed(1)}`;
  return bottom === undefined ? d : `${d}L${W + 40} ${bottom}L-40 ${bottom}Z`;
}

/** Surface of the water in the cut-open pipe; `level` runs from 0 (dry) to 1. */
function waterPath(level: number, time: number, lag: number) {
  const { width, height } = PIPE;
  let d = `M0 ${height}`;
  for (let x = 0; x <= width; x += 20) {
    const ripple = 2.6 * Math.sin(x / 38 - time * 3.1 + lag) + 1.6 * Math.sin(x / 17 - time * 4.3 + lag * 2);
    d += `L${x} ${(height * (1 - level) + ripple * Math.min(1, level * 4)).toFixed(1)}`;
  }
  return `${d}L${width} ${height}Z`;
}

/** Place and size of the dot as a bead that rides inside the cable, at depth `z`. */
function inCable(camera: number[], x: number, z: number): [Point, number] {
  const at = project(camera, x, CABLE_FACE, z);
  const metre = Math.abs(project(camera, x, CABLE_FACE, z - 0.1)[1] - at[1]) * 10;
  return [at, (BEAD * metre) / PX_PER_M];
}

const style = (el: HTMLElement | SVGElement, css: Partial<CSSStyleDeclaration>) => Object.assign(el.style, css);
const show = (el: HTMLElement | SVGElement, visible: boolean) => {
  el.style.visibility = visible ? 'visible' : 'hidden';
};

/**
 * Runs the scroll story inside `root` (the markup in StraightDown.tsx).
 * Returns a function that removes every listener and stops the loop.
 */
export function startStory(root: HTMLElement): () => void {
  const find = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`.sd-${name}`)!;
  const el = {
    nav: find('nav'), story: find('story'), view: find('view'), stage: find('stage'),
    block: find('block'), under: find('under'), veil: find('veil'), cards: find('cards'),
    compare: find('compare'), fixed: find('fixed'), before: find('before'), cutLine: find('cutline'),
    beforeTag: find('tag-before'), afterTag: find('tag-after'),
    creek: find('creek'), dusk: find('dusk'), night: find('night'), birds: find<HTMLCanvasElement>('birds'),
    finder: find('finder'), flash: find('flash'), photo: find('photo'), streak: find('streak'),
    height: find('height'), dot: find('dot'), grab: find<HTMLButtonElement>('grab'),
    rail: find('rail'), loading: find('loading'), start: find('start'),
    ticket: find('ticket'), ticketName: find('ticket-name'),
    firstStop: find('stop-first'), lastStop: find('stop-last'),
  };
  const ring = root.querySelector<SVGElement>('.sd-ring')!;
  const tide = root.querySelector<SVGElement>('.sd-tide')!;
  const tidePaths = [...tide.querySelectorAll('path')];
  const cards = [...root.querySelectorAll<HTMLElement>('.sd-card')];
  const lamps = [...root.querySelectorAll('.sd-lamp')];
  const branches = [...root.querySelectorAll('.sd-branch')];
  const stamps = [...root.querySelectorAll('.sd-stamp')];
  const water = [...root.querySelectorAll<SVGPathElement>('.sd-water path')];
  const bubbles = [...root.querySelectorAll<SVGCircleElement>('.sd-water circle')];
  const chapters = [...el.rail.querySelectorAll('button')];

  const listeners = new AbortController();
  const { signal } = listeners;
  const flock = createFlock(el.birds);

  // ---------- layout: the stage covers the window; the overflow is cropped
  // 30% from the top and 70% from the bottom.
  let scale = 1;
  let cropTop = 0;
  let cropBottom = 0;
  let firstStop: Point = [0, 0];
  let lastStop: Point = [0, 0];

  /** Centre of a headline's full stop, where the pink dot sits. */
  const measureStop = (stop: HTMLElement, fontSize: number): Point => {
    const block = stop.closest<HTMLElement>('.sd-text')!;
    const moved = block.style.transform;
    block.style.transform = 'none';
    const stage = el.stage.getBoundingClientRect();
    const box = stop.getBoundingClientRect();
    block.style.transform = moved;
    return [(box.left + box.width / 2 - stage.left) / scale, (box.bottom - stage.top) / scale - fontSize * 0.32];
  };

  const layout = () => {
    scale = Math.max(window.innerWidth / W, window.innerHeight / H);
    const spare = H - window.innerHeight / scale;
    cropTop = spare * 0.3;
    cropBottom = spare * 0.7;
    el.stage.style.transform = `translateX(${(-W * scale) / 2}px) scale(${scale}) translateY(${-cropTop}px)`;
    el.story.style.height = `${(END + 1) * 100}vh`;
    firstStop = measureStop(el.firstStop, 112);
    lastStop = measureStop(el.lastStop, 104);
    wake();
  };

  // ---------- one picture for one scroll position
  let cut: number | null = null;
  let dragging = false;

  /** A text block that rises in at `from`, holds still, and leaves at `to`. */
  const text = (name: string, p: number, from: number, to: number, at: { x?: number; y?: number; rise?: number; out?: number } = {}) => {
    const { x = 0, y = 0, rise = 26, out = -26 } = at;
    const shown = ease(from, from + 0.16, p);
    const gone = ease(to, to + 0.16, p);
    const opacity = shown * (1 - gone);
    style(find(`text-${name}`), {
      opacity: String(opacity),
      visibility: opacity > 0.01 ? 'visible' : 'hidden',
      transform: `translate(${x}px,${y + (1 - shown) * rise + gone * out}px)`,
    });
  };

  const draw = (p: number, time: number) => {
    let dot: Point = [0, 0];
    let dotScale = 1;
    let ringWidth = 0;
    let ringColor = INK;
    let navOverWave = false;
    let railOverWave = false;
    const top = cropTop + 112;
    const fall = ramp(SCENE.drop, p);
    const dive = ramp(SCENE.dive, p);

    if (p < SCENE.dive[0]) film.paint('city', fall * lastFrame('city'));
    else if (p < SCENE.under[0] + 0.2) film.paint('broken', dive * lastFrame('broken'));
    else if (p > SCENE.under[1] - 0.2 && p < SCENE.compare[0] + 0.3) {
      film.paint('fixed', (1 - ramp(SCENE.rise, p)) * lastFrame('fixed'));
    }

    // Once the fall ends, a full-size still replaces the film.
    const still = p < SCENE.dive[0] ? ease(SCENE.drop[1] - 0.02, SCENE.drop[1] + 0.1, p) : 0;
    show(el.block, still > 0);
    el.block.style.opacity = String(still);

    // ----- sky and fall
    const camera = cameraAt(DROP_CAMERAS, fall);
    const landed = project(DROP_CAMERAS[DROP_CAMERAS.length - 1], ...HOLE);
    const hero = 1 - ease(0.05, 0.32, p);
    style(find('text-hero'), {
      opacity: String(hero),
      visibility: hero > 0.01 ? 'visible' : 'hidden',
      transform: `translateY(${-ease(0, 0.62, p) * 260}px)`,
    });
    const fallX = firstStop[0] + 30;
    if (p < SCENE.dive[0]) {
      const leave = ease(0, 0.55, p);
      const land = ease(0.52, 0.9, fall);
      const hole = project(camera, ...HOLE);
      dot = [
        mix(mix(firstStop[0], fallX, leave), hole[0], land),
        mix(mix(firstStop[1], 470, leave), hole[1], land),
      ];
      dotScale = mix(1, 0.8, leave);
      ringWidth = 2.5 * leave;
    }
    const streak = ramp([0.12, 0.5], p) * (1 - ramp([2, 2.5], p));
    style(el.streak, {
      left: `${dot[0]}px`, top: `${dot[1] - 150}px`, transform: `scaleY(${streak})`, opacity: String(streak),
    });
    style(el.height, {
      left: `${dot[0] + 26}px`, top: `${dot[1] - 16}px`,
      opacity: String(ease(0.25, 0.5, p) * (1 - ease(2.2, 2.36, p))),
    });
    // The camera film starts 292.6 m above its landing height; shown as 300.
    el.height.textContent = `${Math.round((Math.max(0, camera[2] - 7.4) * 300) / 292.6)} m up`;
    text('here', p, 0.5, 1, { x: fallX - 126, y: top + 34, rise: 50, out: -70 });
    text('street', p, 2.55, 3.1, { y: top - 26 });
    text('photo', p, 3.18, 3.5, { y: top - 26 });
    // The hole ripples when the view lands, and again when the dot sinks into it.
    const sinking = p > 4.3 && p < 4.75;
    const rippling = (p > 2.6 && p < 3.3) || sinking;
    const [ringX, ringY] = sinking ? project(cameraAt(DIVE_CAMERAS, dive), ...HOLE) : landed;
    show(ring, rippling);
    ring.classList.toggle('is-on', rippling);
    style(ring, { left: `${ringX}px`, top: `${ringY}px`, opacity: sinking ? String(1 - ease(4.55, 4.75, p)) : '1' });

    // ----- the photo
    const focus = ease(SCENE.finder[0], 3.45, p);
    const finderWidth = mix(900, 440, focus);
    const finderHeight = mix(560, 290, focus);
    show(el.finder, p > SCENE.finder[0] && p < SCENE.finder[1]);
    style(el.finder, {
      left: `${landed[0] - finderWidth / 2}px`, top: `${landed[1] - 10 - finderHeight / 2}px`,
      width: `${finderWidth}px`, height: `${finderHeight}px`,
      opacity: String(ramp([SCENE.finder[0], SCENE.finder[0] + 0.1], p)),
    });
    if (p > SCENE.finder[0] && p < SCENE.dive[0]) {
      dotScale = 0.8 + 0.9 * ease(3.3, 3.46, p) * (1 - ease(3.46, 3.56, p));
    }
    const flashing = p > SHUTTER - 0.03 && p < SHUTTER + 0.16;
    el.flash.style.opacity = String(flashing ? 0.5 * (1 - Math.abs(p - SHUTTER - 0.02) / 0.14) : 0);
    const photoShown = p > SHUTTER && p < 4.34;
    show(el.photo, photoShown);
    if (photoShown) {
      const settle = ease(SHUTTER + 0.02, 3.8, p);
      const fold = ease(4.02, 4.32, p);
      const [x, y] = p < SCENE.dive[0] ? landed : project(cameraAt(DIVE_CAMERAS, dive), ...HOLE);
      style(el.photo, {
        left: `${x - 232}px`,
        top: `${y - mix(-165, 34, settle) * (1 - fold) - 345}px`,
        transform: `rotate(${-3 * settle * (1 - fold)}deg) scale(${mix(mix(1, 0.62, settle), 0.03, fold)})`,
        opacity: String(1 - ease(0.85, 1, fold)),
      });
    }

    // ----- going under the road
    // The dot sinks into the pothole, then comes out inside the cable below.
    if (p >= SCENE.dive[0] && p < SCENE.under[0]) {
      const diveCamera = cameraAt(DIVE_CAMERAS, dive);
      const sunk = ease(0.23, 0.38, dive);
      if (sunk < 1) {
        dot = project(diveCamera, HOLE[0], HOLE[1], HOLE[2] - 0.05 * sunk);
        dotScale = 0.8 * (1 - sunk);
        ringWidth = 2.5 * (1 - sunk);
      } else {
        [dot, dotScale] = inCable(diveCamera, ...onCable(CABLE_ENTRY * ease(0.46, 1, dive)));
        dotScale *= ease(0.44, 0.62, dive);
        ringWidth = 3 * ease(0.62, 0.95, dive);
        ringColor = LIGHT;
      }
    }
    text('under', p, 4.84, 5.24, { y: H - cropBottom - 190 });

    // ----- sideways, past the six checks
    const underground =
      ease(SCENE.under[0] - 0.08, SCENE.under[0] + 0.02, p) * (1 - ease(SCENE.under[1] - 0.02, SCENE.under[1] + 0.08, p));
    show(el.under, underground > 0);
    el.under.style.opacity = String(underground);
    el.veil.style.opacity = String(Math.max(
      0.8 * ease(1, 1.2, p) * (1 - ease(2.17, 2.31, p)),
      ease(4.5, 4.72, p) * (1 - ease(9.35, 9.6, p)),
    ));
    const distance = alongCable(ramp(SCENE.under, p));
    const [cableX, cableZ] = onCable(distance);
    const pan = clamp((cableX - HOLE[0]) * PX_PER_M, 0, 7.56 * PX_PER_M);
    if (p >= SCENE.under[0] && p < SCENE.under[1]) {
      dot = [underX(cableX) - pan, underY(cableZ)];
      dotScale = BEAD;
      ringWidth = 3;
      ringColor = LIGHT;
    }
    el.under.style.transform = el.cards.style.transform = `translateX(${-pan}px)`;
    const cardsOn = p > SCENE.under[0] - 0.05 && p < SCENE.under[1] + 0.02;
    cards.forEach((card, i) => {
      const stop = CHECK_STOPS[i];
      const away = Math.abs(stop.distance - distance);
      const near = 1 - ease(0.25, 0.9, away);
      const cardTop = Math.max(cropTop + 92, stop.y - CARD_HEIGHT - 100);
      show(card, cardsOn && away < 0.9);
      style(card, {
        left: `${stop.x}px`,
        top: `${cardTop}px`,
        opacity: String(clamp((0.88 - away) / 0.14)),
        transform: `translateY(${(1 - near) * 26}px) scale(${mix(0.94, 1, near)})`,
      });
      card.style.setProperty('--stem', `${Math.max(20, stop.y - cardTop - CARD_HEIGHT - 14)}px`);
      card.classList.toggle('is-on', away < 0.42);
    });

    // The report hangs under the dot and gets one stamp per check.
    const carried = cardsOn ? ease(0.05, 0.4, cableX) * (1 - ease(6.95, 7.2, cableX)) : 0;
    show(el.ticket, carried > 0);
    if (carried > 0) {
      style(el.ticket, {
        left: `${dot[0] - TICKET.width / 2}px`,
        top: `${Math.min(dot[1] + 34, H - cropBottom - TICKET.height - 14)}px`,
        opacity: String(carried),
        transform: `scale(${mix(0.4, 1, carried)})`,
      });
      let done = 0;
      stamps.forEach((stamp, i) => {
        const stamped = distance >= CHECK_STOPS[i].distance - 0.05;
        stamp.classList.toggle('is-on', stamped);
        if (stamped) done++;
      });
      const name = done === stamps.length ? 'Now it is a ticket' : 'Your report';
      if (el.ticketName.textContent !== name) el.ticketName.textContent = name;
    }

    // The ground answers as the report passes: lamps, water, the split cable.
    lamps.forEach((lamp, i) => lamp.classList.toggle('is-on', cardsOn && cableX > LAMPS[i].x));
    const splitting = cardsOn && cableX > 5.12 && cableX < 6.12;
    branches.forEach(branch => branch.classList.toggle('is-on', splitting));
    const flowing = cardsOn && cableX > 2.3 && cableX < 5.4;
    if (flowing) {
      const level = 0.78 * ease(2.85, 3.75, cableX);
      water.forEach((path, i) => path.setAttribute('d', waterPath(level + (i === 0 ? 0.05 : 0), time, i * 2.4)));
      bubbles.forEach((bubble, i) => {
        const along = (time * (70 + i * 9) + i * 170) % PIPE.width;
        const depth = 0.25 + ((i * 37) % 50) / 100;
        bubble.setAttribute('cx', along.toFixed(1));
        bubble.setAttribute('cy', (PIPE.height * (1 - level * depth)).toFixed(1));
        bubble.style.opacity = level > 0.3 ? '0.75' : '0';
      });
    }

    // ----- back up to a repaired road
    if (p >= SCENE.rise[0] && p < SCENE.compare[0]) {
      const up = ramp(SCENE.rise, p);
      const riseCamera = cameraAt(DIVE_CAMERAS, 1 - up);
      const left = ease(0.2, 0.36, up);
      if (left < 1) {
        // The film's cable comes up beside the hole, so only the depth is needed.
        const [, z] = onCable(mix(CABLE_EXIT, CABLE_END, ease(0, 0.32, up)));
        [dot, dotScale] = inCable(riseCamera, HOLE[0], z);
        dotScale *= 1 - left;
        ringWidth = 3 * (1 - ease(0.04, 0.24, up));
        ringColor = LIGHT;
      } else {
        const out = ease(0.64, 0.82, up);
        dot = project(riseCamera, HOLE[0], HOLE[1], 0.03);
        dotScale = 0.8 * out + 0.25 * Math.sin(Math.PI * ramp([0.7, 0.95], up));
        ringWidth = 2.5 * out;
      }
    }
    text('fix', p, 9.62, 10.12);

    // ----- before and after
    const comparing = p >= SCENE.compare[0] - 0.02 && p < SCENE.tide[1];
    const draggable = p > 10.54 && p < SCENE.tide[0];
    show(el.compare, comparing);
    el.compare.style.opacity = String(ease(SCENE.compare[0] - 0.02, SCENE.compare[0] + 0.06, p));
    el.grab.style.display = draggable ? 'block' : 'none';
    el.grab.tabIndex = draggable ? 0 : -1;
    if (comparing) {
      const start = SCENE.compare[0];
      const patch = project(DIVE_CAMERAS[0], HOLE[0], HOLE[1], 0.03);
      const slide = ease(start + 0.03, start + 0.58, p);
      const open = ease(start + 0.1, start + 0.42, p);
      const shift = ease(start + 0.02, start + 0.58, p);
      if (!draggable && !dragging) cut = null;
      const x = cut ?? mix(patch[0], mix(1090, 700, ease(10.5, 11.15, p)), slide);
      const size = mix(1, 0.88, shift);
      const left = 290 * shift;
      el.fixed.style.transform = el.before.style.transform = `translate(${left}px,${108 * shift}px) scale(${size})`;
      style(el.before, {
        opacity: String(open),
        clipPath: `inset(0 ${W - mix(0, (x - left) / size, open)}px 0 0)`,
      });
      style(el.cutLine, { left: `${x}px`, opacity: String(open) });
      const tags = open * (1 - ease(11.2, 11.4, p));
      style(el.beforeTag, { right: `${W - x + 18}px`, top: `${cropTop + 128}px`, opacity: String(x > 600 ? tags : 0) });
      style(el.afterTag, { left: `${x + 18}px`, top: `${cropTop + 128}px`, opacity: String(tags) });
      if (p >= start) {
        dot = [x, mix(patch[1], 500, slide)];
        dotScale = mix(0.8, 1.25, slide);
        ringWidth = 2.5;
      }
      el.grab.setAttribute('aria-valuenow', String(Math.round((x / W) * 100)));
    }
    text('check', p, 10.3, 11.3);

    // ----- the tide rises, the city across the creek goes from day to night
    const rising = ramp(SCENE.tide, p);
    show(tide, rising > 0 && rising < 1);
    show(el.creek, rising > 0);
    if (rising > 0) {
      const crest = mix(H + 60, -470, rising);
      const foot = crest + 430;
      BAND_OFFSET.forEach((offset, i) => {
        tidePaths[i].setAttribute('d', wavePath(crest + offset, p * (1 - i * 0.12) + i * 2.1, H + 400));
      });
      tidePaths[BAND_OFFSET.length].setAttribute('d', wavePath(crest, p));
      let edge = '';
      for (let x = 0; x <= W; x += 40) edge += `${x}px ${wave(x, foot, p + 1).toFixed(1)}px,`;
      style(el.creek, {
        clipPath: rising < 1 ? `polygon(${edge}${W}px ${H}px,0 ${H}px)` : 'none',
        zIndex: rising < 1 ? '1' : '0',
      });
      const night = ease(SCENE.night[0] + 0.25, SCENE.night[1], p);
      el.dusk.style.opacity = String(0.8 * ease(SCENE.night[0], SCENE.night[0] + 0.45, p) * (1 - night));
      el.night.style.opacity = String(night);

      const x = mix(dot[0], lastStop[0], ease(11.45, 11.95, p));
      dot = [x, Math.max(lastStop[1], Math.min(500, wave(x, crest, p) - 4))];
      dotScale = mix(1.25, 1, ease(11.45, 11.95, p));
      ringWidth = 2.5 * (1 - ease(12.3, 12.6, p));
      ringColor = p > 12.2 ? LIGHT : INK;
      const underWave = (y: number) => rising < 1 && crest + 76 < y && foot > y;
      navOverWave = underWave(cropTop + 42 / scale);
      railOverWave = underWave(H / 2);
    }
    text('end', p, 12.42, 99);

    // ----- flamingos: away over the hills at the start, home across the creek at the end
    flock.clear();
    const leaving = p < 1.1;
    const returning = p > 11.9;
    if (leaving) flock.paint(1010 - p * 620, mix(250, 120, p) - p * 120, 0.66, 1 - ease(0.75, 1.05, p), time);
    if (returning) {
      const a = 1 - (1 - ramp([11.9, 13.3], p)) ** 2.2;
      flock.paint(mix(1620, 985, a), mix(420, 305, a) - 60 * Math.sin(a * Math.PI), mix(1.35, 0.8, a), 1, time);
    }
    show(el.birds, leaving || returning);

    // ----- the pink dot leads the eye; it is out of sight only inside the road
    el.dot.style.transform = `translate(${dot[0].toFixed(1)}px,${dot[1].toFixed(1)}px) scale(${dotScale.toFixed(3)})`;
    show(el.dot, dotScale > 0.02);
    el.dot.style.setProperty('--ring-width', `${ringWidth / Math.max(dotScale, 0.02)}px`);
    el.dot.style.setProperty('--ring-color', ringColor);

    const darkScene = (p > 1.12 && p < 2.25) || (p > 4.6 && p < 9.5) || p > 12.42;
    el.nav.classList.toggle('is-light', darkScene || navOverWave);
    el.rail.classList.toggle('is-light', darkScene || railOverWave);
    el.view.classList.toggle('is-dark', darkScene);
    let chapter = 0;
    CHAPTERS.forEach((c, i) => { if (p >= c.at - 0.45) chapter = i; });
    chapters.forEach((button, i) => {
      if (i === chapter) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });

    return leaving || returning || rippling || flowing;
  };

  // ---------- the loop: runs only while something moves
  let current = 0;
  let frame = 0;
  let before = 0;
  const storyTop = () => el.story.getBoundingClientRect().top + window.scrollY;
  const target = () => clamp((window.scrollY - storyTop()) / window.innerHeight, 0, END);
  const pastStory = () => el.story.getBoundingClientRect().bottom <= 0;

  const tick = (now: number) => {
    frame = 0;
    const seconds = Math.min(0.05, (now - before) / 1000 || 0.016);
    before = now;
    const goal = target();
    current += (goal - current) * (1 - Math.exp(-seconds * 9));
    if (Math.abs(goal - current) < 0.0004) current = goal;
    const alive = draw(current, now / 1000);
    if (current !== goal || (alive && !pastStory() && !document.hidden)) wake();
  };
  function wake() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(tick);
  }

  // ---------- controls
  const scrollToScreen = (screen: number) =>
    window.scrollTo({ top: storyTop() + screen * window.innerHeight, behavior: 'instant' });

  chapters.forEach((button, i) => button.addEventListener('click', () => scrollToScreen(CHAPTERS[i].at), { signal }));

  // "Take me down" plays the fall; any input hands the scroll back at once.
  el.start.addEventListener('click', () => {
    const from = (window.scrollY - storyTop()) / window.innerHeight;
    const to = CHAPTERS[1].at;
    const began = performance.now();
    const ride = new AbortController();
    const stopRide = () => ride.abort();
    for (const event of ['wheel', 'pointerdown', 'keydown']) {
      window.addEventListener(event, stopRide, { signal: ride.signal, passive: true });
    }
    const step = (now: number) => {
      if (ride.signal.aborted || signal.aborted) return;
      const u = clamp((now - began) / 5200);
      scrollToScreen(mix(from, to, u < 0.5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2));
      if (u < 1) requestAnimationFrame(step);
      else stopRide();
    };
    requestAnimationFrame(step);
  }, { signal });

  el.grab.addEventListener('pointerdown', e => {
    dragging = true;
    el.grab.setPointerCapture(e.pointerId);
    el.grab.focus({ preventScroll: true });
    e.preventDefault();
  }, { signal });
  el.grab.addEventListener('pointermove', e => {
    if (!dragging) return;
    cut = clamp((e.clientX - el.stage.getBoundingClientRect().left) / scale, ...CUT_RANGE);
    wake();
  }, { signal });
  const drop = () => { dragging = false; };
  el.grab.addEventListener('pointerup', drop, { signal });
  el.grab.addEventListener('pointercancel', drop, { signal });
  el.grab.addEventListener('keydown', e => {
    const move = { ArrowLeft: -40, ArrowRight: 40 }[e.key];
    if (!move) return;
    e.preventDefault();
    const now = cut ?? (Number(el.grab.getAttribute('aria-valuenow')) / 100) * W;
    cut = clamp(now + move, ...CUT_RANGE);
    wake();
  }, { signal });

  window.addEventListener('scroll', wake, { signal, passive: true });
  window.addEventListener('resize', layout, { signal });
  document.addEventListener('visibilitychange', wake, { signal });

  const film = createFilm(find<HTMLCanvasElement>('film'), done => {
    el.loading.style.transform = `scaleX(${done})`;
    if (done === 1) el.loading.style.opacity = '0';
    wake();
  });
  layout();
  current = target();
  // The dot sits on a letter, so measure again once the real fonts are in.
  void document.fonts.ready.then(() => { if (!signal.aborted) layout(); });

  return () => {
    listeners.abort();
    cancelAnimationFrame(frame);
    film.stop();
  };
}
