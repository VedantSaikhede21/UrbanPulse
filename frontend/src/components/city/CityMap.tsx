import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import { getDefaultMap, getMotion, setDefaultMap } from '../../lib/preferences';
import { CITY, CityEngine, TOWN, loadCity, type Building, type CityReport } from './engine';
import { t } from '../../lib/i18n';
import { satelliteAttribution } from '../../lib/mapTiles';
import { CREDITS } from './style';
import { isDark } from './light';
import { BuildingCard } from './BuildingCard';
import { Compass, Scale } from './Instruments';

export interface CityMapItem extends CityReport {
  category: string;
  status: string;
  popup: ReactNode;
}

interface Props {
  items: CityMapItem[];
  heat: boolean;
  moving: boolean;
  /** The line under the title. */
  lead: ReactNode;
  /** Choices for the bottom line, before the map's own. */
  filters: ReactNode;
  /** Switches that belong next to "Satellite". */
  switches: ReactNode;
  /** How many open reports are close to a spot. */
  openNear: (lat: number, lng: number) => number;
  /** Staff cannot send reports. */
  canReport: boolean;
  /** This computer cannot draw the map. */
  onFail: () => void;
}

/** The city in 3D over the whole window, with a card on a stem for every report. */
export default function CityMap({ items, heat, moving, lead, filters, switches, openNear, canReport, onFail }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<CityEngine | null>(null);
  const [drawn, setDrawn] = useState(false);
  const [round, setRound] = useState(0);
  const [place, setPlace] = useState({ title: 'Kharghar', note: '' });
  const [chosen, setChosen] = useState<string[]>([]);
  const [building, setBuilding] = useState<Building | null>(null);
  const [photo, setPhoto] = useState(() => getDefaultMap() === 'satellite');
  const [dark, setDark] = useState(isDark);
  const [photoTrouble, setPhotoTrouble] = useState(false);
  const [full, setFull] = useState(false);
  /** In the full map the buttons leave when the mouse rests. */
  const [resting, setResting] = useState(false);
  const seen = useRef(new Set<string>());
  const fail = useRef(onFail);
  fail.current = onFail;

  useEffect(() => {
    let gone = false;
    let made: CityEngine | null = null;
    loadCity().then(data => {
      if (gone) return;
      made = new CityEngine(box.current!, data, {
        onChoose: ids => { setChosen(ids); setBuilding(null); },
        onBuilding: setBuilding,
        onPlace: (title, note) => setPlace(p => (p.title === title && p.note === note ? p : { title, note })),
        onPhotoTrouble: setPhotoTrouble,
        onLost: () => setRound(r => r + 1),
      }, isDark());
      made.map.once('load', () => {
        if (getMotion()) made?.open();
        setDrawn(true);
      });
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
  // The sun can set while someone is looking. A satellite picture is always a day picture.
  useEffect(() => {
    const id = setInterval(() => setDark(isDark()), 60000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => { engine?.setDark(dark && !photo); }, [engine, dark, photo]);
  useEffect(() => { engine?.setHeat(heat); }, [engine, heat]);
  useEffect(() => { engine?.setPhoto(photo); }, [engine, photo]);
  useEffect(() => { engine?.setReports(items); }, [engine, items]);
  useEffect(() => { engine?.setChosen(chosen); }, [engine, chosen]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setChosen([]); setBuilding(null); setFull(false); } };
    const change = () => setFull(!!document.fullscreenElement);
    document.addEventListener('keydown', key);
    document.addEventListener('fullscreenchange', change);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('fullscreenchange', change);
    };
  }, []);

  useEffect(() => {
    engine?.setBare(full);
    if (!full) return;
    let id = 0;
    const wake = () => { setResting(false); clearTimeout(id); id = window.setTimeout(() => setResting(true), 3000); };
    wake();
    const signals = ['pointermove', 'pointerdown', 'keydown'];
    for (const s of signals) document.addEventListener(s, wake);
    document.body.style.overflow = 'hidden';
    return () => {
      clearTimeout(id);
      setResting(false);
      for (const s of signals) document.removeEventListener(s, wake);
      document.body.style.overflow = '';
    };
  }, [engine, full]);

  /** Each press goes to the closest one not seen yet. */
  const next = useCallback(async () => {
    if (!items.some(i => !seen.current.has(i.id))) seen.current.clear();
    const item = engine!.closest(items.filter(i => !seen.current.has(i.id)));
    if (!item) return;
    seen.current.add(item.id);
    setChosen([]);
    setBuilding(null);
    if (await engine!.visit(item)) setChosen([item.id]);
  }, [engine, items]);

  const open = items.filter(i => chosen.includes(i.id));
  const go = (to: typeof CITY) => { setChosen([]); setBuilding(null); engine?.fly(to); };
  const wide = place.title === 'Navi Mumbai';
  const toggleFull = () => {
    setChosen([]);
    setBuilding(null);
    if (full) { setFull(false); if (document.fullscreenElement) void document.exitFullscreen(); return; }
    setFull(true);
    // Where the browser refuses, the map still covers the page.
    box.current?.closest('.city')?.requestFullscreen?.().catch(() => { /* stays in the window */ });
  };
  const fullWords = full ? t('Leave the full map') : t('Open the full map');

  return (
    <div className={full ? 'city-full' : 'contents'}>
      <div ref={box} className={`city-map ${drawn ? 'on' : ''}`} />
      <div aria-hidden="true" className="city-shade" />
      <div className="city-say">
        <h1>{t('{place}, right now', { place: place.title })}</h1>
        <p>{lead}</p>
        <div className="city-acts">
          <button type="button" className="city-main" disabled={!drawn || items.length === 0} onClick={next}>{t('Next problem')}</button>
          <button type="button" disabled={!drawn} onClick={toggleFull}>{fullWords}</button>
        </div>
        <p role="status" className="city-note">{drawn ? place.note && t(place.note) : t('Drawing the city')}</p>
      </div>

      {open.length > 0 && (
        <section className="city-card" aria-live="polite" aria-label={t('Chosen report')}>
          <button type="button" aria-label={t('Close')} onClick={() => setChosen([])}>×</button>
          <ul className="space-y-6">{open.map(i => <li key={i.id}>{i.popup}</li>)}</ul>
        </section>
      )}

      {photo && photoTrouble && <p role="status" className="city-trouble">{t('The satellite picture could not load. The marks are still in the right place.')}</p>}
      {engine && drawn && building && <BuildingCard key={building.at.join()} engine={engine} building={building} open={openNear(building.lat, building.lng)} canReport={canReport} onClose={() => setBuilding(null)} />}
      {engine && drawn && <Scale engine={engine} />}
      <div className={`city-tools ${full && resting ? 'resting' : ''}`}>
        {engine && drawn && <Compass engine={engine} />}
        <button type="button" aria-label={fullWords} title={fullWords} disabled={!drawn} onClick={toggleFull}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={full ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} /></svg>
        </button>
        <button type="button" aria-label={wide ? t('Fly into Kharghar') : t('Whole city')} title={wide ? t('Fly into Kharghar') : t('Whole city')} disabled={!drawn} onClick={() => go(wide ? TOWN : CITY)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={wide ? 'M12 3v13M6 11l6 6 6-6M4 21h16' : 'M12 21V8M6 13l6-6 6 6M4 3h16'} /></svg>
        </button>
        <button type="button" aria-label={t('Zoom in')} disabled={!drawn} onClick={() => engine?.zoomBy(.8)}>+</button>
        <button type="button" aria-label={t('Zoom out')} disabled={!drawn} onClick={() => engine?.zoomBy(-.8)}>&minus;</button>
        <button type="button" aria-label={t('Turn the view')} title={t('Turn the view')} disabled={!drawn} onClick={() => engine?.turn()}>&#8635;</button>
      </div>
      <div className="city-foot">
        {filters}
        <span className="city-end">
          {switches}
          <button type="button" aria-pressed={photo} onClick={() => { setDefaultMap(photo ? 'street' : 'satellite'); setPhotoTrouble(false); setPhoto(!photo); }}>{t('Satellite')}</button>
        </span>
      </div>
      <p className="city-credits">{CREDITS}{photo && <>, <span dangerouslySetInnerHTML={{ __html: satelliteAttribution }} /></>}</p>
    </div>
  );
}
