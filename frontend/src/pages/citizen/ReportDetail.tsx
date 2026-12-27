import React, { useCallback, useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Loader, MapPin, Calendar, AlertTriangle, CheckCircle2, ChevronRight, Image, Mic } from 'lucide-react';
import { MapContainer, Marker } from 'react-leaflet';
import { divIcon } from 'leaflet';
import { apiFetch } from '../../lib/api';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import type { Ticket } from '../../lib/types';
import { BaseMap } from '../../components/map/BaseMap';
import { TicketMedia } from '../../components/ui/TicketMedia';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { isResolvedStatus, statusDescription, statusLabel } from '../../lib/ticketStatus';

const STATIC_MARKER = divIcon({
  className: 'custom-map-marker',
  html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;background:#C6F135;border:2px solid #161616;border-radius:50%;box-shadow:0 0 12px rgba(198,241,53,0.4);transform:translate(-50%,-100%);"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="#0d0d0d" stroke="none"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/></svg></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 28],
});


/** Status-change times, read from the resident's own notifications. */
type EventTimes = Partial<Record<string, string>>;

function formatWhen(iso?: string | null): string {
  return iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';
}

export const ReportDetail: React.FC = () => {
  useDocumentTitle('Report Details');
  const { id } = useParams<{ id: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [problem, setProblem] = useState<'missing' | 'offline' | null>(null);
  const [events, setEvents] = useState<EventTimes>({});
  const [address, setAddress] = useState<string | null>(null);
  const [originalVisible, setOriginalVisible] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/tickets/${id}`);
      if (res.status === 404) {
        setProblem('missing');
        return;
      }
      if (!res.ok) throw new Error('ticket');
      setTicket(await res.json());
      setProblem(null);
    } catch {
      setProblem('offline');
      return;
    }
    try {
      const res = await apiFetch('/api/notifications');
      if (!res.ok) return;
      const rows: { ticket_id: string; title?: string; timestamp?: string }[] = await res.json();
      const times: EventTimes = {};
      // Newest first, so the last write per step is the first time it happened.
      for (const row of rows) {
        const step = row.title?.split(' · ')[1]?.replace(/ /g, '_');
        if (row.ticket_id === id && step && row.timestamp) times[step] = row.timestamp;
      }
      setEvents(times);
    } catch {
      // The timeline still works from the status, only without times.
    }
  }, [id]);

  useEffect(() => {
    setTicket(null);
    setProblem(null);
    setEvents({});
    load();
  }, [load]);

  useAutoRefresh(load, 15000);

  const [retrying, setRetrying] = useState(false);
  const [retryFailed, setRetryFailed] = useState(false);
  const retrySorting = async () => {
    setRetrying(true);
    setRetryFailed(false);
    try {
      const res = await apiFetch(`/api/tickets/${id}/retry-triage`, { method: 'POST' });
      if (!res.ok) throw new Error('retry');
      setTicket(await res.json());
    } catch {
      setRetryFailed(true);
    } finally {
      setRetrying(false);
    }
  };

  const lat = ticket?.latitude;
  const lng = ticket?.longitude;
  useEffect(() => {
    setAddress(null);
    if (lat === undefined || lng === undefined) return;
    let cancelled = false;
    apiFetch(`/api/geocode/reverse?latitude=${lat}&longitude=${lng}`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (!cancelled) setAddress(data?.address ?? null); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [lat, lng]);

  // A duplicate often points at another resident's report, which is private.
  const originalId = ticket?.is_duplicate ? ticket.duplicate_of_id : null;
  useEffect(() => {
    setOriginalVisible(false);
    if (!originalId) return;
    apiFetch(`/api/tickets/${originalId}`)
      .then(res => setOriginalVisible(res.ok))
      .catch(() => {});
  }, [originalId]);

  if (!ticket) {
    if (!problem) {
      return (
        <div role="status" className="py-20 flex flex-col items-center justify-center space-y-3 text-gray-400">
          <Loader className="animate-spin text-brand-lime" size={24} />
          <span className="text-xs font-mono">Loading report tracking data...</span>
        </div>
      );
    }
    return (
      <div role="alert" className="p-6 text-center text-gray-400 space-y-3">
        <AlertTriangle className="mx-auto text-status-progress" />
        <p className="text-sm">
          {problem === 'missing'
            ? 'We could not find this report on your account.'
            : 'We could not load this report. Check your connection.'}
        </p>
        {problem === 'offline' && (
          <button type="button" onClick={() => { setProblem(null); load(); }} className="text-brand-lime text-xs underline">
            Try again
          </button>
        )}
        <Link to="/citizen/dashboard" className="text-brand-lime text-xs underline block">Back to Dashboard</Link>
      </div>
    );
  }

  const fixed = isResolvedStatus(ticket.status);
  const review = ticket.status === 'needs_review';
  // How far along the steps below the report is: the index of the current one.
  const current = { reported: 1, assigned: 3, in_progress: 3, needs_review: 4, resolved: 5, verified: 6 }[ticket.status] ?? 0;
  const stages = [
    { label: 'Report received', description: 'Your report was logged.', at: ticket.created_at },
    { label: 'Sorting', description: 'The category, priority and possible duplicates are checked.' },
    { label: 'Officer assigned', description: 'Given to the team that handles this kind of issue.', at: events.assigned },
    { label: 'Work in progress', description: 'A field officer works on it.', at: events.in_progress },
    review
      ? { label: 'Waiting for a person to check', description: 'The repair could not be confirmed automatically.', at: events.needs_review }
      : { label: 'Marked fixed', description: ticket.closure_media_url ? 'A repair photo was added.' : 'The work was marked as done.', at: events.resolved },
    { label: 'Verified and closed', description: 'The repair was checked and the report closed.', at: events.verified },
  ];

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-8 min-h-screen text-foreground font-sans">
      
      {/* Breadcrumbs */}
      <div className="flex items-center space-x-2 text-[10px] font-mono text-gray-500 uppercase tracking-wider">
        <Link to="/citizen/dashboard" className="hover:text-foreground">Dashboard</Link>
        <ChevronRight size={10} />
        <span className="text-gray-300">Ticket #{ticket.id.slice(0, 8)}</span>
      </div>

      {ticket.ai_degraded && (
        <div
          role="status"
          aria-live="polite"
          data-testid="ai-degraded-banner"
          className="flex items-start gap-3 bg-status-progress/10 border border-status-progress/30 rounded-lg p-4"
        >
          <AlertTriangle size={18} className="text-status-progress mt-0.5 shrink-0" />
          <div className="text-xs">
            <p className="text-status-progress font-semibold mb-0.5">AI is unavailable right now</p>
            <p className="text-status-progress/80 leading-relaxed">
              Reports may be sorted by simple rules instead. Your own category is kept,
              and an officer can correct it.
            </p>
          </div>
        </div>
      )}

      {problem === 'offline' && (
        <p role="status" className="text-xs text-status-progress">Could not refresh. This may be out of date.</p>
      )}

      {ticket.escalated_at && !fixed && (
        <div role="status" className="flex items-start gap-3 rounded-lg border border-status-escalated/30 bg-status-escalated/10 p-4 text-xs">
          <AlertTriangle size={18} className="shrink-0 text-status-escalated" />
          <p>
            <span className="font-semibold text-status-escalated block">Escalated</span>
            This report passed its target time and was raised with the department on {formatWhen(ticket.escalated_at)}.
          </p>
        </div>
      )}

      {(ticket as Ticket & { processing_state?: string }).processing_state === 'failed' && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-status-progress/30 bg-status-progress/10 p-4 text-xs text-status-progress">
          Sorting this report did not finish.
          <button type="button" onClick={retrySorting} disabled={retrying} className="underline disabled:opacity-50">
            {retrying ? 'Trying…' : 'Try sorting again'}
          </button>
          {retryFailed && <span>That did not work. Please try later.</span>}
        </div>
      )}

      {ticket.is_duplicate && (
        <div role="status" className="rounded-lg border border-panel-border bg-panel-card p-4 text-xs text-text-secondary">
          This looks like the same problem as an earlier report, so it is tracked with that one.{' '}
          {originalVisible ? (
            <Link to={`/citizen/report/${ticket.duplicate_of_id}`} className="text-brand-lime underline">Open the earlier report</Link>
          ) : (
            <Link to="/public-map" className="text-brand-lime underline">See it on the city map</Link>
          )}
        </div>
      )}

      {/* Ticket Brief Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-start">
        
        {/* Left Columns - Details */}
        <div className="md:col-span-2 space-y-6">
          <div className="space-y-3">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-xl font-serif italic font-bold text-gray-100">{ticket.category}</h1>
              <StatusBadge ticket={ticket} />
              <span className={`text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 border rounded-full ${ticket.severity === 'high' ? 'text-status-escalated bg-status-escalated/10 border-status-escalated/30' : 'text-status-progress bg-status-progress/10 border-status-progress/30'}`}>
                {ticket.severity} severity
              </span>
              {ticket.expected_resolution_at && !fixed && (
                <span
                  data-testid="sla-promise"
                  className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-0.5 border border-brand-lime/30 bg-brand-soft text-brand-lime rounded-full"
                >
                  <SlaCountdown
                    expectedResolutionAt={ticket.expected_resolution_at}
                    status={ticket.status}
                    variant="compact"
                  />
                </span>
              )}
            </div>
            <p className="text-sm text-text-secondary">{statusDescription(ticket.status)}</p>
            {ticket.description && (
              <p className="text-gray-300 text-xs leading-relaxed bg-panel-card border border-panel-border p-4 rounded-lg">
                {ticket.description}
              </p>
            )}
          </div>

          {/* Media Display */}
          {(ticket.original_media_url || ticket.closure_media_url) && (
            <div className={`grid gap-4 ${ticket.original_media_url && ticket.closure_media_url ? 'sm:grid-cols-2' : ''}`}>
              {([
                [ticket.original_media_url, ticket.closure_media_url ? 'Before: your report' : 'Your photo', 'Photo of the reported problem'],
                [ticket.closure_media_url, fixed ? 'After: repair photo' : 'Repair photo, not yet confirmed', 'Photo of the repair'],
              ] as const).map(([url, title, alt]) => url && (
                <figure key={alt} className="bg-panel-card border border-panel-border rounded-lg overflow-hidden">
                  <figcaption className="flex items-center gap-2 px-4 py-2.5 border-b border-panel-border bg-panel-bg">
                    <Image size={14} className="text-brand-lime" aria-hidden="true" />
                    <span className="text-[10px] font-mono uppercase tracking-widest text-gray-400">{title}</span>
                  </figcaption>
                  <div className="p-3">
                    <TicketMedia url={url} kind="photo" alt={alt} onReload={load} />
                  </div>
                </figure>
              ))}
            </div>
          )}

          {ticket.voice_note_url && (
            <div className="bg-panel-card border border-panel-border rounded-lg p-4 flex items-center gap-3">
              <Mic size={18} className="text-brand-lime shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-mono uppercase tracking-wider text-gray-400 mb-1">Voice Note</p>
                <TicketMedia url={ticket.voice_note_url} kind="audio" alt="Your voice note" onReload={load} />
              </div>
            </div>
          )}

          {/* Map Display */}
          <div className="bg-panel-card border border-panel-border rounded-lg overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-2.5 border-b border-panel-border bg-panel-bg">
              <MapPin size={14} className="text-brand-lime" />
              <span className="text-[10px] font-mono uppercase tracking-widest text-gray-400">Location</span>
            </div>
            <div className="h-48">
              <MapContainer
                key={ticket.id}
                center={[ticket.latitude, ticket.longitude]}
                zoom={15}
                className="w-full h-full"
                scrollWheelZoom={false}
              >
                <BaseMap />
                <Marker position={[ticket.latitude, ticket.longitude]} icon={STATIC_MARKER} title="Reported spot" alt="Reported spot" />
              </MapContainer>
            </div>
            <div className="px-4 py-2 text-[10px] font-mono text-gray-500 border-t border-panel-border">
              {address ?? `${ticket.latitude.toFixed(4)}, ${ticket.longitude.toFixed(4)}`}
            </div>
          </div>

          {/* Details Table */}
          <div className="bg-panel-card border border-panel-border rounded-lg p-5 space-y-4">
            <h3 className="text-xs font-mono uppercase tracking-wider text-gray-400 border-b border-panel-border/60 pb-2">Complaint Info</h3>
            
            <div className="grid grid-cols-2 gap-4 text-xs font-mono">
              <div>
                <span className="text-gray-500 block">Reported Coordinates</span>
                <span className="text-gray-200 mt-0.5 block flex items-center gap-1">
                  <MapPin size={12} className="text-brand-lime" />
                  {ticket.latitude.toFixed(4)}, {ticket.longitude.toFixed(4)}
                </span>
              </div>
              <div>
                <span className="text-gray-500 block">Date Filed</span>
                <span className="text-gray-200 mt-0.5 block flex items-center gap-1">
                  <Calendar size={12} />
                  {new Date(ticket.created_at).toLocaleDateString()}
                </span>
              </div>
              <div>
                <span className="text-gray-500 block">Priority</span>
                <span className="text-white mt-0.5 block font-semibold">Level {ticket.priority_score} / 3</span>
              </div>
              <div>
                <span className="text-gray-500 block">Status</span>
                <span className="text-brand-lime mt-0.5 block font-semibold">{statusLabel(ticket.status)}</span>
              </div>
              {ticket.expected_resolution_at && (
                <div className="col-span-2 border-t border-panel-border/60 pt-3 mt-1">
                  <span className="text-gray-500 block">Target time</span>
                  <span className="mt-0.5 block text-gray-200">{formatWhen(ticket.expected_resolution_at)}</span>
                  {!fixed && (
                    <SlaCountdown
                      expectedResolutionAt={ticket.expected_resolution_at}
                      status={ticket.status}
                      variant="full"
                    />
                  )}
                </div>
              )}
            </div>

            {ticket.priority_reason && (
              <div className="bg-panel-bg p-3 border border-panel-border rounded text-[11px] text-gray-400">
                <span className="font-mono text-gray-500 block mb-1">Priority Assignment Reason</span>
                {ticket.priority_reason}
              </div>
            )}
          </div>
        </div>

        {/* Right Column - Timeline */}
        <div className="bg-panel-card border border-panel-border rounded-lg p-6 space-y-6">
          <div className="flex items-center space-x-2 text-brand-lime border-b border-panel-border/60 pb-3">
            <CheckCircle2 size={16} />
            <h3 className="font-serif italic font-bold text-sm">Resolution Timeline</h3>
          </div>

          <ol className="relative space-y-8 border-l border-panel-border/80 pl-6">
            {stages.map((stage, i) => {
              const isDone = i < current;
              const isActive = i === current;
              return (
                <li key={stage.label} className="relative" aria-current={isActive ? 'step' : undefined}>
                  {/* Node circle indicators */}
                  <div
                    style={{ left: '-31px', top: '2px' }}
                    className={`absolute flex h-4 w-4 items-center justify-center rounded-full border-2 transition-all duration-300 ${
                      isActive
                        ? 'animate-pulse border-brand-lime bg-panel-card'
                        : isDone
                          ? 'border-brand-lime bg-brand-lime'
                          : 'border-border-default bg-panel-card'
                    }`}
                  >
                    {isDone && <CheckCircle2 size={10} className="text-background" aria-hidden="true" />}
                    {isActive && <span className="h-1.5 w-1.5 rounded-full bg-brand-lime" aria-hidden="true" />}
                  </div>

                  <div className="space-y-1">
                    <h4
                      className={`text-body-sm font-semibold ${
                        isActive ? 'text-brand-lime' : isDone ? 'text-foreground' : 'text-text-tertiary'
                      }`}
                    >
                      {stage.label}
                      <span className="sr-only">{isDone ? ' (done)' : isActive ? '' : ' (not yet)'}</span>
                      {isActive && (
                        <span className="ml-2 font-mono text-[10px] uppercase tracking-wider text-brand-lime/80">
                          {review ? 'waiting' : ticket.status === 'in_progress' ? 'happening now' : 'next'}
                        </span>
                      )}
                    </h4>
                    <p className="text-caption text-text-tertiary leading-normal">{stage.description}</p>
                    {(isDone || isActive) && stage.at && (
                      <p className="text-[10px] font-mono text-text-quaternary">{formatWhen(stage.at)}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>

          {(ticket.status === 'verified' || review) && ticket.verification_reason && (
            <div className="bg-panel-bg border border-panel-border rounded p-4 text-[11px] text-text-secondary space-y-1">
              <span className="font-bold uppercase tracking-wider block text-[10px]">
                {review ? 'Why it needs checking' : 'Repair check'}
              </span>
              <p className="leading-relaxed">{ticket.verification_reason}</p>
            </div>
          )}
        </div>

      </div>

    </div>
  );
};
