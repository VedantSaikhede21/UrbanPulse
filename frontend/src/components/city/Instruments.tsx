import { useEffect, useRef, useState } from 'react';
import { t } from '../../lib/i18n';
import type { CityEngine } from './engine';

/** Which way north is. A press turns the map to it. */
export function Compass({ engine }: { engine: CityEngine }) {
  const needle = useRef<SVGGElement>(null);
  useEffect(() => {
    const { map } = engine, turn = () => needle.current?.setAttribute('transform', `rotate(${-map.getBearing()} 17 31)`);
    turn();
    map.on('rotate', turn);
    return () => { map.off('rotate', turn); };
  }, [engine]);
  return (
    <button type="button" className="city-compass" aria-label={t('Turn the map to the north')} title={t('Turn the map to the north')} onClick={() => engine.north()}>
      <svg viewBox="0 0 34 50" aria-hidden="true">
        <text x="17" y="11" textAnchor="middle" fontSize="13" fontWeight="600">N</text>
        <g ref={needle}><path d="M17 15l6 16-6-3-6 3z" fill="#f2709c" /><path d="M17 47l6-16-6 3-6-3z" fill="#0b5a3c" /></g>
      </svg>
    </button>
  );
}

const STEPS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];

/** How long a stretch of ground is, in the middle of the map. */
export function Scale({ engine }: { engine: CityEngine }) {
  const { map } = engine;
  const measure = () => 40075016.7 * Math.cos(map.getCenter().lat * Math.PI / 180) / (512 * 2 ** map.getZoom());
  const [perPixel, setPerPixel] = useState(measure);
  useEffect(() => {
    const change = () => setPerPixel(measure());
    map.on('zoom', change);
    return () => { map.off('zoom', change); };
  });
  const long = STEPS.filter(s => s / perPixel <= 150).pop() ?? STEPS[0];
  return <div aria-hidden="true" className="city-scale tnum" style={{ width: long / perPixel }}>{long < 1000 ? `${long} m` : `${long / 1000} km`}</div>;
}
