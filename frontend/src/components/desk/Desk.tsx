/** Puts the 3D desk behind the resident pages. It stays while the pages change, so the camera can travel. */
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { getMotion, setMotion } from '../../lib/preferences';
import { t } from '../../lib/i18n';
import { CARD_H, CARD_W, loadFonts } from './paper';
import type { PlaceName } from './places';
import type { Card } from './things';
import type { World } from './world';
import './desk.css';

const PAGES: [path: string, place: PlaceName][] = [
  ['/citizen', 'home'],
  ['/citizen/dashboard', 'home'],
  ['/auth/citizen-login', 'signin'],
  ['/citizen/report', 'write'],
  ['/citizen/postcards', 'row'],
  ['/citizen/report/:id', 'reply'],
];

export const placeOf = (pathname: string): PlaceName | null => PAGES.find(([path]) => matchPath(path, pathname))?.[1] ?? null;

interface DeskState {
  /** Null until it is ready, and for good on a computer without 3D. */
  world: World | null;
  /** No 3D here: pages show the same cards as pictures. */
  flat: boolean;
  moving: boolean;
  setMoving: (on: boolean) => void;
}

const DeskContext = createContext<DeskState>({ world: null, flat: false, moving: false, setMoving: () => {} });
export const useDesk = () => useContext(DeskContext);

export const DeskHost: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  const onDesk = placeOf(pathname) !== null;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [world, setWorld] = useState<World | null>(null);
  const [flat, setFlat] = useState(false);
  const [moving, setMovingState] = useState(getMotion);
  const asked = useRef(false);

  useEffect(() => {
    if (!onDesk || asked.current) return;
    asked.current = true;
    Promise.all([import('./world'), loadFonts()])
      .then(([{ World }]) => setWorld(new World(canvas.current!)))
      .catch(() => setFlat(true));
  }, [onDesk]);

  useEffect(() => {
    if (!world) return;
    world.motion = moving;
    world.wake();
  }, [world, moving]);

  useEffect(() => {
    if (!world || !onDesk) return;
    world.start();
    return () => world.stop();
  }, [world, onDesk]);

  useEffect(() => {
    if (!onDesk) return;
    const root = document.documentElement;
    root.classList.add('on-desk');
    root.classList.toggle('full-motion', moving);
    return () => root.classList.remove('on-desk', 'full-motion');
  }, [onDesk, moving]);

  const setMoving = (on: boolean) => {
    setMotion(on);
    setMovingState(on);
  };

  return (
    <DeskContext.Provider value={{ world, flat, moving, setMoving }}>
      <canvas ref={canvas} aria-hidden="true" className="desk-canvas" data-on={onDesk && !!world} />
      {children}
    </DeskContext.Provider>
  );
};

export const MotionButton: React.FC = () => {
  const { flat, moving, setMoving } = useDesk();
  if (flat) return null;
  return <button type="button" className="desk-link" aria-pressed={moving} onClick={() => setMoving(!moving)}>{moving ? t('Turn motion off') : t('Turn motion on')}</button>;
};

/** Bends a sheet of 1800 by 1200 to four corners on the screen. */
function bendTo(corners: [number, number][]): string {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = corners;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const k = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / k;
  const h = (dx1 * dy3 - dx3 * dy1) / k;
  return `matrix3d(${[
    (x1 - x0 + g * x1) / CARD_W, (y1 - y0 + g * y1) / CARD_W, 0, g / CARD_W,
    (x3 - x0 + h * x3) / CARD_H, (y3 - y0 + h * y3) / CARD_H, 0, h / CARD_H,
    0, 0, 1, 0, x0, y0, 0, 1,
  ].join()})`;
}

/** Real fields that lie on a card and follow it. Without 3D the card itself is drawn below them. */
export const OnCard: React.FC<{ card: Card | null; hidden?: boolean; paper: () => HTMLCanvasElement; children: React.ReactNode }> = ({ card, hidden, paper, children }) => {
  const { world, flat } = useDesk();
  const layer = useRef<HTMLDivElement>(null);
  const [, redraw] = useState(0);

  useEffect(() => {
    if (!world || !card) return;
    const line = () => {
      card.updateWorldMatrix(true, false);
      if (layer.current) layer.current.style.transform = bendTo(card.corners().map(p => world.screen(p)));
    };
    world.aimed.add(line);
    world.wake();
    return () => { world.aimed.delete(line); };
  }, [world, card]);

  useEffect(() => {
    if (!flat) return;
    const fit = () => redraw(n => n + 1);
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [flat]);

  const scale = Math.min((window.innerWidth * (window.innerWidth > window.innerHeight ? 0.52 : 0.92)) / CARD_W, (window.innerHeight * 0.66) / CARD_H);
  const place: React.CSSProperties = flat
    ? { transform: `translate(${window.innerWidth - CARD_W * scale - window.innerWidth * 0.04}px, ${window.innerHeight - CARD_H * scale - window.innerHeight * 0.14}px) scale(${scale})` }
    : {};
  return (
    <div ref={layer} className="desk-oncard" data-on={!hidden && (flat || !!card)} style={place}>
      {flat && <Drawing draw={paper} className="absolute inset-0 h-full w-full" />}
      {children}
    </div>
  );
};

/** A card as a picture, for computers without 3D. */
export const Drawing: React.FC<{ draw: () => HTMLCanvasElement; className?: string }> = ({ draw, className }) => {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const canvas = draw();
    canvas.style.cssText = 'display:block;width:100%;height:auto';
    box.current?.replaceChildren(canvas);
  }, [draw]);
  return <div ref={box} aria-hidden="true" className={className} />;
};
