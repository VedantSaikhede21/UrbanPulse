import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapContainer, Marker } from 'react-leaflet';
import { Check } from 'lucide-react';
import { BaseMap } from '../../components/map/BaseMap';
import { placePin } from '../../components/map/pins';
import { BeforeAfter } from '../../components/ui/BeforeAfter';
import { LoadError, Notice, Page, Section, Spinner, plainButton } from '../../components/ui/kit';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { TicketMedia } from '../../components/ui/TicketMedia';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiFetch, lastAnswer } from '../../lib/api';
import { isResolvedStatus, statusDescription } from '../../lib/ticketStatus';
import { formatWhen } from '../../lib/time';
import type { Ticket } from '../../lib/types';

/** Status-change times, read from the resident's own notifications. */
type EventTimes = Partial<Record<string, string>>;

interface Stage { label: string; detail: string; at?: string | null }

const isVideo = (url: string) => /\.(mp4|mov|webm)(\?|$)/i.test(url);
const PRIORITY = ['', 'Low', 'Medium', 'High'];

/** The whole way of a report, left to right. */
const Journey: React.FC<{ stages: Stage[]; current: number; nowLabel: string }> = ({ stages, current, nowLabel }) => (
  <ol aria-label="The way of this report" className="grid gap-y-0 md:grid-cols-6">
    {stages.map((stage, i) => {
      const done = i < current;
      const now = i === current;
      return (
        <li key={stage.label} aria-current={now ? 'step' : undefined} className="relative pb-7 pl-11 md:pb-0 md:pl-0 md:pr-5">
          {i < stages.length - 1 && (
            <span aria-hidden="true" className={`absolute bottom-0 left-[12.5px] top-3 w-[3px] md:bottom-auto md:left-3 md:right-[-12px] md:top-[12.5px] md:h-[3px] md:w-auto ${done ? 'bg-forest' : 'bg-line'}`} />
          )}
          <span aria-hidden="true" className={`absolute left-0 top-0 grid h-7 w-7 place-items-center rounded-full md:relative ${done ? 'bg-forest text-paper' : now ? 'bg-pink ring-[1.5px] ring-ink' : 'bg-paper ring-2 ring-inset ring-sage'}`}>
            {done && <Check size={16} strokeWidth={3} />}
          </span>
          <p className={`md:mt-3 ${now || done ? 'font-semibold' : 'text-muted'}`}>
            {stage.label}
            <span className="sr-only">{done ? ' (done)' : now ? '' : ' (not yet)'}</span>
          </p>
          {now && <p className="text-sm font-semibold text-forest">{nowLabel}</p>}
          <p className="text-sm text-muted">{stage.detail}</p>
          {(done || now) && stage.at && <p className="text-sm tnum">{formatWhen(stage.at)}</p>}
        </li>
      );
    })}
  </ol>
);

/** From an earlier visit or from the list the person came from. */
const knownTicket = (id?: string): Ticket | null =>
  lastAnswer<Ticket>(`/api/tickets/${id}`) ?? lastAnswer<Ticket[]>('/api/tickets')?.find(t => t.id === id) ?? null;

