import { apiFetch } from '../lib/api';

/** Readable address for a point, or null when none can be found. */
export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  try {
    const res = await apiFetch(`/api/geocode/reverse?latitude=${lat}&longitude=${lng}`);
    return res.ok ? (await res.json()).address : null;
  } catch {
    return null;
  }
}

export function formatCoordinates(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(6)}° ${latDir}, ${Math.abs(lng).toFixed(6)}° ${lngDir}`;
}
