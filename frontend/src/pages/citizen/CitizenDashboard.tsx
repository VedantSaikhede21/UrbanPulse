import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker } from 'react-leaflet';
import { latLngBounds } from 'leaflet';
import { Search } from 'lucide-react';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { JourneyLine } from '../../components/ui/Journey';
import { LoadError, Page } from '../../components/ui/kit';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import { statusPin } from '../../components/map/pins';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiFetch, lastAnswer } from '../../lib/api';
import { mapTileAttribution, mapTileClassName, mapTileUrl } from '../../lib/mapTiles';
import { deadlineFlag, isOpenStatus, isResolvedStatus, statusDescription, statusLabel } from '../../lib/ticketStatus';
import { timeAgo } from '../../lib/time';
import type { Ticket } from '../../lib/types';
import { avgUhs, uhsBand, type WardHealthRow } from '../../lib/uhs';
import { NearbyReports } from './NearbyReports';

type ReportFilter = 'all' | 'open' | 'resolved';

/** How many reports are listed before the "show all" control. */
const REPORT_PAGE_SIZE = 12;

const FIRST_STEPS = [
  ['Add a photo', 'The photo shows the crew what to look for. You can skip it.'],
  ['Say what is wrong', 'Pick a type and write a line or two.'],
  ['Pin the spot', 'The right team, a priority and a deadline are then set for you.'],
];

/** The title tells the resident how things stand before they read the list. */
function headline(total: number, open: number): string {
  if (total === 0) return 'Seen something broken? Tell the city.';
  if (open === 0) return total === 1 ? 'Your report is fixed' : `All ${total} of your reports are fixed`;
  if (total === 1) return 'Your report is still open';
  return open === total ? `All ${total} of your reports are open` : `${open} of your ${total} reports ${open === 1 ? 'is' : 'are'} still open`;
}

const ReportRow: React.FC<{ ticket: Ticket }> = ({ ticket }) => {
  const [noPhoto, setNoPhoto] = useState(!ticket.original_media_url || /\.(mp4|mov|webm)(\?|$)/i.test(ticket.original_media_url));
  return (
    <li>
      <Link to={`/citizen/report/${ticket.id}`} className="group grid gap-x-6 gap-y-4 py-6 md:grid-cols-[104px_minmax(0,1fr)_210px]">
        {noPhoto
          ? <span aria-hidden="true" className="hidden h-[78px] items-center justify-center rounded-lg bg-sage/25 text-sm text-muted md:flex">No photo</span>
          : <img src={ticket.original_media_url!} alt="" loading="lazy" onError={() => setNoPhoto(true)} className="h-[78px] w-[104px] rounded-lg object-cover" />}
        <div className="min-w-0">
          <h3 className="text-xl font-semibold underline-offset-4 group-hover:underline">{ticket.category}</h3>
          <p className="mt-1 line-clamp-2 text-muted">{ticket.description || 'No description was written.'}</p>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
            <span>Sent {timeAgo(ticket.created_at) || 'today'}</span>
            <SlaCountdown expectedResolutionAt={ticket.expected_resolution_at} status={ticket.status} />
            {ticket.priority_score >= 3 && !isResolvedStatus(ticket.status) && <span className="font-semibold text-ink">High priority</span>}
          </p>
        </div>
        <div>
          <StatusBadge ticket={ticket} hideFlag />
          <div className="mt-3"><JourneyLine status={ticket.status} /></div>
          <p className="mt-2 text-sm text-muted">{statusDescription(ticket.status)}</p>
        </div>
      </Link>
    </li>
  );
};

