import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer } from 'react-leaflet';
import { EmptyState } from '../../components/ui/EmptyState';
import { Bars, Figures, LoadError, Notice, Page, Section, plainButton } from '../../components/ui/kit';
import { StatusMark } from '../../components/ui/StatusBadge';
import { MapLegend } from '../../components/map/MapLegend';
import { plural, timeAgo } from '../../lib/time';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, lastAnswer } from '../../lib/api';
import { avgUhs, uhsBand, type WardHealthRow } from '../../lib/uhs';
import { HeatmapLayer, type HeatPoint } from '../../components/map/HeatmapLayer';
import { BaseMap } from '../../components/map/BaseMap';
import { ClusteredMarkers } from '../../components/map/ClusteredMarkers';
import type { CityMapItem } from '../../components/city/CityMap';
import type { CityPulse } from '../../lib/types';
import { getMotion, setMotion } from '../../lib/preferences';
import { isOpenStatus, isOverdue, isResolvedStatus, mapStatusLabel } from '../../lib/ticketStatus';
import { CITY_CENTER, CITY_NAME, CITY_TICKETS_NEAR_URL } from '../../lib/city';

const CityMap = lazy(() => import('../../components/city/CityMap'));
const can3D = () => !!document.createElement('canvas').getContext('webgl2');

/** Drawing more than this makes the map sluggish. */
const MAX_MARKERS = 500;
const HEAT_WEIGHT: Record<string, number> = { low: 0.4, medium: 0.6, high: 1 };

interface PublicTicket {
  id: string;
  category: string;
  severity: string;
  description?: string | null;
  status: string;
  latitude: number;
  longitude: number;
  created_at?: string | null;
  expected_resolution_at?: string | null;
}

/** When this tab last received the feed, for the map's own "updated" label. */
let lastLoadedAt: string | null = null;

/** The newest reports that can be drawn. */
const mapReports = (all: PublicTicket[]) => all
  .filter(t => Number.isFinite(t.latitude) && Number.isFinite(t.longitude))
  .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
  .slice(0, MAX_MARKERS);

