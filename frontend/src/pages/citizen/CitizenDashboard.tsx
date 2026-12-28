import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker } from 'react-leaflet';
import { latLngBounds } from 'leaflet';
import { ArrowRight, Search } from 'lucide-react';
import { AskFixed, needsAnswer } from '../../components/app/AskFixed';
import { NearYou, useNear } from '../../components/app/NearYou';
import { Scene } from '../../components/app/Scene';
import { Steps } from '../../components/app/Steps';
import { KINDS, kindName } from '../../components/app/kinds';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadError } from '../../components/ui/kit';
import { statusPin } from '../../components/map/pins';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiFetch, lastAnswer } from '../../lib/api';
import { t } from '../../lib/i18n';
import { mapTileAttribution, mapTileClassName, mapTileUrl } from '../../lib/mapTiles';
import { deadlineFlag, isOpenStatus, isOverdue, isResolvedStatus, statusDescription, statusLabel } from '../../lib/ticketStatus';
import { dueWords, lateWords, timeAgo } from '../../lib/time';
import type { PublicTicket, Ticket } from '../../lib/types';
import { avgUhs, uhsBand, type WardHealthRow } from '../../lib/uhs';

type ReportFilter = 'all' | 'open' | 'resolved';

/** How many reports are listed before the "show all" control. */
const REPORT_PAGE_SIZE = 9;

/** The open report to show large: work in progress first, then the nearest deadline. */
function nextUp(tickets: Ticket[]): Ticket | undefined {
  const rank = (x: Ticket) => (x.status === 'in_progress' ? 0 : x.status === 'assigned' ? 1 : 2);
  return tickets
    .filter(x => isOpenStatus(x.status) && !needsAnswer(x) && !x.is_duplicate)
    .sort((a, b) => rank(a) - rank(b) || (a.expected_resolution_at ?? '9').localeCompare(b.expected_resolution_at ?? '9'))[0];
}

const deadlineWords = (ticket: Ticket): string =>
  needsAnswer(ticket) ? t('Repaired. Please check.')
    : isResolvedStatus(ticket.status) ? (ticket.resident_verdict === 'fixed' ? t('Fixed, confirmed by you') : t('Fixed'))
    : !ticket.expected_resolution_at ? statusLabel(ticket.status)
    : isOverdue(ticket) ? lateWords(ticket.expected_resolution_at) : dueWords(ticket.expected_resolution_at);

/** Five moments on one street. The one pointed at grows and starts to move. */
const Kinds: React.FC = () => {
  const [at, setAt] = useState(0);
  return (
    <nav aria-label={t('What needs fixing?')} className="grid grid-cols-2 gap-3 md:flex md:gap-4">
      {KINDS.map((kind, i) => (
        <Link
          key={kind.id} to={`/citizen/report?kind=${kind.id}`} title={t(kind.examples)}
          onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)}
          style={{ flexGrow: i === at ? 1.45 : 1 }}
          className="moves group relative h-[250px] min-w-0 basis-0 overflow-hidden rounded-[36px] transition-[flex-grow] duration-500 ease-out focus-visible:!rounded-[36px] md:h-[310px]"
        >
          <Scene category={kind.category} className="absolute inset-0 h-full w-full" />
          <span className="absolute inset-x-6 bottom-5 flex items-center justify-between text-white">
            <span className="text-[1.6rem] font-bold leading-none tracking-tight">{t(kind.name)}</span>
            <span aria-hidden="true" className={`grid h-11 w-11 place-items-center rounded-full bg-pink text-ink transition-all duration-300 ${i === at ? 'opacity-100' : 'scale-50 opacity-0'}`}><ArrowRight size={22} strokeWidth={2.6} /></span>
          </span>
        </Link>
      ))}
    </nav>
  );
};

/** The one report that moves next, large enough to read across a room. */
const Now: React.FC<{ ticket: Ticket }> = ({ ticket }) => (
  <Link to={`/citizen/report/${ticket.id}`} className="moves on-forest group flex overflow-hidden rounded-[36px] bg-forest text-white focus-visible:!rounded-[36px]">
    <div className="flex min-w-0 flex-1 flex-col justify-between gap-6 p-7">
      <p className="flex items-center gap-2.5 text-lg font-semibold">
        <span aria-hidden="true" className="h-3 w-3 rounded-full bg-petal ring-[6px] ring-petal/25" />{statusDescription(ticket.status)}
      </p>
      <div>
        <h2 className="text-balance text-[clamp(2.2rem,3.1vw,3.1rem)] !leading-[.95]">{deadlineWords(ticket)}</h2>
        <p className="mt-2.5 truncate text-lg text-white/85">{kindName(ticket.category)}{ticket.description && `: ${ticket.description}`}</p>
      </div>
      <Steps status={ticket.status} onForest />
    </div>
    <Scene category={ticket.category} className="hidden w-[30%] self-stretch md:block" />
  </Link>
);

