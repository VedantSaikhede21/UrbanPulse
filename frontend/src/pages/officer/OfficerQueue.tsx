import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, Calendar, Camera, CheckCircle2, Filter, MapPin, PlayCircle, ShieldAlert, Wrench, RotateCcw,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { SkeletonCard } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { Breadcrumbs } from '../../components/ui/Breadcrumbs';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import { useToast } from '../../components/ui/Toast';
import { useBreadcrumbs } from '../../hooks/useBreadcrumbs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiUpload } from '../../lib/api';
import { statusLabel } from '../../lib/ticketStatus';
import {
  ApiError, apiJson, apiJsonSlow, byUrgency, canSupervise, directionsUrl, isOverdue, mediaSrc, priorityLevel,
  shortId, useLoad, type Me, type StaffTicket,
} from '../../lib/staff';
import { Evidence } from '../dept/TicketPanel';
import { StatusBadge } from '../dept/ui';

type StatusFilter = 'all' | 'reported' | 'assigned' | 'in_progress';

const FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'reported', label: 'Reported' },
  { key: 'assigned', label: 'Assigned' },
  { key: 'in_progress', label: 'In Progress' },
];

/** A repair photo that is chosen or uploaded but not yet accepted by the server. */
interface Draft {
  key?: string;
  preview?: string;
  link?: string;
  error?: string;
}

const DRAFTS_KEY = 'urbanpulse.closure_drafts';

function loadDrafts(): Record<string, Draft> {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFTS_KEY) || '{}');
  } catch {
    return {};
  }
}

