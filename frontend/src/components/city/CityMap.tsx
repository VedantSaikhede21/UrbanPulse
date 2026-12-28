import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import './city.css';
import { getDefaultMap, setDefaultMap } from '../../lib/preferences';
import { CITY, CityEngine, TOWN, loadCity, type CityReport } from './engine';
import { t } from '../../lib/i18n';
import { iconFor, kindName } from './kinds';

export interface CityMapItem extends Omit<CityReport, 'icon'> {
  category: string;
  status: string;
  popup: ReactNode;
}

interface Props {
  items: CityMapItem[];
  heat: boolean;
  moving: boolean;
  /** This computer cannot draw the map. */
  onFail: () => void;
}

/** The city map in 3D, with every report on it. */
export default function CityMap({ items, heat, moving, onFail }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<CityEngine | null>(null);
  const [drawn, setDrawn] = useState(false);
  const [round, setRound] = useState(0);
  const [place, setPlace] = useState({ title: 'Navi Mumbai', note: 'Zoom in to see the streets' });
  const [chosen, setChosen] = useState<string[]>([]);
  const [photo, setPhoto] = useState(() => getDefaultMap() === 'satellite');
  const [photoTrouble, setPhotoTrouble] = useState(false);
  const [full, setFull] = useState(false);
  const turnTaken = useRef<Record<string, number>>({});
  const fail = useRef(onFail);
  fail.current = onFail;

  useEffect(() => {
    let gone = false;
    let made: CityEngine | null = null;
    loadCity().then(data => {
      if (gone) return;
      made = new CityEngine(box.current!, data, {
        onChoose: setChosen,
        onPlace: (title, note) => setPlace(p => (p.title === title && p.note === note ? p : { title, note })),
        onPhotoTrouble: setPhotoTrouble,
        onLost: () => setRound(r => r + 1),
      });
      made.map.once('load', () => setDrawn(true));
      setEngine(made);
    }).catch(e => {
      console.error(e);
      if (!gone) fail.current();
    });
    return () => {
      gone = true;
      made?.destroy();
      setEngine(null);
      setDrawn(false);
    };
  }, [round]);

  useEffect(() => { engine?.setMoving(moving); }, [engine, moving]);
  useEffect(() => { engine?.setHeat(heat); }, [engine, heat]);
  useEffect(() => { engine?.setPhoto(photo); }, [engine, photo]);
  useEffect(() => { engine?.setReports(items.map(i => ({ ...i, icon: iconFor(i.category) }))); }, [engine, items]);
  useEffect(() => { engine?.setChosen(chosen); }, [engine, chosen]);

  useEffect(() => {
    const change = () => setFull(document.fullscreenElement === frame.current && !!frame.current);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setChosen([]); };
    document.addEventListener('fullscreenchange', change);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('fullscreenchange', change);
      document.removeEventListener('keydown', key);
    };
  }, []);

  /** Each press goes to the next report of that type. */
  const next = useCallback(async (category: string) => {
    const all = items.filter(i => i.category === category), n = turnTaken.current[category] ?? 0;
    turnTaken.current[category] = n + 1;
    const item = all[n % all.length];
    setChosen([]);
    if (await engine!.visit({ ...item, icon: '' })) setChosen([item.id]);
  }, [engine, items]);

  const kinds = Object.entries(items.reduce<Record<string, number>>((n, i) => ({ ...n, [i.category]: (n[i.category] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const open = items.filter(i => chosen.includes(i.id));
  const go = (to: typeof CITY) => { setChosen([]); engine?.fly(to); };

  return (
    <div ref={frame} className="city">
      <div ref={box} className={`city-map ${drawn ? 'on' : ''}`} />
      {!drawn && <p role="status" className="city-wait">{t(t('Drawing the city'))}</p>}
      {drawn && engine && (
        <>
          <div className="city-box city-where"><strong>{place.title}</strong><span>{t(place.note)}</span></div>
          {kinds.length > 0 && (
            <div role="group" aria-label={t(t('Go to the next report of a type'))} className="city-box city-kinds">
              {kinds.map(([category, count]) => (
                <button key={category} type="button" title={t(t('Go to the next one'))} onClick={() => next(category)}>
                  <img src={iconFor(category)} alt="" /><span>{kindName(category)}</span><b>{count}</b>
                </button>
              ))}
            </div>
          )}
          {open.length > 0 && (
            <section className="city-box city-card" aria-live="polite" aria-label={t(t('Chosen report'))}>
              <button type="button" aria-label={t(t('Close'))} onClick={() => setChosen([])}>×</button>
              <ul className="space-y-4">{open.map(i => <li key={i.id}>{i.popup}</li>)}</ul>
            </section>
          )}
          <div className="city-box city-go">
            <button type="button" className="main" onClick={() => go(TOWN)}>{t(t('Fly into Kharghar'))}</button>
            <button type="button" onClick={() => go(CITY)}>{t(t('Whole city'))}</button>
            <button type="button" aria-pressed={photo} onClick={() => { setDefaultMap(photo ? 'street' : 'satellite'); setPhotoTrouble(false); setPhoto(!photo); }}>{t(t('Satellite'))}</button>
          </div>
          {photo && photoTrouble && <p role="status" className="city-box city-trouble">{t(t('The satellite picture could not load. The marks are still in the right place.'))}</p>}
          <div className="city-box city-tools">
            <button type="button" aria-label={full ? t('Leave full screen') : t('Full screen')} title={full ? t('Leave full screen') : t('Full screen')} onClick={() => (full ? document.exitFullscreen() : frame.current?.requestFullscreen?.())}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={full ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} /></svg>
            </button>
            <button type="button" aria-label={t(t('Zoom in'))} onClick={() => engine.zoomBy(.8)}>+</button>
            <button type="button" aria-label={t(t('Zoom out'))} onClick={() => engine.zoomBy(-.8)}>&minus;</button>
            <button type="button" aria-label={t(t('Turn the view'))} title={t(t('Turn the view'))} onClick={() => engine.turn()}>&#8635;</button>
          </div>
        </>
      )}
    </div>
  );
}