const HOW: [string, string][] = [
  ['Tap what is broken', 'Add a photo if you have one.'],
  ['Pin the spot', 'The right team and a deadline are set for you.'],
  ['Say if it is really fixed', 'A no opens it again.'],
];

const First: React.FC = () => (
  <section className="on-forest rounded-[36px] bg-forest p-8 text-white">
    <h2 className="text-[2.4rem]">{t('Your first report takes a minute')}</h2>
    <ol className="mt-7 grid gap-6 sm:grid-cols-3">
      {HOW.map(([title, detail], i) => (
        <li key={title}>
          <span aria-hidden="true" className="grid h-11 w-11 place-items-center rounded-full bg-petal text-xl font-bold text-ink">{i + 1}</span>
          <h3 className="mt-3 text-xl">{t(title)}</h3><p className="mt-1 text-white/85">{t(detail)}</p>
        </li>
      ))}
    </ol>
  </section>
);

const AllDone: React.FC = () => (
  <section className="flex flex-col justify-center rounded-[36px] bg-forest p-8 text-white">
    <h2 className="text-[3rem]">{t('Nothing is waiting')}</h2>
    <p className="mt-3 text-lg text-white/85">{t('Every report you sent has been worked on. See something else? Tap it above.')}</p>
  </section>
);

const Score: React.FC<{ wards: WardHealthRow[] }> = ({ wards }) => {
  const score = avgUhs(wards);
  return (
    <Link to="/citizen/ward-health" className="group flex flex-col justify-between rounded-[36px] bg-leaf p-7 focus-visible:!rounded-[36px]">
      <h2 className="text-[1.6rem]">{t('The city today')}</h2>
      <p className="font-display text-[5.5rem] leading-none tnum">{score === null ? '?' : score.toFixed(0)}<span className="text-2xl text-muted"> / 100</span></p>
      <p className="flex items-center justify-between text-lg font-semibold">{t(uhsBand(score).label)}<ArrowRight size={22} aria-hidden="true" className="transition-transform group-hover:translate-x-1" /></p>
    </Link>
  );
};

const ReportCard: React.FC<{ ticket: Ticket }> = ({ ticket }) => {
  const photo = ticket.original_media_url && !/\.(mp4|mov|webm)(\?|$)/i.test(ticket.original_media_url) ? ticket.original_media_url : null;
  const [noPhoto, setNoPhoto] = useState(!photo);
  const late = !!deadlineFlag(ticket);
  return (
    <li>
      <Link to={`/citizen/report/${ticket.id}`} className="moves group block h-full overflow-hidden rounded-[32px] bg-leaf transition-colors hover:bg-[#dbe7d5] focus-visible:!rounded-[32px]">
        <div className="relative aspect-[440/232]">
          <Scene category={ticket.category} wide className="h-full w-full" />
          {!noPhoto && <img src={photo!} alt="" loading="lazy" onError={() => setNoPhoto(true)} className="absolute bottom-3 right-3 h-20 w-20 rounded-[20px] border-4 border-white object-cover" />}
          {(late || needsAnswer(ticket)) && <span className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-white px-3.5 py-1 text-base font-bold"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-pink" />{needsAnswer(ticket) ? t('Is it fixed?') : t('Late')}</span>}
        </div>
        <div className="p-6">
          <h3 className="text-2xl">{deadlineWords(ticket)}</h3>
          <p className="mb-4 mt-1.5 line-clamp-2 min-h-[3em] text-muted">{kindName(ticket.category)}{ticket.description && `: ${ticket.description}`}</p>
          <Steps status={ticket.status} words={false} />
          <p className="mt-2.5 flex justify-between gap-3 text-sm text-muted">
            <span className="font-semibold text-ink">{statusLabel(ticket.status)}</span><span>{t('Sent {when}', { when: timeAgo(ticket.created_at) || t('today') })}</span>
          </p>
        </div>
      </Link>
    </li>
  );
};