export const PublicMap: React.FC = () => {
  useDocumentTitle('City map');
  // Signed-in visitors get a shortcut to their own reports, but the map itself
  // always renders the whole city.
  const { user, role } = useAuth();
  const [tickets, setTickets] = useState<PublicTicket[]>(() => mapReports(lastAnswer(CITY_TICKETS_NEAR_URL) ?? []));
  const [wards, setWards] = useState<WardHealthRow[]>(() => lastAnswer('/api/analytics/wards') ?? []);
  const [pulse, setPulse] = useState<(CityPulse & { score_explanation?: string }) | null>(() => lastAnswer('/api/analytics/city-pulse') ?? null);
  const [summary, setSummary] = useState<{ open: number; fixed: number } | null>(() => lastAnswer('/api/analytics/summary') ?? null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [moving, setMoving] = useState(getMotion);
  const [in3D, setIn3D] = useState(can3D);
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [updatedAt, setUpdatedAt] = useState<string | null>(() => (lastAnswer(CITY_TICKETS_NEAR_URL) ? lastLoadedAt : null));
  // Ticks every 30s so the freshness label does not silently go stale.
  const [, setTick] = useState(0);

  // A refresh keeps what is already on screen, so the map does not blink or
  // lose its zoom.
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      // Always the public city feed, also for signed-in visitors.
      const responses = await Promise.all([
        apiFetch('/api/analytics/wards'),
        apiFetch('/api/analytics/city-pulse'),
        apiFetch('/api/analytics/summary'),
        apiFetch(CITY_TICKETS_NEAR_URL),
      ]);
      if (responses.some(r => !r.ok)) throw new Error('feed');
      const [wardsData, pulseData, summaryData, ticketsData] = await Promise.all(responses.map(r => r.json()));

      setWards(wardsData);
      setPulse(pulseData);
      setSummary(summaryData);
      setTickets(mapReports(ticketsData));
      lastLoadedAt = new Date().toISOString();
      setUpdatedAt(lastLoadedAt);
      setError(null);
    } catch {
      // Never surface a raw status code or a network string to a citizen.
      setError("We couldn't reach the live city feed. Check your connection; we will keep trying.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useAutoRefresh(loadData, error ? 10000 : 60000);

  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 30000);
    return () => clearInterval(id);
  }, []);

  const statusesPresent = useMemo(() => [...new Set(tickets.map(t => t.status))], [tickets]);
  const categories = useMemo(() => [...new Set(tickets.map(t => t.category))].sort(), [tickets]);

  const shown = useMemo(
    () =>
      tickets.filter(t =>
        (statusFilter === 'all'
          || (statusFilter === 'open' && isOpenStatus(t.status))
          || (statusFilter === 'fixed' && isResolvedStatus(t.status))
          || t.status === statusFilter)
        && (categoryFilter === 'all' || t.category === categoryFilter)
      ),
    [tickets, statusFilter, categoryFilter]
  );

  const items: CityMapItem[] = useMemo(
    () =>
      shown.map(t => ({
        id: t.id,
        category: t.category,
        weight: HEAT_WEIGHT[t.severity] ?? 0.6,
        open: isOpenStatus(t.status),
        late: isOverdue(t),
        lat: t.latitude,
        lng: t.longitude,
        status: t.status,
        label: `${t.category}, ${mapStatusLabel(t.status)}${isOverdue(t) ? ', past its deadline' : ''}`,
        popup: (
          <div className="space-y-1">
            <p className="text-lg font-semibold">{t.category}</p>
            {t.description && <p>{t.description.length > 110 ? `${t.description.slice(0, 110)}…` : t.description}</p>}
            <p className="flex items-center gap-2 font-semibold"><StatusMark status={t.status} />{mapStatusLabel(t.status)}{isOverdue(t) && <span className="marked">Past its deadline</span>}</p>
            <p className="text-sm text-muted">Reported {timeAgo(t.created_at)}. Severity: {t.severity}.</p>
          </div>
        ),
      })),
    [shown]
  );

  // Only open reports heat the map.
  const heatPoints: HeatPoint[] = useMemo(
    () =>
      shown
        .filter(t => isOpenStatus(t.status))
        .map(t => ({ lat: t.latitude, lng: t.longitude, weight: HEAT_WEIGHT[t.severity] ?? 0.6 })),
    [shown]
  );

  const cityScore = avgUhs(wards);
  const reportLink = role === 'citizen' ? '/citizen/report' : '/auth/citizen-login';

  if (error && !updatedAt) return <LoadError title="The live map did not load" message={error} onRetry={loadData} />;

  const alerts = pulse?.pulse_alerts ?? [];
  return (
    <Page
      title={summary ? (summary.open ? `${plural(summary.open, 'problem')} open in ${CITY_NAME} right now` : `Nothing is open in ${CITY_NAME} right now`) : `What is open in ${CITY_NAME}`}
      lead="Every report the city has received, refreshed each minute. Choose a mark to read more."
      actions={(
        <>
          {role === 'citizen' && <Link to="/citizen" className="btn">My reports</Link>}
          {(!user || role === 'citizen') && <Link to={reportLink} className="btn btn-main sm:hidden">Report a problem</Link>}
        </>
      )}
    >
      {error && (
        <Notice role="alert" action={<button type="button" onClick={loadData} className={plainButton}>Try again</button>}>
          Could not refresh. This is from {timeAgo(updatedAt)}.
        </Notice>
      )}

      {!updatedAt ? (
        <div role="status" aria-label="Loading the live map" className="skeleton h-[620px] !rounded-2xl" />
      ) : tickets.length === 0 ? (
        <EmptyState title="No reports yet" message="If something is broken, report it and it will appear here." />
      ) : (
        <section aria-label="Live map">
          <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-3">
            <div role="group" aria-label="Show" className="segmented">
              {[['all', 'All'], ['open', 'Open'], ['fixed', 'Fixed']].map(([value, label]) => (
                <button key={value} type="button" aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)}>{label}</button>
              ))}
            </div>
            <select aria-label="Stage" value={statusesPresent.includes(statusFilter) ? statusFilter : ''} onChange={e => setStatusFilter(e.target.value || 'all')} className="field !w-auto">
              <option value="">Any stage</option>
              {statusesPresent.map(v => <option key={v} value={v}>{mapStatusLabel(v)}</option>)}
            </select>
            <select aria-label="Type of problem" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} className="field !w-auto">
              <option value="all">Every type</option>
              {categories.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <label className="flex h-11 cursor-pointer items-center gap-2.5"><input type="checkbox" checked={showHeatmap} onChange={e => setShowHeatmap(e.target.checked)} className="h-5 w-5" />Heat map</label>
            {in3D && <label className="flex h-11 cursor-pointer items-center gap-2.5"><input type="checkbox" checked={moving} onChange={e => { setMotion(e.target.checked); setMoving(e.target.checked); }} className="h-5 w-5" />Animation</label>}
            <p role="status" className="ml-auto flex items-center gap-3 text-sm text-muted">
              Showing {shown.length} of {tickets.length}, updated {timeAgo(updatedAt)}
              <button type="button" onClick={loadData} disabled={loading} className="link text-ink">{loading ? 'Refreshing…' : 'Refresh'}</button>
            </p>
          </div>

          <div role="region" aria-label={`Map of reports in ${CITY_NAME}`}>
            {in3D ? (
              <>
                <Suspense fallback={<div className="skeleton h-[620px] !rounded-2xl" />}>
                  <CityMap items={items} heat={showHeatmap} moving={moving} onFail={() => setIn3D(false)} />
                </Suspense>
                <ul className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted">
                  {[['bg-ink', 'Open'], ['bg-pink', 'Past its deadline'], ['bg-sage', 'Fixed']].map(([color, label]) => (
                    <li key={label} className="flex items-center gap-2"><span aria-hidden="true" className={`h-4 w-4 rounded-full ${color}`} />{label}</li>
                  ))}
                  <li>A number means that many reports are close together.</li>
                </ul>
              </>
            ) : (
              <>
                <div className="isolate h-[420px] overflow-hidden rounded-2xl md:h-[620px]">
                  <MapContainer center={[CITY_CENTER.lat, CITY_CENTER.lng]} zoom={12} className="h-full w-full" scrollWheelZoom={false}>
                    <BaseMap />
                    {showHeatmap && <HeatmapLayer points={heatPoints} visible={showHeatmap} />}
                    <ClusteredMarkers items={items} />
                  </MapContainer>
                </div>
                <MapLegend statuses={statusesPresent} heat={showHeatmap} late={items.some(i => i.late)} />
              </>
            )}
          </div>
        </section>
      )}

      {alerts.length > 0 && <Notice late title="Needs attention">{alerts.map(alert => <p key={alert}>{alert}</p>)}</Notice>}

      <Figures items={[
        { label: 'Open now', value: summary?.open },
        { label: 'Fixed', value: summary?.fixed },
        { label: 'City score', value: updatedAt ? (cityScore === null ? '?' : cityScore.toFixed(1)) : null, note: updatedAt && (cityScore === null ? 'Not enough reports yet' : 'Out of 100, higher is better') },
        { label: 'Areas covered', value: updatedAt ? wards.length : null },
      ]} />

      {wards.length > 0 && (
        <div className="grid gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Section title="Area by area" note={<>{pulse?.score_explanation} Area edges are approximate, not official ward lines.</>}>
            <ul className="border-t-[1.5px] border-sage">
              {wards.map(w => {
                const band = uhsBand(w.uhs_score);
                return (
                  <li key={w.id} className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-4 border-b border-line py-4">
                    <span className="font-display text-[2rem] leading-none tnum">{w.uhs_score === null ? <span className="text-sage">?</span> : w.uhs_score.toFixed(0)}</span>
                    <div>
                      <p><strong>{w.name}</strong> <span className={band.critical ? 'marked' : 'text-muted'}>{band.label}</span></p>
                      {w.civic_body && (
                        <p className="text-sm text-muted">
                          {w.civic_body}. Call {w.helplines.map((n, i) => <React.Fragment key={n}>{i > 0 && ', '}<a href={`tel:${n}`} className="link">{n}</a></React.Fragment>)}
                        </p>
                      )}
                      {w.note && <p className="text-sm text-muted">{w.note}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Section>
          <Section title="What is open most">
            <Bars rows={(pulse?.trending_categories ?? []).map(c => ({ label: c.category, value: c.count }))} empty="No open reports right now." />
          </Section>
        </div>
      )}
    </Page>
  );
};
