import { useEffect, useRef, useState } from 'react';
import { TileLayer } from 'react-leaflet';
import L from 'leaflet';
import { apiFetch } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import { hasCartoBasemapKey, mapTileAttribution, mapTileUrl, satelliteAttribution, satelliteTileUrl } from '../../lib/mapTiles';

type View = 'street' | 'satellite';
const STORAGE_KEY = 'urbanpulse-map-view';
const DARK_FILTER = '[filter:invert(1)_hue-rotate(180deg)_brightness(0.78)_contrast(1.12)_saturate(0.65)]';

function storedView(): View | null {
  const v = localStorage.getItem(STORAGE_KEY);
  return v === 'street' || v === 'satellite' ? v : null;
}

/**
 * Basemap with a street/satellite switch and a notice when tiles fail.
 * Use inside a MapContainer in place of a TileLayer. The first choice comes from
 * the signed-in user's `default_map` preference.
 */
export function BaseMap() {
  const [view, setView] = useState<View>(() => storedView() ?? 'street');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const controls = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Without this a click on the switch also lands on the map underneath.
    if (controls.current) {
      L.DomEvent.disableClickPropagation(controls.current);
      L.DomEvent.disableScrollPropagation(controls.current);
    }
    if (storedView()) return;
    let cancelled = false;
    supabase.auth.getSession()
      .then(({ data }) => (data.session ? apiFetch('/api/me/preferences') : null))
      .then(res => (res?.ok ? res.json() : null))
      .then(prefs => {
        if (!cancelled && prefs?.default_map === 'satellite' && !storedView()) setView('satellite');
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const choose = (v: View) => {
    localStorage.setItem(STORAGE_KEY, v);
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
        className={street && !hasCartoBasemapKey ? DARK_FILTER : ''}
        eventHandlers={{ tileerror: () => setFailed(true), tileload: () => setFailed(false) }}
      />
      <div ref={controls} className="absolute left-12 top-2.5 z-[1000] flex max-w-[calc(100%-7rem)] flex-wrap items-center gap-2">
        <div role="group" aria-label="Map view" className="flex overflow-hidden rounded border border-border-default bg-surface-card">
          {(['street', 'satellite'] as const).map(v => (
            <button
              key={v}
              type="button"
              onClick={() => choose(v)}
              aria-pressed={view === v}
              className={`px-2.5 py-1 text-[11px] font-semibold capitalize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-lime ${
                view === v ? 'bg-brand-lime text-background' : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
        {failed && (
          <div role="status" className="flex items-center gap-2 rounded border border-status-progress/40 bg-surface-card px-2.5 py-1 text-[11px] text-status-progress">
            Map background could not load. Pins are still in the right place.
            <button type="button" className="underline" onClick={() => { setFailed(false); setAttempt(a => a + 1); }}>
              Retry
            </button>
          </div>
        )}
      </div>
    </>
  );
}