export const CitizenDashboard: React.FC = () => {
  useDocumentTitle('Home');
  const navigate = useNavigate();
  const [tickets, setTickets] = useState<Ticket[]>(() => lastAnswer('/api/tickets') ?? []);
  const [joined, setJoined] = useState<PublicTicket[]>(() => lastAnswer('/api/me/joined') ?? []);
  const [wards, setWards] = useState<WardHealthRow[]>(() => lastAnswer('/api/analytics/wards') ?? []);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(() => !lastAnswer('/api/tickets'));
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ReportFilter>('all');
  const [showAll, setShowAll] = useState(false);

  // `quiet` refreshes leave what is on screen alone if they fail.
  const loadTickets = (quiet = false) => {
    if (!quiet) {
      setLoading(true);
      setError(null);
    }
    apiFetch('/api/tickets')
      .then(res => {
        if (!res.ok) throw new Error(`Failed to load tickets (${res.status})`);
        return res.json();
      })
      .then(ticketData => {
        setTickets(ticketData);
        setError(null);
        setLoading(false);
      })
      .catch(err => {
        if (quiet) return;
        // Never show a raw status code or network string to a resident.
        setError(
          err instanceof Error && /401|403/.test(err.message)
            ? t('Your session has expired. Sign in again to see your reports.')
            : t("We couldn't load your reports. Check your connection and try again.")
        );
        setLoading(false);
      });
    // These two are extra: the reports show even if they fail.
    apiFetch('/api/analytics/wards').then(res => (res.ok ? res.json() : [])).then(setWards).catch(() => {});
    apiFetch('/api/me/joined').then(res => (res.ok ? res.json() : [])).then(setJoined).catch(() => {});
  };

  useEffect(() => {
    loadTickets(!!lastAnswer('/api/tickets'));
  }, []);

  useAutoRefresh(() => loadTickets(!error), 30000);

  const total = tickets.length;
  const filters: { id: ReportFilter; label: string; count: number }[] = [
    { id: 'all', label: t('All'), count: total },
    { id: 'open', label: t('Open'), count: tickets.filter(x => isOpenStatus(x.status)).length },
    { id: 'resolved', label: t('Fixed'), count: tickets.filter(x => isResolvedStatus(x.status)).length },
  ];

  const matching = useMemo(() => {
    const words = search.trim().toLowerCase();
    return tickets.filter(x =>
      (filter === 'all' || (filter === 'open' ? isOpenStatus(x.status) : isResolvedStatus(x.status)))
      && (!words || `${x.category} ${kindName(x.category)} ${x.description ?? ''} ${statusLabel(x.status)} ${x.id}`.toLowerCase().includes(words))
    );
  }, [tickets, filter, search]);
  const visible = showAll ? matching : matching.slice(0, REPORT_PAGE_SIZE);

  const pins = useMemo(() => tickets.filter(x => Number.isFinite(x.latitude) && Number.isFinite(x.longitude)), [tickets]);
  const ownIds = useMemo(() => new Set(tickets.map(x => x.id)), [tickets]);
  const joinedIds = useMemo(() => new Set(joined.map(x => x.id)), [joined]);
  const latest = useMemo<[number, number] | null>(() => (pins[0] ? [pins[0].latitude, pins[0].longitude] : null), [pins[0]?.id]);
  const near = useNear(latest, ownIds);

  if (error) return <LoadError title={t('Your reports did not load')} message={error} onRetry={() => loadTickets()} />;

  const now = nextUp(tickets);
  const ask = tickets.find(needsAnswer);
  const nearCount = near.reports?.length;

  return (
    <div className="mx-auto max-w-[1480px] space-y-4 px-4 pb-20 pt-7 md:px-8">
      <header className="pb-3">
        <h1 className="text-[clamp(2.6rem,4.2vw,3.9rem)]">{t('What needs fixing?')}</h1>
        <p className="mt-1 text-xl text-muted">{t('Tap it. A photo and a pin, and it is on its way.')}</p>
      </header>
      <Kinds />

      {loading ? (
        <div role="status" aria-label={t('Loading your reports')} className="skeleton h-[340px] !rounded-[36px]" />
      ) : (
        <div className="grid gap-4 lg:min-h-[340px] lg:grid-cols-[1.75fr_1fr_1fr]">
          {now ? <Now ticket={now} /> : total === 0 ? <First /> : <AllDone />}
          {ask ? <AskFixed key={ask.id} ticket={ask} onDone={next => { setTickets(rows => rows.map(r => (r.id === next.id ? { ...r, ...next } : r))); loadTickets(true); }} /> : <Score wards={wards} />}
          <a href="#near" className="group relative min-h-[260px] overflow-hidden rounded-[36px] bg-sage/40 focus-visible:!rounded-[36px]">
            <img src="/app/v1/map.webp" alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105" />
            <span className="absolute inset-x-3.5 bottom-3.5 rounded-[26px] bg-white px-5 py-4">
              <strong className="block text-[1.6rem] font-bold leading-none">{nearCount === undefined ? t('Open near you') : nearCount === 0 ? t('All clear near you') : t('{n} open near you', { n: nearCount })}</strong>
              <span className="mt-1 block text-muted">{t('Is one of them yours too?')}</span>
            </span>
          </a>
        </div>
      )}

      {total > 0 && (
        <section aria-label={t('Your reports')} className="!mt-14">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-[2.2rem]">{t('Your reports')}</h2>
            <div className="flex flex-wrap gap-3">
              <div role="group" aria-label={t('Filter reports')} className="segmented">
                {filters.map(f => (
                  <button key={f.id} type="button" onClick={() => setFilter(f.id)} aria-pressed={filter === f.id}>
                    {f.label} <span className="tnum">{f.count}</span>
                  </button>
                ))}
              </div>
              <label className="relative">
                <span className="sr-only">{t('Search your reports')}</span>
                <Search size={19} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
                <input type="search" data-search-input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('Search your reports')} className="field !w-64 !pl-11" />
              </label>
            </div>
          </div>
          {visible.length > 0 ? (
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{visible.map(ticket => <ReportCard key={ticket.id} ticket={ticket} />)}</ul>
          ) : search.trim() ? (
            <EmptyState
              title={t('No matching reports')} message={t('Nothing in this list matches “{words}”.', { words: search.trim() })}
              action={{ label: t('Clear the search'), onClick: () => setSearch(''), variant: 'secondary' }}
            />
          ) : (
            <EmptyState
              title={filter === 'open' ? t('Nothing is open') : t('Nothing is fixed yet')}
              message={filter === 'open' ? t('Every report you sent has been fixed.') : t('Reports appear here once they are marked as fixed.')}
              action={filter === 'open' ? { label: t('See all reports'), onClick: () => setFilter('all'), variant: 'secondary' } : undefined}
            />
          )}
          {matching.length > visible.length && <button type="button" onClick={() => setShowAll(true)} className="btn mt-5">{t('Show all {n} reports', { n: matching.length })}</button>}
        </section>
      )}

      {joined.length > 0 && (
        <section aria-label={t('You joined')} className="!mt-14">
          <h2 className="mb-5 text-[2.2rem]">{t('You joined')}</h2>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {joined.map(r => (
              <li key={r.id}>
                <Link to={`/r/${r.id}`} className="moves tile flex items-center gap-4 !p-4 transition-colors hover:bg-[#dbe7d5]">
                  <Scene category={r.category} close className="h-20 w-20 shrink-0 rounded-[22px]" />
                  <span className="min-w-0"><strong className="block text-xl font-bold leading-tight">{kindName(r.category)}</strong><span className="text-muted">{statusDescription(r.status)}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="!mt-14"><NearYou near={near} joinedIds={joinedIds} onJoin={(next, isIn) => setJoined(rows => (isIn ? [next, ...rows] : rows.filter(r => r.id !== next.id)))} /></div>

      {pins.length > 0 && (
        <section aria-label={t('Your reports on the map')} className="!mt-14">
          <h2 className="mb-5 text-[2.2rem]">{t('Your reports on the map')}</h2>
          <div className="isolate h-80 overflow-hidden rounded-[36px]">
            <MapContainer key={pins.length} bounds={latLngBounds(pins.map(x => [x.latitude, x.longitude])).pad(0.2)} boundsOptions={{ maxZoom: 14 }} className="h-full w-full" scrollWheelZoom={false}>
              <TileLayer attribution={mapTileAttribution} url={mapTileUrl} className={mapTileClassName} />
              {pins.map(x => (
                <Marker
                  key={x.id} position={[x.latitude, x.longitude]} icon={statusPin(x.status, !!deadlineFlag(x))}
                  title={`${kindName(x.category)}, ${statusLabel(x.status)}`} alt={`${kindName(x.category)}, ${statusLabel(x.status)}`}
                  eventHandlers={{
                    click: () => navigate(`/citizen/report/${x.id}`),
                    keypress: e => { if (e.originalEvent.key === 'Enter') navigate(`/citizen/report/${x.id}`); },
                  }}
                />
              ))}
            </MapContainer>
          </div>
        </section>
      )}
    </div>
  );
};
