import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MapContainer, Marker, useMapEvents, useMap } from 'react-leaflet';
import { divIcon, LatLng, type Map as LeafletMap } from 'leaflet';
import { Crosshair, Loader, MapPin, Search } from 'lucide-react';
import { useGeolocation } from '../../hooks/useGeolocation';
import { formatCoordinates } from '../../utils/location';
import { apiFetch } from '../../lib/api';
import { BaseMap } from '../map/BaseMap';
import { CITY_CENTER } from '../../lib/city';

export interface LocationData {
  latitude: number;
  longitude: number;
  address?: string;
}

export interface MapPickerProps {
  value?: LocationData;
  onChange: (location: LocationData) => void;
}

const CUSTOM_MARKER = divIcon({
  className: 'custom-map-marker',
  html: `<div style="display:flex;align-items:center;justify-content:center;width:32px;height:32px;background:#C6F135;border:2px solid #161616;border-radius:50%;box-shadow:0 0 12px rgba(198,241,53,0.4);transform:translate(-50%,-100%);cursor:grab;"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="#0d0d0d" stroke="none"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/></svg></div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 32],
});

/**
 * The picker opened on Kurla West, Mumbai (19.076, 72.878) while the whole
 * product is scoped to Navi Mumbai — a citizen could (and would) pin a report
 * in the wrong city. Sourced from the shared constant so it can never drift.
 */
const DEFAULT_CENTER: [number, number] = [CITY_CENTER.lat, CITY_CENTER.lng];
const DEFAULT_ZOOM = 12;

interface Place {
  label: string;
  latitude: number;
  longitude: number;
}

async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  try {
    const res = await apiFetch(`/api/geocode/reverse?latitude=${lat}&longitude=${lng}`);
    return res.ok ? (await res.json()).address : null;
  } catch {
    return null;
  }
}

function ClickHandler({ onMapClick }: { onMapClick: (latlng: LatLng) => void }) {
  useMapEvents({
    click(e) {
      onMapClick(e.latlng);
    },
  });
  return null;
}

function FlyToLocation({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  const initial = useRef(true);

  useEffect(() => {
    if (initial.current) {
      initial.current = false;
      if (lat !== DEFAULT_CENTER[0] || lng !== DEFAULT_CENTER[1]) {
        map.setView([lat, lng], Math.max(map.getZoom(), 15));
      }
      return;
    }
    map.flyTo([lat, lng], Math.max(map.getZoom(), 15), { duration: 1 });
  }, [lat, lng, map]);

  return null;
}

export const MapPicker: React.FC<MapPickerProps> = ({ value, onChange }) => {
  const { latitude: gpsLat, longitude: gpsLng, loading: gpsLoading, error: gpsError, requestLocation } = useGeolocation();
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const debounceTimer = useRef<ReturnType<typeof setTimeout>>();
  const latestPoint = useRef('');
  const mapRef = useRef<LeafletMap>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [found, setFound] = useState<{ results: Place[]; source: string } | null>(null);
  const [searchError, setSearchError] = useState('');

  const lat = value?.latitude ?? DEFAULT_CENTER[0];
  const lng = value?.longitude ?? DEFAULT_CENTER[1];

  const resolveAddressAsync = useCallback(async (newLat: number, newLng: number) => {
    setResolvingAddress(true);
    const address = await reverseGeocode(newLat, newLng);
    // A slower answer for an earlier pin must not replace a newer one.
    if (latestPoint.current !== `${newLat},${newLng}`) return;
    setResolvingAddress(false);
    if (address) {
      onChange({ latitude: newLat, longitude: newLng, address });
    }
  }, [onChange]);

  const debouncedResolveAddress = useCallback((newLat: number, newLng: number) => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      resolveAddressAsync(newLat, newLng);
    }, 500);
  }, [resolveAddressAsync]);

  const handleLocationUpdate = useCallback((newLat: number, newLng: number) => {
    latestPoint.current = `${newLat},${newLng}`;
    onChange({ latitude: newLat, longitude: newLng });
    debouncedResolveAddress(newLat, newLng);
  }, [onChange, debouncedResolveAddress]);

  const handleMapClick = useCallback((latlng: LatLng) => {
    handleLocationUpdate(latlng.lat, latlng.lng);
  }, [handleLocationUpdate]);

  const handleGpsClick = useCallback(() => {
    requestLocation();
  }, [requestLocation]);

  // Runs only when asked (button or Enter), never while typing.
  const search = async () => {
    const q = query.trim();
    if (q.length < 3) {
      setSearchError('Type at least 3 letters.');
      return;
    }
    setSearching(true);
    setSearchError('');
    setFound(null);
    try {
      const res = await apiFetch(`/api/geocode/search?q=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error('search');
      setFound(await res.json());
    } catch {
      setSearchError('Search is not available right now. You can still pick the spot on the map.');
    } finally {
      setSearching(false);
    }
  };

  const choose = (place: Place) => {
    setFound(null);
    latestPoint.current = `${place.latitude},${place.longitude}`;
    setResolvingAddress(false);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    onChange({ latitude: place.latitude, longitude: place.longitude, address: place.label });
  };

  useEffect(() => {
    if (gpsLat !== null && gpsLng !== null) {
      handleLocationUpdate(gpsLat, gpsLng);
    }
  }, [gpsLat, gpsLng, handleLocationUpdate]);

  useEffect(() => {
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, []);

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <div role="search" className="flex gap-2">
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); search(); } }}
            aria-label="Search for an address or landmark"
            placeholder="Search an address or landmark, e.g. Kharghar station"
            className="h-10 min-w-0 flex-1 rounded border border-panel-border bg-panel-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime"
          />
          <button
            type="button"
            onClick={search}
            disabled={searching}
            className="inline-flex h-10 items-center gap-1.5 rounded border border-panel-border bg-panel-card px-3 text-xs font-semibold hover:border-brand-lime/40 disabled:opacity-50"
          >
            {searching ? <Loader className="animate-spin" size={14} /> : <Search size={14} aria-hidden="true" />}
            Search
          </button>
        </div>
        <div role="status" aria-live="polite" className="text-xs text-text-tertiary">
          {searchError}
          {found && found.results.length === 0 && 'No place found. Try a nearby landmark, or pick the spot on the map.'}
          {found && found.source === 'local' && found.results.length > 0 && 'Full search is unavailable. These are approximate area centres; drag the pin to the exact spot.'}
        </div>
        {found && found.results.length > 0 && (
          <ul aria-label="Search results" className="max-h-40 overflow-y-auto rounded border border-panel-border bg-panel-card">
            {found.results.map(place => (
              <li key={`${place.latitude},${place.longitude},${place.label}`}>
                <button type="button" onClick={() => choose(place)} className="w-full px-3 py-2 text-left text-xs hover:bg-panel-hover focus-visible:bg-panel-hover">
                  {place.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="h-64 sm:h-80 rounded overflow-hidden border border-panel-border relative">
        <MapContainer
          ref={mapRef}
          center={[lat, lng]}
          zoom={DEFAULT_ZOOM}
          className="w-full h-full"
        >
          <BaseMap />
          <ClickHandler onMapClick={handleMapClick} />
          <FlyToLocation lat={lat} lng={lng} />
          {value && (
            <Marker
              position={[lat, lng]}
              icon={CUSTOM_MARKER}
              title="Chosen spot. Drag to adjust"
              alt="Chosen spot"
              draggable
              eventHandlers={{
                dragend(e) {
                  const pos = e.target.getLatLng();
                  handleLocationUpdate(pos.lat, pos.lng);
                },
              }}
            />
          )}
        </MapContainer>

        <button
          type="button"
          onClick={handleGpsClick}
          disabled={gpsLoading}
          className="absolute top-3 right-3 z-[1000] bg-panel-card border border-panel-border hover:border-brand-lime/30 text-gray-300 hover:text-brand-lime rounded p-2 transition-colors disabled:opacity-50"
          title="Use current location"
          aria-label="Use current location"
        >
          {gpsLoading ? <Loader className="animate-spin" size={16} /> : <Crosshair size={16} />}
        </button>
      </div>

      <button
        type="button"
        onClick={() => {
          const centre = mapRef.current?.getCenter();
          if (centre) handleLocationUpdate(centre.lat, centre.lng);
        }}
        className="text-xs text-brand-lime underline"
      >
        Put the pin at the middle of the map
      </button>

      <div className="flex items-start gap-2 text-xs font-mono text-gray-400" role="status" aria-live="polite">
        <MapPin size={14} className="mt-0.5 shrink-0 text-brand-lime" />
        <div className="space-y-0.5 min-w-0">
          {value ? (
            <>
              <p className="text-foreground truncate">
                {resolvingAddress ? 'Resolving address...' : (value.address || formatCoordinates(lat, lng))}
              </p>
              <p className="text-[10px]">{formatCoordinates(lat, lng)}</p>
            </>
          ) : (
            <p>Search, click the map or use GPS to choose the spot. With a keyboard: move the map with the arrow keys, then use the middle-of-the-map button.</p>
          )}
          {gpsError && <p className="text-status-escalated text-[10px]">{gpsError}</p>}
        </div>
      </div>
    </div>
  );
};
