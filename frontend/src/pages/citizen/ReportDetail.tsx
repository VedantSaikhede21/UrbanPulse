import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapContainer, Marker } from 'react-leaflet';
import { ArrowLeft } from 'lucide-react';
import { AskFixed, needsAnswer } from '../../components/app/AskFixed';
import { supportWords } from '../../components/app/JoinButton';
import { Messages } from '../../components/app/Messages';
import { Scene } from '../../components/app/Scene';
import { Share } from '../../components/app/Share';
import { Steps } from '../../components/app/Steps';
import { kindName } from '../../components/app/kinds';
import { BaseMap } from '../../components/map/BaseMap';
import { placePin } from '../../components/map/pins';
import { BeforeAfter } from '../../components/ui/BeforeAfter';
import { LoadError, Notice, Page, Spinner, plainButton } from '../../components/ui/kit';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import { TicketMedia } from '../../components/ui/TicketMedia';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiFetch, lastAnswer } from '../../lib/api';
import { t } from '../../lib/i18n';
import { isOverdue, isResolvedStatus, statusDescription } from '../../lib/ticketStatus';
import { dueWords, formatWhen, lateWords } from '../../lib/time';
import type { Ticket } from '../../lib/types';

/** Status-change times, read from the resident's own notifications. */
type EventTimes = Partial<Record<string, string>>;

