import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LocateFixed } from 'lucide-react';
import { latLng } from 'leaflet';
import { apiFetch, lastAnswer } from '../../lib/api';
import { CITY_CENTER } from '../../lib/city';
import { t } from '../../lib/i18n';
import { isOpenStatus, statusLabel } from '../../lib/ticketStatus';
import type { PublicTicket } from '../../lib/types';
import { JoinButton, supportWords } from './JoinButton';
import { reportName } from './cards';
import { kindName } from './kinds';

const RADIUS_M = 1500;

export type Near = PublicTicket & { distance: number };

export const nearPath = (lat: number, lng: number, radius: number): string =>
  `/api/tickets/near?latitude=${lat}&longitude=${lng}&radius_meters=${radius}`;

/** Open reports by other people around a place, closest first. */
export function openAround(all: PublicTicket[], lat: number, lng: number, ownIds: Set<string>): Near[] {
  return all
    .filter(r => !ownIds.has(r.id) && isOpenStatus(r.status))
    .map(r => ({ ...r, distance: latLng(lat, lng).distanceTo([r.latitude, r.longitude]) }))
    .sort((a, b) => a.distance - b.distance);
}

export const awayWords = (metres: number): string =>
  metres < 1000 ? t('{n} m away', { n: Math.round(metres / 10) * 10 }) : t('{n} km away', { n: (metres / 1000).toFixed(1) });

/** The reports around the resident's latest one, or a chosen spot. Waits until `ready`, when it is known if there is a latest one. */
export function useNear(latest: [number, number] | null, ownIds: Set<string>, ready: boolean) {
  const [here, setHere] = useState<[number, number] | null>(null);
  const [note, setNote] = useState('');
  const [attempt, setAttempt] = useState(0);
  const lat = here?.[0] ?? latest?.[0] ?? CITY_CENTER.lat;
  const lng = here?.[1] ?? latest?.[1] ?? CITY_CENTER.lng;
  const path = nearPath(lat, lng, RADIUS_M);
  const [all, setAll] = useState<PublicTicket[] | null>(() => lastAnswer(path) ?? null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    setFailed(false);
    apiFetch(path)
      .then(res => {
        if (!res.ok) throw new Error('nearby');
        return res.json();
      })
      .then((data: PublicTicket[]) => { if (!cancelled) setAll(data); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [path, attempt, ready]);

  const locate = () => {
    setNote(t('Finding you…'));
    if (!navigator.geolocation) {
      setNote(t('This browser cannot share a location.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      pos => { setHere([pos.coords.latitude, pos.coords.longitude]); setNote(''); },
      () => setNote(t('Location was not shared.')),
      { timeout: 10000 },
    );
  };

  const reports = useMemo(() => (ready && all ? openAround(all, lat, lng, ownIds) : null), [ready, all, lat, lng, ownIds]);
  return {
    reports, failed, note, located: !!here, locate,
    around: !ready ? '' : here ? t('Within 1.5 km of where you are.') : latest ? t('Within 1.5 km of your latest report.') : t('Within 1.5 km of the city centre.'),
    retry: () => setAttempt(n => n + 1),
    change: (next: PublicTicket) => setAll(rows => rows?.map(r => (r.id === next.id ? next : r)) ?? null),
  };
}

export const NearYou = ({ near, joinedIds, onJoin }: {
  near: ReturnType<typeof useNear>;
  joinedIds: Set<string>;
  onJoin: (ticket: PublicTicket, joined: boolean) => void;
}) => {
  const { reports, failed } = near;
  return (
    <section id="near" aria-label={t('Open near you')} className="scroll-mt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-[clamp(2.4rem,4.4vw,4.6rem)]">{t('Is one of these yours too?')}</h2>
          <p role="status" className="mt-3 text-muted">{near.around} {near.note}</p>
        </div>
        {!near.located && <button type="button" onClick={near.locate} className="btn"><LocateFixed size={20} aria-hidden="true" />{t('Use my location')}</button>}
      </div>
      {failed ? (
        <p className="mt-6 text-muted">{t('Could not load nearby reports.')} <button type="button" onClick={near.retry} className="link text-ink">{t('Try again')}</button></p>
      ) : reports === null ? (
        <div className="skeleton mt-6 h-28" role="status" aria-label={t('Loading nearby reports')} />
      ) : reports.length === 0 ? (
        <p className="mt-6 text-2xl">{t('No other open reports here. That is a good sign.')}</p>
      ) : (
        <>
          <ul className="mt-8 grid gap-x-16 border-t border-line lg:grid-cols-2">
            {reports.slice(0, 6).map(r => (
              <li key={r.id} className="flex min-w-0 items-center gap-6 border-b border-line py-5">
                <div className="min-w-0 flex-1">
                  <Link to={`/r/${r.id}`} className="block truncate text-[1.45rem] font-medium leading-tight underline-offset-4 hover:underline">{reportName(r)}</Link>
                  <p className="mt-1 text-muted">{[kindName(r.category), awayWords(r.distance), supportWords(r.support_count)].filter(Boolean).join(', ')}<span className="sr-only">, {statusLabel(r.status)}</span></p>
                </div>
                <JoinButton ticket={r} joined={joinedIds.has(r.id)} onChange={(next, joined) => { near.change(next); onJoin(next, joined); }} />
              </li>
            ))}
          </ul>
          {reports.length > 6 && <Link to="/public-map" className="link mt-6 inline-block font-semibold">{t('See all {n} on the map', { n: reports.length })}</Link>}
        </>
      )}
    </section>
  );
};
