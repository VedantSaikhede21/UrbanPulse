import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { latLng } from 'leaflet';
import { apiFetch } from '../../lib/api';
import { CITY_CENTER } from '../../lib/city';
import { isOpenStatus, statusLabel } from '../../lib/ticketStatus';
import { StatusMark } from '../../components/ui/StatusBadge';

/** A report from the public feed, as returned by /api/tickets/near. */
interface NearbyReport {
  id: string;
  category: string;
  status: string;
  latitude: number;
  longitude: number;
  created_at?: string | null;
}

const NEARBY_RADIUS_M = 1500;

/** Other people's reports around the resident's latest one, or a chosen spot. */
export function NearbyReports({ latest, ownIds }: { latest: [number, number] | null; ownIds: Set<string> }) {
  const [here, setHere] = useState<[number, number] | null>(null);
  const [reports, setReports] = useState<NearbyReport[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [locationNote, setLocationNote] = useState('');
  const [attempt, setAttempt] = useState(0);
  const lat = here?.[0] ?? latest?.[0] ?? CITY_CENTER.lat;
  const lng = here?.[1] ?? latest?.[1] ?? CITY_CENTER.lng;
  const around = here ? 'your current location' : latest ? 'your latest report' : 'the city centre';

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    apiFetch(`/api/tickets/near?latitude=${lat}&longitude=${lng}&radius_meters=${NEARBY_RADIUS_M}`)
      .then(res => {
        if (!res.ok) throw new Error('nearby');
        return res.json();
      })
      .then((data: NearbyReport[]) => { if (!cancelled) setReports(data); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [lat, lng, attempt]);

  const locate = () => {
    setLocationNote('Finding you…');
    if (!navigator.geolocation) {
      setLocationNote('This browser cannot share a location.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      pos => { setHere([pos.coords.latitude, pos.coords.longitude]); setLocationNote(''); },
      () => setLocationNote('Location was not shared.'),
      { timeout: 10000 }
    );
  };

  const others = (reports ?? [])
    .filter(r => !ownIds.has(r.id) && isOpenStatus(r.status))
    .map(r => ({ ...r, distance: latLng(lat, lng).distanceTo([r.latitude, r.longitude]) }))
    .sort((a, b) => a.distance - b.distance);

  return (
    <section aria-label="Open reports nearby">
      <h2 className="text-[1.5rem]">Open nearby</h2>
      <p className="mt-1.5 text-sm text-muted" role="status">
        Within 1.5 km of {around}. {locationNote}{' '}
        {!here && <button type="button" onClick={locate} className="link text-ink">Use my location</button>}
      </p>
      {failed ? (
        <p className="mt-3 text-muted">
          Could not load nearby reports.{' '}
          <button type="button" onClick={() => setAttempt(n => n + 1)} className="link text-ink">Try again</button>
        </p>
      ) : reports === null ? (
        <div className="skeleton mt-4 h-28" role="status" aria-label="Loading nearby reports" />
      ) : others.length === 0 ? (
        <p className="mt-3 text-muted">No other open reports here.</p>
      ) : (
        <>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {others.slice(0, 5).map(r => (
              <li key={r.id} className="flex items-center gap-3 py-2.5">
                <StatusMark status={r.status} />
                <span className="min-w-0 flex-1 truncate">{r.category}<span className="sr-only">, {statusLabel(r.status)}</span></span>
                <span className="shrink-0 text-sm text-muted tnum">{Math.round(r.distance / 10) * 10} m away</span>
              </li>
            ))}
          </ul>
          <Link to="/public-map" className="link mt-3 inline-block text-sm">See all {others.length} on the city map</Link>
        </>
      )}
    </section>
  );
}
