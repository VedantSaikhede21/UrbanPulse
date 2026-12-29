import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch, lastAnswer } from '../../lib/api';
import { t } from '../../lib/i18n';
import { timeAgo } from '../../lib/time';
import type { PublicTicket, Ticket } from '../../lib/types';
import { JoinButton, supportWords } from './JoinButton';
import { awayWords, nearPath, openAround, type Near } from './NearYou';
import { Scene } from './Scene';

/** Close enough to be the same problem. */
const SAME_SPOT_M = 200;

/** Asked before a report is sent: has someone already told us about this one? Without a type, every open report close by counts. */
export const SameSpot = ({ category, latitude, longitude }: { category: string | null; latitude: number; longitude: number }) => {
  const navigate = useNavigate();
  const [found, setFound] = useState<Near[]>([]);

  useEffect(() => {
    let cancelled = false;
    setFound([]);
    const own = lastAnswer<Ticket[]>('/api/tickets') ?? apiFetch('/api/tickets').then(res => (res.ok ? res.json() : []));
    // The pin can still be moving, so wait until it rests.
    const timer = setTimeout(() => {
      Promise.all([apiFetch(nearPath(latitude, longitude, SAME_SPOT_M)).then(res => (res.ok ? res.json() : [])), own])
        .then(([near, mine]: [PublicTicket[], Ticket[]]) => {
          if (!cancelled) setFound(openAround(near.filter(r => !category || r.category === category), latitude, longitude, new Set(mine.map(m => m.id))).slice(0, 3));
        })
        .catch(() => { /* a help, not a gate: the report can be sent without it */ });
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [category, latitude, longitude]);

  if (found.length === 0) return null;
  return (
    <section aria-live="polite" aria-label={t('Is it one of these?')} className="rounded-[32px] bg-pink p-5">
      <h3 className="text-2xl">{t('Is it one of these?')}</h3>
      <p className="mt-1">{t('Someone told us already. Press Me too and it counts for more.')}</p>
      <ul className="mt-4 space-y-2.5">
        {found.map(r => (
          <li key={r.id} className="flex items-center gap-4 rounded-[24px] bg-white p-3">
            <Scene category={r.category} close className="h-16 w-16 shrink-0 rounded-[18px]" />
            <div className="min-w-0 flex-1 leading-snug">
              <Link to={`/r/${r.id}`} target="_blank" className="block truncate font-bold underline-offset-4 hover:underline">{r.description || t('No description was written.')}</Link>
              <p className="truncate text-sm text-muted">{[awayWords(r.distance), timeAgo(r.created_at), supportWords(r.support_count)].filter(Boolean).join(', ')}</p>
            </div>
            <JoinButton ticket={r} joined={false} onChange={() => navigate(`/r/${r.id}`)} className="btn btn-sm !bg-forest text-white" />
          </li>
        ))}
      </ul>
    </section>
  );
};
