import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer } from 'react-leaflet';
import { Bars, Figures, LoadError, Notice, Section, plainButton } from '../../components/ui/kit';
import { StatusMark } from '../../components/ui/StatusBadge';
import { kindName as cardName } from '../../components/app/kinds';
import { isVideo } from '../../components/app/cards';
import { kindName } from '../../components/city/kinds';
import { timeAgo } from '../../lib/time';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, lastAnswer } from '../../lib/api';
import { areaWords, avgUhs, uhsBand, type WardHealthRow } from '../../lib/uhs';
import { HeatmapLayer, type HeatPoint } from '../../components/map/HeatmapLayer';
import { BaseMap } from '../../components/map/BaseMap';
import { ClusteredMarkers } from '../../components/map/ClusteredMarkers';
import type { CityMapItem } from '../../components/city/CityMap';
import type { CityPulse, PublicTicket, Ticket } from '../../lib/types';
import { t } from '../../lib/i18n';
import { getMotion, setMotion } from '../../lib/preferences';
import { isOpenStatus, isOverdue, isResolvedStatus, mapStatusLabel } from '../../lib/ticketStatus';
import { CITY_CENTER, CITY_NAME, CITY_TICKETS_NEAR_URL } from '../../lib/city';
import '../../components/city/city.css';

const CityMap = lazy(() => import('../../components/city/CityMap'));
const can3D = () => !!document.createElement('canvas').getContext('webgl2');

/** Drawing more than this makes the map sluggish. */
const MAX_MARKERS = 500;
const HEAT_WEIGHT: Record<string, number> = { low: 0.4, medium: 0.6, high: 1 };

/** When this tab last received the feed, for the map's own "updated" label. */
let lastLoadedAt: string | null = null;

/** The newest reports that can be drawn. */
const mapReports = (all: PublicTicket[]) => all
  .filter(t => Number.isFinite(t.latitude) && Number.isFinite(t.longitude))
  .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
  .slice(0, MAX_MARKERS);