export const OfficerQueue: React.FC = () => {
  useDocumentTitle('Officer Queue');
  const { toast } = useToast();
  const breadcrumbs = useBreadcrumbs();
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [busy, setBusy] = useState<{ id: string; what: string } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(loadDrafts);
  const [confirming, setConfirming] = useState<string | null>(null);
  /** What the repair check said about tickets closed during this visit. */
  const [results, setResults] = useState<StaffTicket[]>([]);

  const { data, error, loading, reload } = useLoad(async () => {
    const [me, queue, all] = await Promise.all([
      apiJson<Me>('/api/me'),
      apiJson<StaffTicket[]>('/api/officers/queue'),
      apiJson<StaffTicket[]>('/api/tickets'),
    ]);
    return {
      me,
      queue: [...queue].sort(byUrgency),
      // The queue endpoint only carries open work, so repairs that failed the check come from the full list.
      waiting: all.filter(t => t.status === 'needs_review' && t.assigned_officer_id === me.id),
      at: new Date(),
    };
  }, 15_000);

  // Kept outside React state too, so a reload or a failed request never costs the officer the photo.
  const setDraft = (id: string, patch: Draft | null) => setDrafts(prev => {
    const next = { ...prev };
    if (patch) next[id] = { ...next[id], ...patch };
    else delete next[id];
    try {
      sessionStorage.setItem(DRAFTS_KEY, JSON.stringify(next));
    } catch { /* storage unavailable: the draft lasts until the page closes */ }
    return next;
  });

  const startWork = async (id: string) => {
    setBusy({ id, what: 'start' });
    try {
      await apiJson(`/api/tickets/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'in_progress' }) });
      toast({ type: 'success', title: 'Work started', message: 'Ticket moved to In Progress.' });
      await reload();
    } catch (err) {
      toast({ type: 'error', title: 'Could not start work', message: (err as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const uploadPhoto = async (id: string, file: File) => {
    setBusy({ id, what: 'upload' });
    setDraft(id, { error: undefined });
    try {
      const res = await apiUpload(`/api/tickets/${id}/closure-media`, file);
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(typeof body?.detail === 'string' ? body.detail : `Upload failed (${res.status})`);
      const key: string | undefined = body?.key ?? body?.closure_media_url;
      if (!key) throw new Error('The upload did not return a file reference.');
      setDraft(id, { key, preview: body.url ?? body.closure_media_url, link: undefined });
    } catch (err) {
      setDraft(id, { error: `Photo not uploaded: ${(err as Error).message}` });
    } finally {
      setBusy(null);
    }
  };

  const resolve = async (id: string) => {
    const media = drafts[id]?.key ?? drafts[id]?.link?.trim();
    if (!media || busy) return;
    setBusy({ id, what: 'resolve' });
    setDraft(id, { error: undefined });
    try {
      const ticket = await apiJsonSlow<StaffTicket>(`/api/tickets/${id}/resolve`, { closure_media_url: media });
      setResults(prev => [ticket, ...prev.filter(t => t.id !== id)]);
      setDraft(id, null);
    } catch (err) {
      const message = err instanceof ApiError ? err.message
        : 'No answer from the server. The repair check may still be running; refresh in a moment before trying again.';
      setDraft(id, { error: `Not resolved: ${message}` });
    } finally {
      setConfirming(null);
      setBusy(null);
      reload();
    }
  };

  const tickets = data?.queue ?? [];
  const waiting = (data?.waiting ?? []).filter(t => !results.some(r => r.id === t.id));
  const shown = filter === 'all' ? tickets : tickets.filter(t => t.status === filter);

  if (loading) {
    return (
      <div className="p-6 max-w-6xl mx-auto min-h-screen" role="status" aria-label="Loading your queue">
        <div className="space-y-4">{Array.from({ length: 3 }).map((_, i) => <SkeletonCard key={i} />)}</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col items-center justify-center space-y-4 p-6 text-center">
        <ShieldAlert size={24} className="text-status-progress" aria-hidden="true" />
        <h2 className="text-lg font-semibold">We could not load your queue</h2>
        <p className="max-w-md text-sm text-text-secondary">{error}</p>
        <button type="button" onClick={reload} className="focus-ring inline-flex h-11 items-center gap-1.5 rounded-lg bg-brand-lime px-5 text-sm font-semibold text-background">
          <RotateCcw size={14} aria-hidden="true" /> Try again
        </button>
      </div>
    );
  }

  const overdueCount = tickets.filter(t => isOverdue(t)).length;

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 min-h-screen">
      <Breadcrumbs items={breadcrumbs} />
      <div className="border-b border-border-default pb-6">
        <h1 className="text-2xl font-serif italic font-bold">Field Officer Work Queue</h1>
        <p className="text-text-tertiary text-xs mt-1">
          {tickets.length} open ticket{tickets.length === 1 ? '' : 's'} assigned to you
          {overdueCount > 0 && <span className="text-status-escalated"> · {overdueCount} overdue</span>}
          . Highest priority first, then closest deadline.
        </p>
      </div>

      {error && (
        <div role="alert" className="bg-status-escalated/10 border border-status-escalated/30 text-status-escalated text-sm px-4 py-3 rounded flex items-center gap-2">
          <AlertTriangle size={14} aria-hidden="true" /> Refresh failed: {error} Showing the last list received.
        </div>
      )}

      {results.map(t => (
        <div key={t.id} role="status" className={`rounded-lg border p-4 text-sm flex items-start gap-3 ${
          t.status === 'verified' ? 'border-status-resolved/30 bg-status-resolved/10' : 'border-status-progress/30 bg-status-progress/10'
        }`}>
          {t.status === 'verified'
            ? <CheckCircle2 size={18} className="text-status-resolved shrink-0" />
            : <AlertTriangle size={18} className="text-status-progress shrink-0" />}
          <div className="flex-1">
            <p className="font-semibold">
              {t.category} {shortId(t.id)}:{' '}
              {t.status === 'verified' ? 'repair verified'
                : t.status === 'needs_review' ? 'sent for review, not closed yet'
                : statusLabel(t.status)}
            </p>
            {t.verification_reason && <p className="text-text-secondary text-xs mt-1">{t.verification_reason}</p>}
          </div>
          <button type="button" onClick={() => setResults(prev => prev.filter(r => r.id !== t.id))} className="focus-ring text-xs text-text-tertiary">
            Dismiss
          </button>
        </div>
      ))}

      {waiting.length > 0 && (
        <section aria-label="Waiting for review" className="space-y-3">
          <h2 className="text-sm font-semibold">Waiting for review ({waiting.length})</h2>
          {waiting.map(t => (
            <div key={t.id} className="bg-surface-card border border-status-progress/30 rounded-xl p-4 space-y-3">
              <p className="text-sm font-semibold">{t.category} <span className="font-mono text-xs text-text-tertiary">{shortId(t.id)}</span></p>
              <p className="text-xs text-status-progress">{t.verification_reason || 'A supervisor has to check the repair photo.'}</p>
              <Evidence ticket={t} />
            </div>
          ))}
        </section>
      )}

      {tickets.length > 0 && (
        <div className="flex items-center gap-1.5 border-b border-border-default pb-3">
          <Filter size={14} className="text-text-tertiary" />
          {FILTERS.map(f => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={`focus-ring text-xs font-mono px-3 py-1 rounded transition-colors ${
                filter === f.key ? 'bg-brand-lime text-background font-semibold' : 'text-text-secondary hover:text-foreground'
              }`}
            >
              {f.label} ({f.key === 'all' ? tickets.length : tickets.filter(t => t.status === f.key).length})
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 ? (
        <>
          <EmptyState
            icon={CheckCircle2}
            title={filter === 'all' ? 'No open tickets in your queue' : `No ${statusLabel(filter).toLowerCase()} tickets`}
            message="Tickets appear here once they are assigned to you."
          />
          {canSupervise(data.me.role) && (
            <p className="text-center text-sm">
              <Link to="/dept" className="text-brand-lime underline">Assign and review tickets on the Department Overview</Link>
            </p>
          )}
        </>
      ) : (
        <div className="space-y-4">
          {shown.map(ticket => {
            const draft = drafts[ticket.id];
            const working = busy?.id === ticket.id ? busy.what : null;
            const ready = Boolean(draft?.key || draft?.link?.trim());
            return (
              <article key={ticket.id} data-ticket={ticket.id}
                className={`bg-surface-card border rounded-xl p-5 space-y-4 ${isOverdue(ticket) ? 'border-status-escalated/40' : 'border-border-default'}`}>
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="space-y-2 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono text-text-tertiary">{shortId(ticket.id)}</span>
                      <Badge type="priority" value={priorityLevel(ticket.priority_score)} />
                      <StatusBadge status={ticket.status} />
                      {isOverdue(ticket) && <span className="text-[10px] font-mono uppercase text-status-escalated">Overdue</span>}
                      {ticket.escalated_at && <span className="text-[10px] font-mono uppercase text-status-escalated">Escalated</span>}
                    </div>
                    <h3 className="font-semibold text-foreground">{ticket.category}</h3>
                    <p className="text-sm text-text-secondary">{ticket.description}</p>
                    {ticket.priority_reason && <p className="text-xs text-text-tertiary italic">{ticket.priority_reason}</p>}
                    {ticket.verification_reason && (
                      <p className="text-xs text-status-progress">Last repair check: {ticket.verification_reason}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-4 text-xs text-text-tertiary">
                      <a href={directionsUrl(ticket)} target="_blank" rel="noreferrer" className="focus-ring flex items-center gap-1 text-brand-lime underline">
                        <MapPin size={12} /> Directions ({ticket.latitude.toFixed(4)}, {ticket.longitude.toFixed(4)})
                      </a>
                      <span className="flex items-center gap-1"><Calendar size={12} /> {new Date(ticket.created_at).toLocaleDateString()}</span>
                      <SlaCountdown expectedResolutionAt={ticket.expected_resolution_at} status={ticket.status} />
                    </div>
                    {ticket.voice_note_url && <audio controls src={mediaSrc(ticket.voice_note_url)} aria-label="Resident's voice note" className="h-9" />}
                  </div>
                  {ticket.original_media_url && (
                    <a href={mediaSrc(ticket.original_media_url)} target="_blank" rel="noreferrer" className="focus-ring shrink-0 rounded">
                      <img src={mediaSrc(ticket.original_media_url)} alt="Reported issue, open full size" className="w-28 h-28 object-cover rounded border border-border-default" />
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-border-default">
                  {(ticket.status === 'assigned' || ticket.status === 'reported') && (
                    <button
                      type="button"
                      onClick={() => startWork(ticket.id)}
                      disabled={busy !== null}
                      className="focus-ring inline-flex items-center gap-1.5 text-xs bg-status-progress/10 text-status-progress border border-status-progress/30 px-3 py-1.5 rounded disabled:opacity-50"
                    >
                      <Wrench size={14} /> {working === 'start' ? 'Starting…' : 'Start Work'}
                    </button>
                  )}
                  <Link to={`/shared/trace/${ticket.id}`} className="focus-ring inline-flex items-center gap-1.5 text-xs bg-brand-soft text-brand-lime border border-brand-lime/20 px-3 py-1.5 rounded">
                    <PlayCircle size={14} /> Agent Trace
                  </Link>
                </div>

                <div className="rounded border border-border-default bg-background/50 p-4 space-y-3">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-text-tertiary">Submit resolution</p>
                  {draft?.preview && (
                    <img src={mediaSrc(draft.preview)} alt="Repair photo ready to submit" className="h-32 rounded border border-border-default object-cover" />
                  )}
                  {draft?.error && <p role="alert" className="text-xs text-status-escalated">{draft.error}</p>}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <label className="focus-within:ring-2 focus-within:ring-brand-lime inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border-default px-4 text-xs font-medium hover:border-brand-lime/40">
                      <Camera size={14} aria-hidden="true" />
                      {working === 'upload' ? 'Uploading photo…' : draft?.key ? 'Choose a different photo' : 'Take / upload repair photo'}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="sr-only"
                        disabled={busy !== null}
                        onChange={e => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) uploadPhoto(ticket.id, file);
                        }}
                      />
                    </label>
                    {!draft?.key && (
                      <input
                        type="url"
                        aria-label={`Repair photo link for ticket ${shortId(ticket.id)}`}
                        placeholder="Or paste a photo link"
                        value={draft?.link ?? ''}
                        onChange={e => setDraft(ticket.id, { link: e.target.value })}
                        className="focus-ring min-h-[44px] flex-1 rounded-lg border border-border-default bg-background px-3 py-2 text-sm"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirming(ticket.id)}
                      disabled={!ready || busy !== null}
                      className="focus-ring inline-flex min-h-[44px] items-center justify-center rounded-lg bg-brand-lime px-4 text-xs font-semibold text-background disabled:opacity-50"
                    >
                      {working === 'resolve' ? 'Checking repair…' : 'Resolve ticket'}
                    </button>
                  </div>
                  <p className="text-caption text-text-quaternary">A repair photo is required. It is checked before the ticket closes.</p>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="text-[11px] text-text-quaternary">
        List refreshes every 15 seconds. Last updated {data.at.toLocaleTimeString()}.
      </div>

      <ConfirmModal
        isOpen={confirming !== null}
        onClose={() => setConfirming(null)}
        onConfirm={() => confirming && resolve(confirming)}
        confirmLoading={busy?.what === 'resolve'}
        variant="warning"
        title="Submit this repair?"
        description="The photo is checked against the report. If the check passes the ticket is closed; otherwise a supervisor reviews it. You cannot undo this."
        confirmLabel="Yes, resolve ticket"
        cancelLabel="Keep working"
      />
    </div>
  );
};
