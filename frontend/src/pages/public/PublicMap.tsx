import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer } from 'react-leaflet';
import { AlertTriangle, Activity, Flame, Plus, RefreshCw, Inbox, TrendingUp, FileText, Phone } from 'lucide-react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';
import { avgUhs, uhsBand, type WardHealthRow } from '../../lib/uhs';
import { HeatmapLayer, type HeatPoint } from '../../components/map/HeatmapLayer';
import { BaseMap } from '../../components/map/BaseMap';
import { ClusteredMarkers, type MapItem } from '../../components/map/ClusteredMarkers';
import type { CityPulse } from '../../lib/types';
import { isOpenStatus, isResolvedStatus, mapStatusLabel, statusMapColor, statusMapRadius } from '../../lib/ticketStatus';
import { CITY_CENTER, CITY_NAME, CITY_TICKETS_NEAR_URL } from '../../lib/city';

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
}

function relativeTime(iso?: string | null): string {
  if (!iso) return 'just now';
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return 'just now';
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export const PublicMap: React.FC = () => {
  useDocumentTitle('City Incident Map');
  // Signed-in visitors get a shortcut to their own reports, but the map itself
  // always renders the whole city.
  const { user, role } = useAuth();
  const [tickets, setTickets] = useState<PublicTicket[]>([]);
  const [wards, setWards] = useState<WardHealthRow[]>([]);
  const [pulse, setPulse] = useState<(CityPulse & { score_explanation?: string }) | null>(null);
  const [summary, setSummary] = useState<{ open: number; fixed: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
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
      setTickets(
        (ticketsData as PublicTicket[])
          .filter(t => Number.isFinite(t.latitude) && Number.isFinite(t.longitude))
          .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
          .slice(0, MAX_MARKERS)
      );
      setUpdatedAt(new Date().toISOString());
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

  const items: MapItem[] = useMemo(
    () =>
      shown.map(t => ({
        id: t.id,
        lat: t.latitude,
        lng: t.longitude,
        color: statusMapColor(t.status),
        radius: statusMapRadius(t.status),
        label: `${t.category}, ${mapStatusLabel(t.status)}`,
        popup: (
          <div className="space-y-1 text-xs">
            <p className="font-bold">{t.category}</p>
            {t.description && <p>{t.description.length > 110 ? `${t.description.slice(0, 110)}…` : t.description}</p>}
            <p>Status: {mapStatusLabel(t.status)}</p>
            <p>Severity: {t.severity}</p>
            <p className="opacity-70">Reported {relativeTime(t.created_at)}</p>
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

  if (error && !updatedAt) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div role="alert" className="flex flex-col items-center justify-center rounded-lg border border-border-default bg-surface-card py-20 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-status-escalated/30 bg-status-escalated/10">
            <AlertTriangle size={24} className="text-status-escalated" aria-hidden="true" />
          </div>
          <h2 className="mb-1.5 text-base font-semibold">Live feed unavailable</h2>
          <p className="mb-5 max-w-xs text-sm text-text-secondary">{error}</p>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-brand-lime px-4 text-xs font-semibold text-background transition-colors hover:bg-brand-lime-hover disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            {loading ? 'Retrying…' : 'Try again'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">

      {/* Header + primary action */}
      <div className="flex flex-col gap-4 border-b border-border-default pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold italic font-serif">City Incident Map</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Reported issues across {CITY_NAME}, refreshed every minute. Select a marker for details.
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
          {user && role === 'citizen' && (
            <Link
              to="/citizen"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-border-default bg-surface-card px-4 text-sm font-medium text-foreground transition-colors hover:border-brand-lime/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime"
            >
              <FileText size={15} aria-hidden="true" />
              My reports
            </Link>
          )}
          <Link
            to={reportLink}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-lime px-5 text-sm font-semibold text-background transition-colors hover:bg-brand-lime-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <Plus size={16} aria-hidden="true" />
            Report an issue
          </Link>
          {updatedAt && (
            <span className="inline-flex items-center justify-end gap-1.5 text-[11px] font-mono text-text-quaternary">
              <span className="h-1.5 w-1.5 rounded-full bg-status-resolved" aria-hidden="true" />
              Updated {relativeTime(updatedAt)}
            </span>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-status-progress/30 bg-status-progress/10 px-4 py-3 text-sm text-status-progress">
          <span>Could not refresh. Showing what was loaded {relativeTime(updatedAt)}.</span>
          <button type="button" onClick={loadData} className="underline">Try again</button>
        </div>
      )}

      {/* Summary metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-border-default bg-surface-card p-4">
          <span className="block text-[10px] font-mono uppercase tracking-wider text-text-tertiary">Open now</span>
          <span className={`mt-1 block text-3xl font-bold italic font-serif `}>{summary?.open ?? '—'}</span>
        </div>
        <div className="rounded-lg border border-border-default bg-surface-card p-4">
          <span className="block text-[10px] font-mono uppercase tracking-wider text-text-tertiary">Fixed</span>
          <span className={`mt-1 block text-3xl font-bold italic font-serif text-status-resolved`}>{summary?.fixed ?? '—'}</span>
        </div>
        <div className="rounded-lg border border-border-default bg-surface-card p-4">
          <span className="block text-[10px] font-mono uppercase tracking-wider text-text-tertiary">City health score</span>
          <span className={`mt-1 block text-3xl font-bold italic font-serif ${uhsBand(cityScore).text}`}>{cityScore === null ? '—' : cityScore.toFixed(1)}</span>
          <span className="mt-0.5 block text-[10px] text-text-quaternary">
            {cityScore === null ? 'Not enough reports yet' : 'Average of the areas · 0–100, higher is better'}
          </span>
        </div>
        <div className="rounded-lg border border-border-default bg-surface-card p-4">
          <span className="block text-[10px] font-mono uppercase tracking-wider text-text-tertiary">Areas covered</span>
          <span className={`mt-1 block text-3xl font-bold italic font-serif `}>{updatedAt ? wards.length : '—'}</span>
        </div>
      </div>

      {!updatedAt ? (
        <div
          role="status"
          aria-busy="true"
          className="flex h-[320px] items-center justify-center rounded-lg border border-border-default bg-surface-card md:h-[440px] lg:h-[560px]"
        >
          <span className="flex items-center gap-3 text-sm text-text-secondary">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-lime/30 border-t-brand-lime" aria-hidden="true" />
            Loading the live city feed…
          </span>
        </div>
      ) : tickets.length === 0 ? (
        <div className="rounded-lg border border-border-default bg-surface-card py-20 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-border-default bg-surface-raised">
            <Inbox size={24} className="text-text-tertiary" aria-hidden="true" />
          </div>
          <h2 className="mb-1 text-base font-semibold">No reports on the map yet</h2>
          <p className="mx-auto max-w-sm text-sm text-text-secondary">
            If something is broken, report it and it will appear here.
          </p>
          <Link
            to={reportLink}
            className="mt-5 inline-flex h-11 items-center gap-2 rounded-lg bg-brand-lime px-5 text-sm font-semibold text-background transition-colors hover:bg-brand-lime-hover"
          >
            <Plus size={16} aria-hidden="true" />
            Report an issue
          </Link>
        </div>
      ) : (
        <>
          {/* Controls + legend */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-border-default bg-surface-card px-4 py-3">
            <span className="font-mono text-xs text-text-secondary" role="status">
              {shown.length} of {tickets.length} shown
            </span>
            <label className="flex items-center gap-1.5 text-[11px] text-text-secondary">
              Status
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="h-8 rounded border border-border-default bg-surface-raised px-2 text-foreground">
                <option value="all">All</option>
                <option value="open">Open</option>
                <option value="fixed">Fixed</option>
                {statusesPresent.map(v => <option key={v} value={v}>{mapStatusLabel(v)}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-text-secondary">
              Category
              <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} className="h-8 rounded border border-border-default bg-surface-raised px-2 text-foreground">
                <option value="all">All</option>
                {categories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <button
              type="button"
              onClick={() => setShowHeatmap(v => !v)}
              aria-pressed={showHeatmap}
              className={`inline-flex h-8 items-center gap-1.5 rounded border px-2.5 font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime ${
                showHeatmap
                  ? 'border-brand-lime/30 bg-brand-soft text-brand-lime'
                  : 'border-border-default text-text-tertiary hover:text-text-primary'
              }`}
            >
              <Flame size={12} aria-hidden="true" />
              {showHeatmap ? 'Heatmap on' : 'Heatmap off'}
            </button>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex h-8 items-center gap-1.5 rounded border border-border-default px-2.5 font-mono text-[11px] text-text-tertiary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime disabled:opacity-50"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
              Refresh
            </button>

            {/* Legend — status is never colour-only */}
            <ul className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {statusesPresent.map(status => (
                <li key={status} className="flex items-center gap-1.5 text-[11px] text-text-secondary">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: statusMapColor(status) }}
                    aria-hidden="true"
                  />
                  {mapStatusLabel(status)}
                </li>
              ))}
              {showHeatmap && (
                <li className="flex items-center gap-1.5 text-[11px] text-text-secondary">
                  <span className="h-2 w-10 rounded" style={{ background: 'linear-gradient(90deg,#1d4ed8,#22c55e,#facc15,#ef4444)' }} aria-hidden="true" />
                  Heatmap: fewer to more open reports
                </li>
              )}
            </ul>
          </div>

          {/* Map */}
          <div
            role="region"
            aria-label={`Incident map of ${CITY_NAME}`}
            className="h-[320px] w-full overflow-hidden rounded-lg border border-border-default md:h-[440px] lg:h-[560px]"
          >
            <MapContainer center={[CITY_CENTER.lat, CITY_CENTER.lng]} zoom={12} className="h-full w-full" scrollWheelZoom={false}>
              <BaseMap />
              {showHeatmap && <HeatmapLayer points={heatPoints} visible={showHeatmap} />}
              <ClusteredMarkers items={items} />
            </MapContainer>
          </div>
        </>
      )}

      {/* Ward health + what's trending */}
      {wards.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section aria-label="Area health" className="rounded-lg border border-border-default bg-surface-card p-5">
            <h2 className="mb-4 flex items-center gap-2 text-heading font-semibold">
              <Activity size={16} className="text-brand-lime" aria-hidden="true" />
              Area health and who is responsible
            </h2>
            <ul className="space-y-3">
              {wards.map(w => (
                <li key={w.id} className="space-y-0.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-sm text-text-primary">{w.name}</span>
                    <span className={`shrink-0 font-mono text-sm font-semibold ${uhsBand(w.uhs_score).text}`}>
                      {w.uhs_score === null ? 'Not enough reports yet' : w.uhs_score.toFixed(1)}
                    </span>
                  </div>
                  {w.civic_body && (
                    <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-text-tertiary">
                      <span>{w.civic_body}</span>
                      <Phone size={10} aria-hidden="true" />
                      {w.helplines.map(n => <a key={n} href={`tel:${n}`} className="underline hover:text-brand-lime">{n}</a>)}
                    </p>
                  )}
                  {w.note && <p className="text-[11px] text-text-tertiary">{w.note}</p>}
                </li>
              ))}
            </ul>
            <p className="mt-4 border-t border-border-default pt-3 text-[11px] leading-relaxed text-text-tertiary">
              {pulse?.score_explanation} Area boundaries are approximate, not official ward lines.
            </p>
          </section>

          <section aria-label="Most reported issues" className="rounded-lg border border-border-default bg-surface-card p-5">
            <h2 className="mb-4 flex items-center gap-2 text-heading font-semibold">
              <TrendingUp size={16} className="text-brand-lime" aria-hidden="true" />
              Most open reports by type
            </h2>
            {pulse && pulse.trending_categories.length > 0 ? (
              <ul className="space-y-2.5">
                {pulse.trending_categories.map(c => (
                  <li key={c.category} className="flex items-center justify-between gap-3">
                    <span className="truncate text-sm text-text-secondary">{c.category}</span>
                    <span className="shrink-0 font-mono text-sm text-text-tertiary">{c.count}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-text-tertiary">No open reports right now.</p>
            )}

            {pulse && pulse.critical_wards > 0 && (
              <p className="mt-4 flex items-start gap-2 rounded-md border border-status-escalated/30 bg-status-escalated/10 p-3 text-xs text-text-secondary">
                <AlertTriangle size={13} className="mt-px shrink-0 text-status-escalated" aria-hidden="true" />
                <span>{pulse.pulse_alerts.join(' ')}</span>
              </p>
            )}
          </section>
        </div>
      )}

    </div>
  );
};