const isVideo = (url: string) => /\.(mp4|mov|webm)(\?|$)/i.test(url);
const PRIORITY = ['', 'Low', 'Medium', 'High'];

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
    if (!problem) return <Spinner label={t('Loading the report')} />;
    if (problem === 'offline') {
      return <LoadError title={t('The report did not load')} message={t('Check your connection and try again.')} onRetry={() => { setProblem(null); load(); }} />;
    }
    return (
      <Page narrow title={t('This report is not on your account')} lead={t('The link may be old, or it belongs to someone else.')}>
        <Link to="/citizen" className="btn btn-main">{t('See your reports')}</Link>
      </Page>
    );
  }

  const fixed = isResolvedStatus(ticket.status);
  const review = ticket.status === 'needs_review';
  const due = ticket.expected_resolution_at;
  const headline = fixed ? (ticket.resident_verdict === 'fixed' ? t('Fixed, confirmed by you') : t('Fixed'))
    : !due ? kindName(ticket.category) : isOverdue(ticket) ? lateWords(due) : dueWords(due);
  const times: [string, string | null | undefined][] = [
    ['Sent', ticket.created_at], ['Given to an officer', events.assigned], ['Work started', events.in_progress],
    ['Repair photo sent', events.needs_review ?? events.resolved], ['Checked', events.verified],
  ];

  const before = ticket.original_media_url;
  const after = ticket.closure_media_url;
  const compare = before && after && !isVideo(before) && !isVideo(after) && !sliderFailed;
  const afterTitle = fixed ? t('Repair photo') : t('Repair photo, not yet confirmed');
  const facts: [string, React.ReactNode][] = [
    [t('Report number'), <span className="uppercase tnum">{ticket.id.slice(0, 8)}</span>],
    ...times.filter(([, at]) => at).map(([label, at]): [string, React.ReactNode] => [t(label), formatWhen(at)]),
    [t('Priority'), t(PRIORITY[ticket.priority_score] ?? '') || ticket.priority_score],
    [t('Severity'), <span className="capitalize">{t(ticket.severity)}</span>],
  ];
  if (due) facts.push([t('Deadline'), <>{formatWhen(due)}{!fixed && <span data-testid="sla-promise" className="block"><SlaCountdown expectedResolutionAt={due} status={ticket.status} variant="full" /></span>}</>]);
  if (ticket.reopened_count) facts.push([t('Opened again'), ticket.reopened_count === 1 ? t('Once') : t('{n} times', { n: ticket.reopened_count })]);

  return (
    <div className="mx-auto max-w-[1480px] space-y-4 px-4 pb-20 pt-5 md:px-8">
      <div className="flex items-center justify-between gap-4">
        <Link to="/citizen" className="btn"><ArrowLeft size={20} aria-hidden="true" />{t('Your reports')}</Link>
        {!ticket.is_duplicate && !ticket.is_spam && <Share id={ticket.id} title={`${kindName(ticket.category)}, UrbanPulse`} />}
      </div>

      <section className="moves on-forest grid overflow-hidden rounded-[36px] bg-forest text-white lg:grid-cols-[1.7fr_1fr]">
        <div className="flex min-h-[380px] flex-col justify-between gap-8 p-8 md:p-10">
          <p className="flex items-center gap-2.5 text-xl font-semibold">
            {!fixed && <span aria-hidden="true" className="h-3 w-3 rounded-full bg-petal ring-[6px] ring-petal/25" />}{statusDescription(ticket.status)}
          </p>
          <div>
            <h1 className="text-balance text-[clamp(2.8rem,5vw,4.8rem)] !leading-[.92]">{headline}</h1>
            <p className="mt-4 max-w-[56ch] whitespace-pre-line text-xl text-white/90"><strong>{kindName(ticket.category)}.</strong> {ticket.description}</p>
            {!!ticket.support_count && <p className="mt-2 text-lg text-petal">{supportWords(ticket.support_count)}</p>}
          </div>
          <Steps status={ticket.status} onForest />
        </div>
        <Scene category={ticket.category} className="h-full min-h-[240px] w-full" />
      </section>

      {problem === 'offline' && <Notice>{t('Could not refresh. This may be out of date.')}</Notice>}
      {ticket.escalated_at && !fixed && (
        <Notice late title={t('This is late')}>{t('It passed its deadline and was raised with the department on {when}.', { when: formatWhen(ticket.escalated_at) })}</Notice>
      )}
      {ticket.processing_state === 'failed' && (
        <Notice role="alert" title={t('Sorting did not finish')} action={<button type="button" onClick={retrySorting} disabled={retrying} className={plainButton}>{retrying ? t('Trying…') : t('Sort it again')}</button>}>
          {retryFailed ? t('That did not work. Please try later.') : t('Your report is saved. The agents can try once more.')}
        </Notice>
      )}
      {ticket.is_duplicate && (
        <Notice
          title={t('Someone told us about this earlier')}
          action={originalVisible
            ? <Link to={`/citizen/report/${ticket.duplicate_of_id}`} className={plainButton}>{t('Open the earlier report')}</Link>
            : <Link to={ticket.duplicate_of_id ? `/r/${ticket.duplicate_of_id}` : '/public-map'} className={plainButton}>{t('Follow the earlier report')}</Link>}
        >
          {t('It is tracked together with that report.')}
        </Notice>
      )}
      {ticket.ai_degraded && (
        <Notice testId="ai-degraded-banner" title={t('Sorted by simple rules')}>
          {t('The AI was not reachable. The type you chose is kept, and an officer can correct it.')}
        </Notice>
      )}
      {ticket.verification_reason && (
        <Notice title={review ? t('Why it needs a check') : fixed ? t('How the repair was checked') : t('Why it is open again')}>{ticket.verification_reason}</Notice>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          {compare ? (
            <BeforeAfter before={{ url: before, title: t('Your photo') }} after={{ url: after, title: afterTitle }} onError={() => setSliderFailed(true)} />
          ) : (before || after) && (
            <div className={before && after ? 'grid gap-4 sm:grid-cols-2' : ''}>
              {before && <figure className="tile !p-3"><TicketMedia url={before} kind="photo" alt={t('Photo of the reported problem')} onReload={load} /><figcaption className="px-3 pt-2 font-semibold">{t('Your photo')}</figcaption></figure>}
              {after && <figure className="tile !p-3"><TicketMedia url={after} kind="photo" alt={t('Photo of the repair')} onReload={load} /><figcaption className="px-3 pt-2 font-semibold">{afterTitle}</figcaption></figure>}
            </div>
          )}
          {ticket.voice_note_url && <section className="tile"><h2 className="mb-4 text-2xl">{t('Your voice note')}</h2><TicketMedia url={ticket.voice_note_url} kind="audio" alt={t('Your voice note')} onReload={load} /></section>}
          <section className="tile !p-3">
            <div className="isolate h-80 overflow-hidden rounded-[24px]">
              <MapContainer key={ticket.id} center={[ticket.latitude, ticket.longitude]} zoom={15} className="h-full w-full" scrollWheelZoom={false}>
                <BaseMap />
                <Marker position={[ticket.latitude, ticket.longitude]} icon={placePin} title={t('Reported spot')} alt={t('Reported spot')} />
              </MapContainer>
            </div>
            <p className="px-3 pb-1 pt-3 text-lg font-semibold">{address ?? `${ticket.latitude.toFixed(4)}, ${ticket.longitude.toFixed(4)}`}</p>
          </section>
        </div>

        <div className="space-y-4">
          {needsAnswer(ticket) && <AskFixed ticket={ticket} onDone={next => { setTicket(old => ({ ...old, ...next })); load(); }} className="min-h-[380px]" />}
          <section className="tile">
            <h2 className="mb-4 text-2xl">{t('Talk to the team')}</h2>
            <Messages ticketId={ticket.id} />
          </section>
          <dl className="rows">
            {facts.map(([label, value]) => (
              <div key={label} className="grid grid-cols-[140px_1fr] gap-4 border-b py-3">
                <dt className="text-muted">{label}</dt><dd className="font-semibold">{value}</dd>
              </div>
            ))}
            {ticket.priority_reason && <div className="border-b py-3"><dt className="text-muted">{t('Why this priority')}</dt><dd className="mt-1">{ticket.priority_reason}</dd></div>}
          </dl>
        </div>
      </div>
    </div>
  );
};
