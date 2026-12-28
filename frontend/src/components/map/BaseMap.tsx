import { useEffect, useRef, useState } from 'react';
import { t } from '../../lib/i18n';
import { TileLayer } from 'react-leaflet';
import L from 'leaflet';
import { mapTileAttribution, mapTileClassName, mapTileUrl, satelliteAttribution, satelliteTileUrl } from '../../lib/mapTiles';
import { getDefaultMap, setDefaultMap, type MapStyle } from '../../lib/preferences';

/**
 * Basemap with a street/satellite switch and a notice when tiles fail.
 * Use inside a MapContainer in place of a TileLayer. It opens in the
 * style saved in Settings; switching here changes it on this device.
 */
export function BaseMap() {
  const [view, setView] = useState<MapStyle>(getDefaultMap);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const controls = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Without this a click on the switch also lands on the map underneath.
    if (controls.current) {
      L.DomEvent.disableClickPropagation(controls.current);
      L.DomEvent.disableScrollPropagation(controls.current);
    }
  }, []);

  const choose = (v: MapStyle) => {
    setDefaultMap(v);
    setFailed(false);
    setView(v);
  };

  const street = view === 'street';
  return (
    <>
      <TileLayer
        key={`${view}-${attempt}`}
        url={street ? mapTileUrl : satelliteTileUrl}
        attribution={street ? mapTileAttribution : satelliteAttribution}
        className={street ? mapTileClassName : ''}
        eventHandlers={{ tileerror: () => setFailed(true), tileload: () => setFailed(false) }}
      />
      <div ref={controls} className="absolute left-16 top-2.5 z-[1000] flex max-w-[calc(100%-8rem)] flex-wrap items-center gap-2">
        <div role="group" aria-label="Map view" className="segmented shadow-float">
          {(['street', 'satellite'] as const).map(v => (
            <button key={v} type="button" onClick={() => choose(v)} aria-pressed={view === v}>
              {v === 'street' ? t('Street') : t('Satellite')}
            </button>
          ))}
        </div>
        {failed && (
          <div role="status" className="flex items-center gap-2 rounded-lg bg-card px-3 py-2 text-sm shadow-float">
            {t('Map background could not load. Pins are still in the right place.')}
            <button type="button" className="link font-semibold" onClick={() => { setFailed(false); setAttempt(a => a + 1); }}>
              {t('Retry')}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
