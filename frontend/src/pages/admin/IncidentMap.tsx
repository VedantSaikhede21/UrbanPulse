import React, { useMemo, useState } from 'react';
import { MapContainer } from 'react-leaflet';
import { latLngBounds } from 'leaflet';
import { HeatmapLayer, type HeatPoint } from '../../components/map/HeatmapLayer';
import { BaseMap } from '../../components/map/BaseMap';
import { ClusteredMarkers, type MapItem } from '../../components/map/ClusteredMarkers';
import { MapLegend } from '../../components/map/MapLegend';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadError, Page, RefreshError, Spinner, plainButton } from '../../components/ui/kit';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { isDone, isOverdue, useLoad, type StaffTicket } from '../../lib/staff';
import { OPEN_TICKET_STATUSES, RESOLVED_TICKET_STATUSES, statusLabel } from '../../lib/ticketStatus';
import type { Officer } from '../../lib/types';
import { TicketPanel } from '../dept/TicketPanel';

const STATUSES = [...OPEN_TICKET_STATUSES, ...RESOLVED_TICKET_STATUSES];
/** The size of a mark follows priority; its ring follows the stage. */
const PRIORITY_SIZE: Record<number, number> = { 1: 20, 2: 26, 3: 34 };

type Show = 'all' | 'open' | 'late' | 'fixed';

export const IncidentMap: React.FC = () => {
  useDocumentTitle('Live map');
  const { role } = useAuth();
  const [show, setShow] = useState<Show>('all');
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);

  const { data, error, loading, reload } = useLoad(async get => {
    const [tickets, officers] = await Promise.all([
      get<StaffTicket[]>('/api/tickets'),
      get<Officer[]>('/api/officers').catch(() => [] as Officer[]),
    ]);
    return { tickets, officers };
  }, 60_000);
  const tickets = useMemo(() => data?.tickets ?? [], [data]);
  const shown = useMemo(
    () => tickets.filter(t => show === 'all' || (show === 'open' ? !isDone(t) : show === 'late' ? isOverdue(t) : isDone(t))),
    [tickets, show],
  );

  // Open and urgent reports weigh most, as on the public map.
  const heatPoints: HeatPoint[] = useMemo(
    () => shown.map(t => ({
      lat: t.latitude,
      lng: t.longitude,
      weight: Math.min(1, (isDone(t) ? 0 : 0.5) + Math.min(1, Math.max(0, t.priority_score / 3)) * 0.5),
    })),
    [shown],
  );

  const markers: MapItem[] = useMemo(
    () => shown.map(t => ({
      id: t.id,
      lat: t.latitude,
      lng: t.longitude,
      status: t.status,
      late: isOverdue(t),
      size: PRIORITY_SIZE[t.priority_score] ?? 26,
      label: `${t.category}, ${statusLabel(t.status)}`,
      popup: (
        <div className="space-y-2">
          <p className="text-lg font-semibold">{t.category}</p>
          <p>{t.description?.slice(0, 100)}</p>
          <StatusBadge ticket={t} />
          <button type="button" className={plainButton} onClick={() => setOpenId(t.id)}>Open report</button>
        </div>
      ),
    })),
    [shown],
  );

  if (loading) return <Spinner label="Loading the live map" shape={['tabs', 'map']} />;
  if (!data) return <LoadError title="The live map did not load" message={error!} onRetry={reload} />;

  const open = tickets.filter(t => !isDone(t)).length;
  const late = tickets.filter(t => isOverdue(t)).length;
  const filters: [Show, string, number][] = [['all', 'All', tickets.length], ['open', 'Open', open], ['late', 'Late', late], ['fixed', 'Fixed', tickets.length - open]];

  return (
    <Page
      title={open ? `Where the ${open} open reports are` : 'Nothing is open on the map'}
      lead="The ring shows the stage, and a bigger mark means a higher priority. Choose one to open it."
    >
      <RefreshError error={error} onRetry={reload} />
      {tickets.length === 0 ? (
        <EmptyState title="No reports to show" message="Reports with a place on the map appear here." action={{ label: 'Refresh', onClick: reload, variant: 'secondary' }} />
      ) : (
        <section aria-label="Live map">
          <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-3">
            <div role="group" aria-label="Show" className="segmented">
              {filters.map(([value, label, count]) => (
                <button key={value} type="button" aria-pressed={show === value} onClick={() => setShow(value)}>{label} <span className="tnum">{count}</span></button>
              ))}
            </div>
            <label className="flex h-11 cursor-pointer items-center gap-2.5">
              <input type="checkbox" checked={showHeatmap} onChange={e => setShowHeatmap(e.target.checked)} className="h-5 w-5" />Heat map
            </label>
            <button type="button" onClick={reload} className={`${plainButton} ml-auto`}>Refresh</button>
          </div>
          <div role="region" aria-label="Map of all reports" className="isolate h-[70vh] min-h-[480px] overflow-hidden rounded-2xl">
            <MapContainer bounds={latLngBounds(tickets.map(t => [t.latitude, t.longitude])).pad(0.08)} boundsOptions={{ maxZoom: 15 }} className="h-full w-full" scrollWheelZoom>
              <BaseMap />
              <HeatmapLayer points={heatPoints} visible={showHeatmap} />
              <ClusteredMarkers items={markers} />
            </MapContainer>
          </div>
          <MapLegend statuses={STATUSES} heat={showHeatmap} late />
        </section>
      )}
      {tickets.filter(t => t.id === openId).map(t => (
        <TicketPanel key={t.id} ticket={t} officers={data.officers} role={role} onClose={() => setOpenId(null)} onChanged={reload} />
      ))}
    </Page>
  );
};