export const CitizenDashboard: React.FC = () => {
  useDocumentTitle('My reports');
  const navigate = useNavigate();
  const [tickets, setTickets] = useState<Ticket[]>(() => lastAnswer('/api/tickets') ?? []);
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
            ? 'Your session has expired. Sign in again to see your reports.'
            : "We couldn't load your reports. Check your connection and try again."
        );
        setLoading(false);
      });
    // The city score is extra: the reports show even if this fails.
    apiFetch('/api/analytics/wards')
      .then(res => (res.ok ? res.json() : []))
      .then(setWards)
      .catch(() => {});
  };

  useEffect(() => {
    loadTickets(!!lastAnswer('/api/tickets'));
  }, []);

  useAutoRefresh(() => loadTickets(!error), 30000);

  const total = tickets.length;
  const open = tickets.filter(t => isOpenStatus(t.status)).length;
  const late = tickets.filter(t => deadlineFlag(t)).length;
  const filters: { id: ReportFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: total },
    { id: 'open', label: 'Open', count: open },
    { id: 'resolved', label: 'Fixed', count: tickets.filter(t => isResolvedStatus(t.status)).length },
  ];

  const matching = useMemo(() => {
    const words = search.trim().toLowerCase();
    return tickets.filter(t =>
      (filter === 'all' || (filter === 'open' ? isOpenStatus(t.status) : isResolvedStatus(t.status)))
      && (!words || `${t.category} ${t.description ?? ''} ${statusLabel(t.status)} ${t.id}`.toLowerCase().includes(words))
    );
  }, [tickets, filter, search]);
  const visible = showAll ? matching : matching.slice(0, REPORT_PAGE_SIZE);

  const cityScore = useMemo(() => avgUhs(wards), [wards]);
  const pins = useMemo(
    () => tickets.filter(t => Number.isFinite(t.latitude) && Number.isFinite(t.longitude)),
    [tickets]
  );
  const ownIds = useMemo(() => new Set(tickets.map(t => t.id)), [tickets]);

  if (error) return <LoadError title="Your reports did not load" message={error} onRetry={() => loadTickets()} />;

  return (
    <Page
      title={loading ? 'Your reports' : headline(total, open)}
      lead={loading ? 'Getting the latest from the city.'
        : total === 0 ? 'Your first report takes about a minute.'
        : late > 0 ? `${late === 1 ? 'One is' : `${late} are`} past the deadline and raised with the department.`
        : open > 0 ? 'None of them is past its deadline.' : 'Thank you. See something else? Tell us.'}
    >
      <div className="grid gap-x-16 gap-y-14 xl:grid-cols-[minmax(0,1fr)_330px]">
        <section aria-label="Your reports">
          {total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div role="group" aria-label="Filter reports" className="segmented">
                {filters.map(f => (
                  <button key={f.id} type="button" onClick={() => setFilter(f.id)} aria-pressed={filter === f.id}>
                    {f.label} <span className="tnum">{f.count}</span>
                  </button>
                ))}
              </div>
              <label className="relative">
                <span className="sr-only">Search your reports</span>
                <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                <input type="search" data-search-input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search your reports" className="field !w-64 !pl-10" />
              </label>
            </div>
          )}

          {loading ? (
            <SkeletonRows rows={5} className="h-24" />
          ) : total === 0 ? (
            <div className="border-t-[1.5px] border-sage">
              <ol>
                {FIRST_STEPS.map(([title, detail], i) => (
                  <li key={title} className="grid grid-cols-[56px_1fr] border-b border-line py-6">
                    <span aria-hidden="true" className="font-display text-3xl leading-none text-forest">{i + 1}</span>
                    <div>
                      <h2 className="!font-sans text-xl !font-semibold">{title}</h2>
                      <p className="mt-1 text-muted">{detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <Link to="/citizen/report" className="btn btn-main mt-8">Report your first problem</Link>
            </div>
          ) : visible.length > 0 ? (
            <ul className="mt-4 divide-y divide-line">
              {visible.map(ticket => <ReportRow key={ticket.id} ticket={ticket} />)}
            </ul>
          ) : search.trim() ? (
            <EmptyState
              title="No matching reports"
              message={`Nothing in this list matches “${search.trim()}”.`}
              action={{ label: 'Clear the search', onClick: () => setSearch(''), variant: 'secondary' }}
            />
          ) : (
            <EmptyState
              title={filter === 'open' ? 'Nothing is open' : 'Nothing is fixed yet'}
              message={filter === 'open' ? 'Every report you sent has been fixed.' : 'Reports appear here once they are marked as fixed.'}
              action={filter === 'open' ? { label: 'See all reports', onClick: () => setFilter('all'), variant: 'secondary' } : undefined}
            />
          )}

          {matching.length > visible.length && (
            <button type="button" onClick={() => setShowAll(true)} className="btn mt-4">Show all {matching.length} reports</button>
          )}
        </section>

        {!loading && (
          <aside className="space-y-12">
            {pins.length > 0 && (
              <section>
                <h2 className="text-[1.5rem]">On the map</h2>
                <div role="group" aria-label="Map of your reports" className="mt-4 h-64 overflow-hidden rounded-xl">
                  <MapContainer
                    key={pins.length}
                    bounds={latLngBounds(pins.map(t => [t.latitude, t.longitude])).pad(0.2)}
                    boundsOptions={{ maxZoom: 14 }}
                    className="h-full w-full"
                    scrollWheelZoom={false}
                  >
                    <TileLayer attribution={mapTileAttribution} url={mapTileUrl} className={mapTileClassName} />
                    {pins.map(t => (
                      <Marker
                        key={t.id}
                        position={[t.latitude, t.longitude]}
                        icon={statusPin(t.status, !!deadlineFlag(t))}
                        title={`${t.category}, ${statusLabel(t.status)}`}
                        alt={`${t.category}, ${statusLabel(t.status)}`}
                        eventHandlers={{
                          click: () => navigate(`/citizen/report/${t.id}`),
                          keypress: e => { if (e.originalEvent.key === 'Enter') navigate(`/citizen/report/${t.id}`); },
                        }}
                      />
                    ))}
                  </MapContainer>
                </div>
              </section>
            )}
            {wards.length > 0 && (
              <section>
                <h2 className="text-[1.5rem]">The city today</h2>
                <p className="mt-3 flex items-baseline gap-3">
                  <span className="font-display text-[3.4rem] leading-none tnum">{cityScore === null ? '?' : cityScore.toFixed(0)}</span>
                  <span className="text-muted">{cityScore === null ? '' : 'out of 100. '}{uhsBand(cityScore).label}</span>
                </p>
                <Link to="/citizen/ward-health" className="link mt-3 inline-block text-sm">See your area</Link>
              </section>
            )}
            <NearbyReports latest={pins[0] ? [pins[0].latitude, pins[0].longitude] : null} ownIds={ownIds} />
          </aside>
        )}
      </div>
    </Page>
  );
};
