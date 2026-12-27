/**
 * The signed-in user's settings. The map style is mirrored in localStorage so
 * maps can read it synchronously and signed-out visitors can still set it.
 */
import { apiFetch } from './api';
import { mapTileAttribution, mapTileClassName, mapTileUrl } from './mapTiles';

export type MapStyle = 'street' | 'satellite';

export interface Preferences {
  notify_status: boolean;
  notify_escalation: boolean;
  default_map: MapStyle;
}

export const MAP_STYLE_KEY = 'urbanpulse.default_map';

export function getDefaultMap(): MapStyle {
  try {
    return localStorage.getItem(MAP_STYLE_KEY) === 'satellite' ? 'satellite' : 'street';
  } catch {
    return 'street';
  }
}

export function setDefaultMap(style: MapStyle): void {
  try {
    localStorage.setItem(MAP_STYLE_KEY, style);
  } catch {
    // Private browsing with storage blocked: the choice lasts for this page only.
  }
}

/** Props for a react-leaflet <TileLayer>, plus the class for the map container. */
export function mapLayer(style: MapStyle) {
  return style === 'satellite'
    ? {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics',
        className: '',
      }
    : { url: mapTileUrl, attribution: mapTileAttribution, className: mapTileClassName };
}

async function preferencesRequest(init?: RequestInit): Promise<Preferences> {
  const res = await apiFetch('/api/me/preferences', init);
  if (!res.ok) throw new Error(`Could not reach your settings (${res.status})`);
  const prefs: Preferences = await res.json();
  setDefaultMap(prefs.default_map);
  return prefs;
}

export const fetchPreferences = () => preferencesRequest();

export const savePreferences = (prefs: Preferences) =>
  preferencesRequest({ method: 'PUT', body: JSON.stringify(prefs) });
