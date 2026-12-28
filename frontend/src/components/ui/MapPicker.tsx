import React, { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../../lib/i18n';
import { MapContainer, Marker, useMapEvents, useMap } from 'react-leaflet';
import { LatLng, type Map as LeafletMap } from 'leaflet';
import { Crosshair, Loader, Search } from 'lucide-react';
import { useGeolocation } from '../../hooks/useGeolocation';
import { formatCoordinates } from '../../utils/location';
import { apiFetch } from '../../lib/api';
import { BaseMap } from '../map/BaseMap';
import { placePin } from '../map/pins';
import { CITY_CENTER } from '../../lib/city';
import { reverseGeocode } from '../../utils/location';

export interface LocationData {
  latitude: number;
  longitude: number;
  address?: string;
}

export interface MapPickerProps {
  value?: LocationData;
  onChange: (location: LocationData) => void;
}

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
    // An unchanged position does not re-run the effect below, so put the pin back here.
    if (gpsLat !== null && gpsLng !== null) handleLocationUpdate(gpsLat, gpsLng);
    requestLocation();
  }, [gpsLat, gpsLng, handleLocationUpdate, requestLocation]);

  // Runs only when asked (button or Enter), never while typing.
  const search = async () => {
    const q = query.trim();
    if (q.length < 3) {
      setSearchError(t('Type at least 3 letters.'));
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
      setSearchError(t('Search is not available right now. You can still pick the spot on the map.'));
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
            aria-label={t('Search for an address or landmark')}
            placeholder={t('Search an address or landmark, e.g. Kharghar station')}
            className="field min-w-0 flex-1"
          />
          <button
            type="button"
            onClick={search}
            disabled={searching}
            className="btn bg-card"
          >
            {searching ? <Loader className="animate-spin" size={18} /> : <Search size={18} aria-hidden="true" />}
            {t('Search')}
          </button>
        </div>
        <div role="status" aria-live="polite" className="text-sm text-muted">
          {searchError}
          {found && found.results.length === 0 && t('No place found. Try a nearby landmark, or pick the spot on the map.')}
          {found && found.source === 'local' && found.results.length > 0 && t('Full search is unavailable. These are approximate area centres; drag the pin to the exact spot.')}
        </div>
        {found && found.results.length > 0 && (
          <ul aria-label="Search results" className="panel max-h-48 divide-y divide-line overflow-y-auto scrollbar-thin">
            {found.results.map(place => (
              <li key={`${place.latitude},${place.longitude},${place.label}`}>
                <button type="button" onClick={() => choose(place)} className="w-full px-4 py-2.5 text-left hover:bg-sage/20 focus-visible:bg-sage/20">
                  {place.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="relative isolate h-[440px] overflow-hidden rounded-[28px]">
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
              icon={placePin}
              title={t('Chosen spot. Drag to adjust')}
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
          className="btn btn-sm absolute right-2.5 top-2.5 z-[1000] border-card bg-card shadow-float"
        >
          {gpsLoading ? <Loader className="animate-spin" size={16} /> : <Crosshair size={16} aria-hidden="true" />} {t('Use my location')}
        </button>
      </div>

      <button
        type="button"
        onClick={() => {
          const centre = mapRef.current?.getCenter();
          if (centre) handleLocationUpdate(centre.lat, centre.lng);
        }}
        className="link text-sm"
      >
        {t('Put the pin at the middle of the map')}
      </button>

      <div role="status" aria-live="polite">
        {value ? (
          <>
            <p className="font-semibold">{resolvingAddress ? t('Looking up the address…') : (value.address || formatCoordinates(lat, lng))}</p>
            {value.address && <p className="text-sm text-muted">{formatCoordinates(lat, lng)}</p>}
          </>
        ) : (
          <p className="text-muted">{t('Search, click the map or use your location. With a keyboard, move the map with the arrow keys and use the button above.')}</p>
        )}
        {gpsError && <p className="w-fit marked">{gpsError}</p>}
      </div>
    </div>
  );
};
