import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera } from 'lucide-react';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { EmptyState } from '../../components/ui/EmptyState';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useToast } from '../../components/ui/Toast';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiUpload } from '../../lib/api';
import { statusLabel } from '../../lib/ticketStatus';
import { formatWhen, plural } from '../../lib/time';
import {
  ApiError, apiJson, apiJsonSlow, byUrgency, canSupervise, directionsUrl, isOverdue, mediaSrc, priorityLevel,
  shortId, useLoad, type Me, type StaffTicket,
} from '../../lib/staff';
import { Messages } from '../../components/app/Messages';
import { CorrectType, Evidence, ResidentWords } from '../dept/TicketPanel';
import { LoadError, Notice, Page, RefreshError, Spinner, plainButton } from '../../components/ui/kit';

type StatusFilter = 'todo' | 'assigned' | 'in_progress' | 'needs_review';

const FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'todo', label: 'To do' },
  { key: 'assigned', label: 'Assigned' },
  { key: 'in_progress', label: 'In progress' },
  { key: 'needs_review', label: 'Being checked' },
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
  useDocumentTitle('Queue');
  const { toast } = useToast();
  const [chosen, setChosen] = useState<string | null>(null);
  const jobRef = useRef<HTMLElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<StatusFilter>('todo');
  const [busy, setBusy] = useState<{ id: string; what: string } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(loadDrafts);
  const [confirming, setConfirming] = useState<string | null>(null);
  /** What the repair check said about reports closed during this visit. */
  const [results, setResults] = useState<StaffTicket[]>([]);

  const { data, error, loading, reload } = useLoad(async get => {
    const [me, queue] = await Promise.all([
      get<Me>('/api/me'),
      get<StaffTicket[]>('/api/officers/queue'),
    ]);
    return { me, queue: [...queue].sort(byUrgency), at: new Date() };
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
      toast({ type: 'success', title: 'Work started', message: 'The resident can now see that you are on it.' });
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
      setDraft(id, { error: `Not sent: ${message}` });
    } finally {
      setConfirming(null);
      setBusy(null);
      reload();
    }
  };

  const tickets = data?.queue ?? [];
  // A repair that a supervisor is checking is no longer a job to do.
  const todo = tickets.filter(t => t.status !== 'needs_review');
  const inFilter = (key: StatusFilter) => (key === 'todo' ? todo : tickets.filter(t => t.status === key));
  const shown = inFilter(filter);
  // The most urgent job is open until the officer picks another.
  const job = shown.find(t => t.id === chosen) ?? shown[0];

  // Below the two-column width the job sits above the list, so bring it into view.
  useEffect(() => {
    if (chosen && window.innerWidth < 1280) jobRef.current?.scrollIntoView({ block: 'start' });
  }, [chosen]);

  // The answer to a sent repair is above the list, out of sight of the button that sent it.
  useEffect(() => {
    if (results.length) resultsRef.current?.scrollIntoView({ block: 'center' });
  }, [results]);

  if (loading) return <Spinner label="Loading your queue" shape={['job']} />;
  if (!data) return <LoadError title="Your queue did not load" message={error!} onRetry={reload} />;

  const late = todo.filter(t => isOverdue(t)).length;

  return (
    <Page
      title={todo.length === 0 ? 'Your queue is clear' : `${plural(todo.length, 'job')} to do${late ? `, ${late} late` : ''}`}
      lead={todo.length === 0 ? 'New jobs appear here once they are assigned to you.' : 'Highest priority first, then the closest deadline.'}
    >
      <RefreshError error={error} onRetry={reload} />

      {results.length > 0 && <div ref={resultsRef} className="space-y-3">{results.map(t => (
        <Notice
          key={t.id}
          title={`${t.category} ${shortId(t.id)}: ${t.status === 'verified' ? 'repair checked and closed'
            : t.status === 'needs_review' ? 'sent to a supervisor, not closed yet' : statusLabel(t.status)}`}
          action={<button type="button" onClick={() => setResults(prev => prev.filter(r => r.id !== t.id))} className={plainButton}>Dismiss</button>}
        >
          {t.verification_reason}
        </Notice>
      ))}</div>}

      {tickets.length === 0 ? (
        canSupervise(data.me.role) && <Link to="/dept" className="btn">Assign and check work for the department</Link>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-10 xl:grid-cols-[400px_minmax(0,1fr)]">
          <section aria-label="Your jobs" className="order-2 xl:order-1">
            <div role="group" aria-label="Filter jobs" className="segmented max-w-full overflow-x-auto">
              {FILTERS.map(f => (
                <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)} className="!gap-1.5 !px-3">
                  {f.label} <span className="tnum">{inFilter(f.key).length}</span>
                </button>
              ))}
            </div>
            {shown.length === 0 ? (
              <EmptyState title="Nothing here" message="Choose another filter to see the rest of your jobs." />
            ) : (
              <ul className="mt-4 divide-y divide-line">
                {shown.map(t => {
                  const current = t.id === job?.id;
                  return (
                    <li key={t.id}>
                      <button type="button" aria-current={current || undefined} onClick={() => setChosen(t.id)}
                        className="group relative w-full py-4 pl-6 pr-2 text-left">
                        <span aria-hidden="true" className={`absolute left-0 top-[1.55rem] h-3 w-3 rounded-full bg-pink transition-transform duration-300 ${current ? 'scale-100' : 'scale-0'}`} />
                        <span className={`block text-lg font-semibold underline-offset-4 group-hover:underline ${current ? '' : 'text-ink/80'}`}>{t.category}</span>
                        <span className="block truncate text-muted">{t.description}</span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                          <StatusBadge ticket={t} hideFlag />
                          <SlaCountdown expectedResolutionAt={t.expected_resolution_at} status={t.status} />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-6 text-sm text-muted">Refreshes every 15 seconds. Last updated {data.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.</p>
          </section>

          {job && (
            <article ref={jobRef} key={job.id} data-ticket={job.id} aria-label={`${job.category} ${shortId(job.id)}`}
              className="order-1 animate-fade-in scroll-mt-6 xl:sticky xl:top-8 xl:order-2 xl:self-start">
              <Job
                ticket={job}
                draft={drafts[job.id]}
                working={busy?.id === job.id ? busy.what : null}
                disabled={busy !== null}
                onStart={() => startWork(job.id)}
                onPhoto={file => uploadPhoto(job.id, file)}
                onLink={link => setDraft(job.id, { link })}
                onSend={() => setConfirming(job.id)}
                onCorrected={reload}
              />
            </article>
          )}
        </div>
      )}

      <ConfirmModal
        isOpen={confirming !== null}
        onClose={() => setConfirming(null)}
        onConfirm={() => confirming && resolve(confirming)}
        confirmLoading={busy?.what === 'resolve'}
        variant="warning"
        title="Send this repair?"
        description="The photo is compared with the report. If it matches, the report closes. If not, a supervisor looks at it. You cannot undo this."
        confirmLabel="Yes, send it"
        cancelLabel="Keep working"
      />
    </Page>
  );
};

interface JobProps {
  ticket: StaffTicket;
  draft?: Draft;
  working: string | null;
  disabled: boolean;
  onStart: () => void;
  onPhoto: (file: File) => void;
  onLink: (link: string) => void;
  onSend: () => void;
  onCorrected: () => void;
}

/** The job being worked on, in the order it happens: go there, start, send the photo. */
const Job: React.FC<JobProps> = ({ ticket, draft, working, disabled, onStart, onPhoto, onLink, onSend, onCorrected }) => {
  const ready = Boolean(draft?.key || draft?.link?.trim());
  const checking = ticket.status === 'needs_review';
  const started = ticket.status !== 'assigned' && ticket.status !== 'reported';
  const photo = ticket.original_media_url;
  const step = 'grid grid-cols-[44px_minmax(0,1fr)] py-5';
  const number = 'font-display text-[1.75rem] leading-none text-forest';
  return (
    <>
      <div className="grid gap-x-8 gap-y-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {photo ? (
          /\.(mp4|mov|webm)(\?|$)/i.test(photo)
            ? <video src={mediaSrc(photo)} controls className="aspect-[4/3] w-full rounded-2xl bg-sage/25 object-cover" />
            : (
              <a href={mediaSrc(photo)} target="_blank" rel="noreferrer" className="block rounded-2xl">
                <img src={mediaSrc(photo)} alt="Reported problem, open full size" className="aspect-[4/3] w-full rounded-2xl bg-sage/25 object-cover" />
              </a>
            )
        ) : <p className="grid aspect-[4/3] place-items-center rounded-2xl bg-sage/25 text-muted">No photo was sent</p>}
        <div className="space-y-4">
          <div>
            <h2 className="text-[2rem]">{ticket.category}</h2>
            <p className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
              <StatusBadge ticket={ticket} hideFlag />
              <SlaCountdown expectedResolutionAt={ticket.expected_resolution_at} status={ticket.status} />
            </p>
          </div>
          <p className="text-lg">{ticket.description}</p>
          <ResidentWords ticket={ticket} />
          <p className="text-muted">
            <span className="font-semibold text-ink">{priorityLevel(ticket.priority_score)} priority.</span> {ticket.priority_reason}
          </p>
          {ticket.voice_note_url && <audio controls src={mediaSrc(ticket.voice_note_url)} aria-label="Resident's voice note" className="h-10 w-full" />}
          <p className="text-sm text-muted">
            {shortId(ticket.id)}, reported {formatWhen(ticket.created_at)}{ticket.escalated_at && ', raised as late'}.{' '}
            <Link to={`/shared/trace/${ticket.id}`} className="link">Watch the agents</Link>
          </p>
          <CorrectType ticket={ticket} onDone={onCorrected} />
        </div>
      </div>

      {checking ? (
        <div className="mt-8 space-y-6">
          <Notice title="A supervisor is checking this repair">{ticket.verification_reason}</Notice>
          <Evidence ticket={ticket} />
        </div>
      ) : ticket.verification_reason && (
        <div className="mt-6"><Notice title={ticket.resident_verdict === 'not_fixed' ? 'The resident says it is not fixed' : 'The last repair photo did not pass'}>{ticket.verification_reason}</Notice></div>
      )}

      <ol className="mt-8 divide-y divide-line border-y-[1.5px] border-sage">
        <li className={step}>
          <span aria-hidden="true" className={number}>1</span>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-semibold">Go there</h3>
              <p className="text-sm text-muted tnum">{ticket.latitude.toFixed(4)}, {ticket.longitude.toFixed(4)}</p>
            </div>
            <a href={directionsUrl(ticket)} target="_blank" rel="noreferrer" className="btn">Directions</a>
          </div>
        </li>
        {!checking && <li className={step}>
          <span aria-hidden="true" className={number}>2</span>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-semibold">{started ? 'Work started' : 'Start work'}</h3>
              <p className="text-sm text-muted">{started ? 'The resident can see that you are on it.' : 'Lets the resident know that you are on it.'}</p>
            </div>
            {!started && (
              <button type="button" onClick={onStart} disabled={disabled} className={`btn ${ready ? '' : 'btn-main'}`}>
                {working === 'start' ? 'Starting…' : 'Start work'}
              </button>
            )}
          </div>
        </li>}
        <li className={step}>
          <span aria-hidden="true" className={number}>{checking ? 2 : 3}</span>
          <div>
            <h3 className="text-lg font-semibold">{checking ? 'Send a better photo, if you have one' : 'Send a photo of the repair'}</h3>
            <p className="text-sm text-muted">Take it from the same spot. It is compared with the report before it closes.</p>
            {draft?.preview && <img src={mediaSrc(draft.preview)} alt="Repair photo ready to send" className="mt-4 h-40 rounded-xl object-cover" />}
            {draft?.error && <p role="alert" className="mt-4"><span className="marked">{draft.error}</span></p>}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <label className="btn cursor-pointer focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-forest">
                <Camera size={18} aria-hidden="true" />
                {working === 'upload' ? 'Uploading…' : draft?.key ? 'Choose another photo' : 'Add the photo'}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  disabled={disabled}
                  onChange={e => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) onPhoto(file);
                  }}
                />
              </label>
              {!draft?.key && (
                <input
                  type="url"
                  aria-label={`Repair photo link for report ${shortId(ticket.id)}`}
                  placeholder="Or paste a photo link"
                  value={draft?.link ?? ''}
                  onChange={e => onLink(e.target.value)}
                  className="field !w-60"
                />
              )}
              <button type="button" onClick={onSend} disabled={!ready || disabled} className={`btn ${ready || started ? 'btn-main' : ''}`}>
                {working === 'resolve' ? 'Checking the repair…' : 'Send repair'}
              </button>
            </div>
          </div>
        </li>
      </ol>

      <section aria-label="Messages with the resident" className="mt-8">
        <h3 className="mb-3 text-lg font-semibold">Messages with the resident</h3>
        <Messages ticketId={ticket.id} staff />
      </section>
    </>
  );
};