export const ReportDetail: React.FC = () => {
  useDocumentTitle('Report');
  const { id } = useParams<{ id: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(() => knownTicket(id));
  const [problem, setProblem] = useState<'missing' | 'offline' | null>(null);
  const [events, setEvents] = useState<EventTimes>({});
  const [address, setAddress] = useState<string | null>(null);
  const [originalVisible, setOriginalVisible] = useState(false);
  const [sliderFailed, setSliderFailed] = useState(false);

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
      // The journey still works from the status, only without times.
    }
  }, [id]);

  useEffect(() => {
    setTicket(knownTicket(id));
    setProblem(null);
    setEvents({});
    setSliderFailed(false);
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
    if (!problem) return <Spinner label="Loading the report" />;
    if (problem === 'offline') {
      return <LoadError title="The report did not load" message="Check your connection and try again." onRetry={() => { setProblem(null); load(); }} />;
    }
    return (
      <Page narrow title="This report is not on your account" lead="The link may be old, or it belongs to someone else.">
        <Link to="/citizen" className="btn btn-main">See your reports</Link>
      </Page>
    );
  }

  const fixed = isResolvedStatus(ticket.status);
  const review = ticket.status === 'needs_review';
  // How far along the journey the report is: the index of the current step.
  const current = { reported: 1, assigned: 3, in_progress: 3, needs_review: 4, resolved: 5, verified: 6 }[ticket.status] ?? 0;
  const stages: Stage[] = [
    { label: 'Received', detail: 'Your report was saved.', at: ticket.created_at },
    { label: 'Sorted', detail: 'Type, priority and duplicates are checked.' },
    { label: 'Assigned', detail: 'Given to the team for this kind of problem.', at: events.assigned },
    { label: 'In progress', detail: 'A field officer works on it.', at: events.in_progress },
    review
      ? { label: 'Needs a check', detail: 'A supervisor compares the photos.', at: events.needs_review }
      : { label: 'Fixed', detail: ticket.closure_media_url ? 'A repair photo was added.' : 'The work is marked as done.', at: events.resolved },
    { label: 'Checked', detail: 'The repair is confirmed and the report closed.', at: events.verified },
  ];

  const before = ticket.original_media_url;
  const after = ticket.closure_media_url;
  const compare = before && after && !isVideo(before) && !isVideo(after) && !sliderFailed;
  const afterTitle = fixed ? 'Repair photo' : 'Repair photo, not yet confirmed';
  const facts: [string, React.ReactNode][] = [
    ['Report number', ticket.id.slice(0, 8)],
    ['Sent', formatWhen(ticket.created_at)],
    ['Priority', PRIORITY[ticket.priority_score] ?? `Level ${ticket.priority_score}`],
    ['Severity', <span className="capitalize">{ticket.severity}</span>],
  ];
  if (ticket.expected_resolution_at) {
    facts.push(['Deadline', (
      <>
        {formatWhen(ticket.expected_resolution_at)}
        {!fixed && <span data-testid="sla-promise" className="block"><SlaCountdown expectedResolutionAt={ticket.expected_resolution_at} status={ticket.status} variant="full" /></span>}
      </>
    )]);
  }

  return (
    <Page
      above={<Link to="/citizen" className="link">All my reports</Link>}
      title={ticket.category}
      lead={statusDescription(ticket.status)}
      actions={<StatusBadge ticket={ticket} />}
    >
      {problem === 'offline' && <Notice>Could not refresh. This may be out of date.</Notice>}
      {ticket.escalated_at && !fixed && (
        <Notice late title="This is late">It passed its deadline and was raised with the department on {formatWhen(ticket.escalated_at)}.</Notice>
      )}
      {(ticket as Ticket & { processing_state?: string }).processing_state === 'failed' && (
        <Notice role="alert" title="Sorting did not finish" action={<button type="button" onClick={retrySorting} disabled={retrying} className={plainButton}>{retrying ? 'Trying…' : 'Sort it again'}</button>}>
          {retryFailed ? 'That did not work. Please try later.' : 'Your report is saved. The agents can try once more.'}
        </Notice>
      )}
      {ticket.is_duplicate && (
        <Notice
          title="Someone told us about this earlier"
          action={originalVisible
            ? <Link to={`/citizen/report/${ticket.duplicate_of_id}`} className={plainButton}>Open the earlier report</Link>
            : <Link to="/public-map" className={plainButton}>See it on the map</Link>}
        >
          It is tracked together with that report.
        </Notice>
      )}
      {ticket.ai_degraded && (
        <Notice testId="ai-degraded-banner" title="Sorted by simple rules">
          The AI was not reachable. The type you chose is kept, and an officer can correct it.
        </Notice>
      )}

      <Journey stages={stages} current={current} nowLabel={review ? 'Waiting' : ticket.status === 'in_progress' ? 'Happening now' : 'Next'} />

      {(review || ticket.status === 'verified') && ticket.verification_reason && (
        <Notice title={review ? 'Why it needs a check' : 'How the repair was checked'}>{ticket.verification_reason}</Notice>
      )}

      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <div className="space-y-10">
          {compare ? (
            <BeforeAfter before={{ url: before, title: 'Your photo' }} after={{ url: after, title: afterTitle }} onError={() => setSliderFailed(true)} />
          ) : (before || after) && (
            <div className={before && after ? 'grid gap-5 sm:grid-cols-2' : ''}>
              {before && <figure><TicketMedia url={before} kind="photo" alt="Photo of the reported problem" onReload={load} /><figcaption className="mt-2 text-sm text-muted">Your photo</figcaption></figure>}
              {after && <figure><TicketMedia url={after} kind="photo" alt="Photo of the repair" onReload={load} /><figcaption className="mt-2 text-sm text-muted">{afterTitle}</figcaption></figure>}
            </div>
          )}
          {ticket.description && (
            <Section title="What you told us"><p className="max-w-[62ch] whitespace-pre-line text-lg">{ticket.description}</p></Section>
          )}
          {ticket.voice_note_url && (
            <Section title="Your voice note"><TicketMedia url={ticket.voice_note_url} kind="audio" alt="Your voice note" onReload={load} /></Section>
          )}
        </div>

        <div className="space-y-10">
          <dl className="border-t-[1.5px] border-sage">
            {facts.map(([label, value]) => (
              <div key={label} className="grid grid-cols-[130px_1fr] gap-4 border-b border-line py-3">
                <dt className="text-muted">{label}</dt><dd>{value}</dd>
              </div>
            ))}
            {ticket.priority_reason && <div className="border-b border-line py-3"><dt className="text-muted">Why this priority</dt><dd className="mt-1">{ticket.priority_reason}</dd></div>}
          </dl>
          <Section title="Where it is">
            <div className="h-72 overflow-hidden rounded-xl">
              <MapContainer key={ticket.id} center={[ticket.latitude, ticket.longitude]} zoom={15} className="h-full w-full" scrollWheelZoom={false}>
                <BaseMap />
                <Marker position={[ticket.latitude, ticket.longitude]} icon={placePin} title="Reported spot" alt="Reported spot" />
              </MapContainer>
            </div>
            <p className="mt-2.5">{address ?? `${ticket.latitude.toFixed(4)}, ${ticket.longitude.toFixed(4)}`}</p>
          </Section>
        </div>
      </div>
    </Page>
  );
};