export const PublicMap: React.FC = () => {
  useDocumentTitle('City map', 'Every open, late and fixed street problem in Navi Mumbai on a 3D map, with a score for each area. No account needed.');
  // The map always shows the whole city, also for signed-in residents.
  const { role } = useAuth();
  const [tickets, setTickets] = useState<PublicTicket[]>(() => mapReports(lastAnswer(CITY_TICKETS_NEAR_URL) ?? []));
  const [wards, setWards] = useState<WardHealthRow[]>(() => lastAnswer('/api/analytics/wards') ?? []);
  const [pulse, setPulse] = useState<(CityPulse & { score_explanation?: string }) | null>(() => lastAnswer('/api/analytics/city-pulse') ?? null);
  /** The photos of the resident's own reports. Nobody else's photos are public. */
  const [own, setOwn] = useState<Ticket[]>(() => (role === 'citizen' && lastAnswer<Ticket[]>('/api/tickets')) || []);
  const [summary, setSummary] = useState<{ open: number; fixed: number; confirmed?: number } | null>(() => lastAnswer('/api/analytics/summary') ?? null);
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
    if (role !== 'citizen') return;
    apiFetch('/api/tickets').then(res => (res.ok ? res.json() : [])).then(setOwn).catch(() => { /* extra: the cards show words instead */ });
  }, [role]);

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
          || (statusFilter === 'late' && isOverdue(t))
          || (statusFilter === 'fixed' && isResolvedStatus(t.status))
          || t.status === statusFilter)
        && (categoryFilter === 'all' || t.category === categoryFilter)
      ),
    [tickets, statusFilter, categoryFilter]
  );

  const photos = useMemo(() => new Map(own.flatMap(r => (r.original_media_url && !isVideo(r.original_media_url) ? [[r.id, r.original_media_url] as const] : []))), [own]);

  const items: CityMapItem[] = useMemo(
    () =>
      shown.map(r => ({
        id: r.id,
        category: r.category,
        weight: HEAT_WEIGHT[r.severity] ?? 0.6,
        open: isOpenStatus(r.status),
        late: isOverdue(r),
        lat: r.latitude,
        lng: r.longitude,
        status: r.status,
        label: `${kindName(r.category)}, ${mapStatusLabel(r.status)}${isOverdue(r) ? t(', past its deadline') : ''}`,
        name: cardName(r.category),
        photo: photos.get(r.id),
        popup: (
          <div className="space-y-2.5">
            {photos.has(r.id) && <img src={photos.get(r.id)} alt={t('Your photo')} className="mb-4 aspect-[3/2] w-full object-cover" />}
            <p className="text-xl font-semibold leading-tight">{kindName(r.category)}</p>
            {r.description && <p className="city-hand">{r.description.length > 160 ? `${r.description.slice(0, 160)}…` : r.description}</p>}
            <p className="flex flex-wrap items-center gap-2 font-semibold"><StatusMark status={r.status} />{mapStatusLabel(r.status)}{isOverdue(r) && <span className="marked">{t('Past its deadline')}</span>}</p>
            <p className="text-base text-muted">{t('Sent {when}', { when: timeAgo(r.created_at) })}</p>
            <Link to={photos.has(r.id) ? `/citizen/report/${r.id}` : `/r/${r.id}`} className="btn btn-sm btn-main !mt-4">{t('Open the report')}</Link>
          </div>
        ),
      })),
    [shown, photos]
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

  if (error && !updatedAt) return <LoadError title={t('The live map did not load')} message={error} onRetry={loadData} />;

  const openNear = (lat: number, lng: number) => tickets.filter(r => isOpenStatus(r.status) && Math.hypot((r.latitude - lat) * 110650, (r.longitude - lng) * 105200) <= 100).length;
  const alerts = pulse?.pulse_alerts ?? [];
  /** Each city body once, with its numbers. */
  const bodies = [...new Map(wards.flatMap(w => (w.civic_body ? [[w.civic_body, w.helplines] as const] : [])))];
  const picks: [string, string, number][] = [
    ['all', t('All'), tickets.length],
    ['open', t('Open'), tickets.filter(r => isOpenStatus(r.status)).length],
    ['late', t('Late'), tickets.filter(r => isOverdue(r)).length],
    ['fixed', t('Fixed'), tickets.filter(r => isResolvedStatus(r.status)).length],
  ];
  const lead = !updatedAt ? t('Loading the live map')
    : tickets.length === 0 ? t('No reports yet. If something is broken, report it and it will appear here.')
    : !summary ? t('Every card stands where the problem is.')
    : summary.open === 1 ? t('1 problem is open in {city}. Every card stands where the problem is.', { city: CITY_NAME })
    : t('{n} problems are open in {city}. Every card stands where the problem is.', { n: summary.open, city: CITY_NAME });
  const filters = (
    <>
      <div role="group" aria-label={t('Show')} className="flex gap-[1.3em]">
        {picks.map(([value, label, n]) => <button key={value} type="button" aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)}>{label} <span className="tnum">{n}</span></button>)}
      </div>
      <select aria-label={t('Type of problem')} value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
        <option value="all">{t('Every type')}</option>
        {categories.map(c => <option key={c} value={c}>{kindName(c)}</option>)}
      </select>
      <select aria-label={t('Stage')} value={statusesPresent.includes(statusFilter) ? statusFilter : ''} onChange={e => setStatusFilter(e.target.value || 'all')}>
        <option value="">{t('Any stage')}</option>
        {statusesPresent.map(v => <option key={v} value={v}>{mapStatusLabel(v)}</option>)}
      </select>
    </>
  );
  const heatSwitch = <button type="button" aria-pressed={showHeatmap} onClick={() => setShowHeatmap(!showHeatmap)}>{t('Heat map')}</button>;

  return (
    <>
      <section aria-label={t('Map of reports in {city}', { city: CITY_NAME })} className="city on-forest">
        {in3D ? (
          <Suspense fallback={null}>
            <CityMap
              items={items} heat={showHeatmap} moving={moving} lead={lead} filters={filters} onFail={() => setIn3D(false)}
              openNear={openNear} canReport={!role || role === 'citizen'}
              switches={<>{heatSwitch}<button type="button" aria-pressed={moving} onClick={() => { setMotion(!moving); setMoving(!moving); }}>{t('Animation')}</button></>}
            />
          </Suspense>
        ) : (
          <>
            <div className="city-map city-flat on">
              <MapContainer center={[CITY_CENTER.lat, CITY_CENTER.lng]} zoom={12} zoomControl={false} className="h-full w-full" scrollWheelZoom={false}>
                <BaseMap />
                {showHeatmap && <HeatmapLayer points={heatPoints} visible={showHeatmap} />}
                <ClusteredMarkers items={items} />
              </MapContainer>
            </div>
            <div aria-hidden="true" className="city-shade city-shade-flat" />
            <div className="city-say"><h1>{t('{place}, right now', { place: CITY_NAME })}</h1><p>{lead}</p></div>
            <div className="city-foot">{filters}<span className="city-end">{heatSwitch}</span></div>
          </>
        )}
      </section>

      <div className="mx-auto max-w-[1480px] space-y-16 px-[clamp(20px,3.5vw,56px)] pb-24 pt-10">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-muted">
        <ul className="flex flex-wrap items-center gap-x-6 gap-y-2">
          {[['bg-forest', 'Open'], ['bg-pink', 'Past its deadline'], ['bg-sage', 'Fixed']].map(([color, label]) => (
            <li key={label} className="flex items-center gap-2"><span aria-hidden="true" className={`h-3 w-5 ${color}`} />{t(label)}</li>
          ))}
          <li>{t('A number means that many reports are close together.')}</li>
        </ul>
        {updatedAt && (
          <p role="status" className="flex items-center gap-3">
            {t('Showing {n} of {all}, updated {when}', { n: shown.length, all: tickets.length, when: timeAgo(updatedAt) })}
            <button type="button" onClick={loadData} disabled={loading} className="link text-ink">{loading ? t('Refreshing…') : t('Refresh')}</button>
          </p>
        )}
      </div>
      {error && (
        <Notice role="alert" action={<button type="button" onClick={loadData} className={plainButton}>{t('Try again')}</button>}>
          {t('Could not refresh. This is from {when}.', { when: timeAgo(updatedAt) })}
        </Notice>
      )}

      {alerts.length > 0 && <Notice late title={t('Needs attention')}>{alerts.map(alert => <p key={alert}>{alert}</p>)}</Notice>}

      <Figures items={[
        { label: t('Open now'), value: summary?.open },
        { label: t('Fixed'), value: summary?.fixed, note: summary && t('{n} confirmed by residents', { n: summary.confirmed ?? 0 }) },
        { label: t('City score'), value: updatedAt ? (cityScore === null ? '?' : cityScore.toFixed(0)) : null, note: updatedAt && (cityScore === null ? t('No score yet') : t('Out of 100, higher is better')) },
        { label: t('Areas covered'), value: updatedAt ? wards.length : null },
      ]} />

      {wards.length > 0 && (
        <div className="grid gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Section title={t('Area by area')} note={<>{t('Half of the score is the share of reports that are fixed, half is the share that are not late.')} {t('An area gets a score once it has {n} reports.', { n: 5 })} {t('Area edges are approximate, not official ward lines.')}</>}>
            <ul className="border-t-[1.5px] border-sage">
              {wards.map(w => {
                const band = uhsBand(w.uhs_score);
                return (
                  <li key={w.id} className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-4 border-b border-line py-4">
                    <span className="font-display text-[2rem] leading-none tnum">{w.uhs_score === null ? <span className="text-sage">?</span> : w.uhs_score.toFixed(0)}</span>
                    <div>
                      <p><strong>{w.name}</strong> <span className={band.critical ? 'marked' : 'text-muted'}>{areaWords(w)}</span></p>
                      {w.civic_body && <p className="text-sm text-muted">{w.civic_body}</p>}
                      {w.note && <p className="text-sm text-muted">{w.note}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Section>
          <div className="space-y-14">
          <Section title={t('What is open most')}>
            <Bars rows={(pulse?.trending_categories ?? []).map(c => ({ label: kindName(c.category), value: c.count }))} empty={t('No open reports right now.')} />
          </Section>
          <Section title={t('Whom to call')}>
            <ul className="border-t-[1.5px] border-sage">
              {bodies.map(([name, helplines]) => (
                <li key={name} className="border-b border-line py-4">
                  <p className="font-semibold">{name}</p>
                  <p className="mt-2 flex flex-wrap gap-2">{helplines.map(n => <a key={n} href={`tel:${n}`} className="btn btn-sm tnum">{t('Call')} {n}</a>)}</p>
                </li>
              ))}
            </ul>
          </Section>
          </div>
        </div>
      )}
      </div>
    </>
  );
};
