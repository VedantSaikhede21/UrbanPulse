import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapContainer, Marker } from 'react-leaflet';
import * as T from 'three';
import { needsAnswer, useAnswer } from '../../components/app/AskFixed';
import { addressLines, cityLetter, headline, isVideo, markOf, pictureOf, pictureSide, reportName } from '../../components/app/cards';
import { supportWords } from '../../components/app/JoinButton';
import { Messages } from '../../components/app/Messages';
import { Share } from '../../components/app/Share';
import { kindName, kindOf } from '../../components/app/kinds';
import { Drawing, MotionButton, useDesk } from '../../components/desk/Desk';
import { ANSWER_MARK, markAnswer, writtenSide, type Mark } from '../../components/desk/paper';
import { easeOut, turn } from '../../components/desk/places';
import { Card } from '../../components/desk/things';
import { BaseMap } from '../../components/map/BaseMap';
import { placePin } from '../../components/map/pins';
import { BeforeAfter } from '../../components/ui/BeforeAfter';
import { LoadError, Notice, plainButton } from '../../components/ui/kit';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import { TicketMedia } from '../../components/ui/TicketMedia';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiFetch, lastAnswer } from '../../lib/api';
import { locale, t } from '../../lib/i18n';
import { isResolvedStatus, statusDescription } from '../../lib/ticketStatus';
import { formatWhen } from '../../lib/time';
import type { Ticket } from '../../lib/types';

/** Status-change times, read from the resident's own notifications. */
type EventTimes = Partial<Record<string, string>>;

const PRIORITY = ['', 'Low', 'Medium', 'High'];

/** The steps so far as small postmarks. */
const Postmarks: React.FC<{ steps: [string, string][] }> = ({ steps }) => (
  <ol className="desk-steps" aria-label={t('The way of this report')}>
    {steps.map(([label, at]) => {
      const date = new Date(at);
      return (
        <li key={label}>
          <svg viewBox="0 0 104 104" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
            <circle cx="52" cy="52" r="49" /><circle cx="52" cy="52" r="41" strokeWidth="1.4" />
            <g fill="currentColor" stroke="none" textAnchor="middle" fontWeight="600">
              <text x="52" y="50" fontSize="17">{date.toLocaleDateString(locale() ?? 'en-GB', { day: 'numeric', month: 'short' }).toUpperCase()}</text>
              <text x="52" y="69" fontSize="14.5">{date.toLocaleTimeString(locale() ?? 'en-US', { hour: 'numeric', minute: '2-digit' })}</text>
            </g>
          </svg>
          {t(label)}
        </li>
      );
    })}
  </ol>
);

const PHOTO = [2.65, 1.32, 0.08, turn(0, 0, 4)] as const;
const BEHIND = [0.75, 1.2, 0.02, turn(0, 0, -9)] as const;
const LETTER = [2.3, -0.55, 0.18, turn(1.5, -1, -4)] as const;

/** The photo and the city's card, side by side on the desk. */
function useReply(ticket: Ticket | null, address: string | null) {
  const { world } = useDesk();
  const cards = useRef<{ photo: Card; behind: Card; letter: Card } | null>(null);
  const latest = useRef<Ticket | null>(null);
  latest.current = ticket;
  const id = ticket?.id;

  useEffect(() => {
    if (!world || !id) return;
    const group = world.stage('reply');
    const photo = new Card(null, null, 1, 0.1).lay(...PHOTO);
    const behind = new Card(null, null, 1, 0.08).lay(...BEHIND);
    const letter = new Card(null, null, 1.12, 0.16).lay(...LETTER);
    behind.visible = false;
    group.add(photo, behind, letter);
    cards.current = { photo, behind, letter };
    letter.visible = !world.motion;
    world.go('reply').then(() => {
      if (letter.visible || cards.current?.letter !== letter) return;
      // The answer slides in once the desk is there.
      const [x, y, z, q] = LETTER;
      letter.visible = true;
      letter.lay(x + 3, y - 5, 1.2, turn(0, 0, -38));
      world.move(letter, new T.Vector3(x, y, z), q, 0.9, { curve: easeOut });
    });
    return () => { cards.current = null; };
  }, [world, id]);

  // Signed links change with every answer of the server, so only the file name counts.
  const before = ticket && pictureOf(ticket)?.split('?')[0];
  const after = ticket?.closure_media_url?.split('?')[0];
  useEffect(() => {
    const now = cards.current;
    const r = latest.current;
    if (!world || !now || !r) return;
    const show = (card: Card, url: string | null | undefined, mark: Mark | null) =>
      pictureSide(r, url, mark).then(drawing => { if (cards.current === now) { card.show(drawing); world.wake(); } });
    show(now.photo, r.closure_media_url ?? pictureOf(r), markOf(r));
    now.behind.visible = !!r.closure_media_url && !!pictureOf(r);
    if (now.behind.visible) show(now.behind, pictureOf(r), null);
  }, [world, id, before, after, ticket?.status, ticket?.updated_at]);

  const draw = useCallback((answer?: string): HTMLCanvasElement => {
    const r = latest.current;
    if (!r) return writtenSide();
    const canvas = writtenSide({ head: t('From your city'), text: cityLetter(r), to: addressLines(t('To you'), address), mark: markOf(r) });
    const said = answer ?? (r.resident_verdict === 'fixed' ? t('You said yes') : '');
    if (said) markAnswer(canvas, { word: said, date: answer ? new Date() : new Date(r.updated_at ?? r.created_at) });
    return canvas;
  }, [address, id, ticket?.status, ticket?.resident_verdict, ticket?.updated_at]);

  useEffect(() => {
    cards.current?.letter.show(draw());
    world?.wake();
  }, [world, draw]);

  /** The resident's answer is stamped on the city's card. */
  const stamp = async (word: string) => {
    const letter = cards.current?.letter;
    if (world && letter) await world.press(letter, ...ANSWER_MARK, () => letter.show(draw(word)));
  };
  return { draw, stamp };
}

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

  const { flat } = useDesk();
  const { send, busy } = useAnswer();
  const reply = useReply(ticket, address);
  const [no, setNo] = useState(false);
  const [note, setNote] = useState('');
  const details = useRef<HTMLElement>(null);
  useEffect(() => { setNo(false); setNote(''); }, [id]);

  const answer = async (isFixed: boolean) => {
    const updated = await send(ticket!, isFixed, note);
    if (!updated) return;
    await reply.stamp(isFixed ? t('You said yes') : t('Sent back'));
    setNo(false);
    setTicket(old => ({ ...old, ...updated }));
    load();
  };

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
    if (!problem) return <div className="desk" role="status" aria-label={t('Loading the report')} />;
    if (problem === 'offline') {
      return <div className="desk"><div className="relative z-[1] pt-24"><LoadError title={t('The report did not load')} message={t('Check your connection and try again.')} onRetry={() => { setProblem(null); load(); }} /></div></div>;
    }
    return (
      <div className="desk">
        <div className="desk-say">
          <h1>{t('This report is not on your account')}</h1>
          <p className="lead">{t('The link may be old, or it belongs to someone else.')}</p>
          <Link to="/citizen/postcards" className="desk-go inline-block">{t('See your reports')}</Link>
        </div>
      </div>
    );
  }

  const fixed = isResolvedStatus(ticket.status);
  const review = ticket.status === 'needs_review';
  const due = ticket.expected_resolution_at;
  const ask = needsAnswer(ticket);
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

  const shownSteps = times.filter((step): step is [string, string] => !!step[1]);
  const openDetails = () => {
    details.current?.scrollIntoView({ behavior: 'smooth' });
    details.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <div className="desk">
        <section className="desk-say desk-beside desk-in" aria-live="polite">
          <p className="mb-[0.9em]">{reportName(ticket)}</p>
          <h1>{no ? t('What is still wrong?') : ask ? t('Your city wrote back') : headline(ticket)}</h1>
          {!no && <p className="lead">{ask ? t(kindOf(ticket.category).ask) : statusDescription(ticket.status)}</p>}
          {no ? (
            <form className="mt-[1.2em]" onSubmit={e => { e.preventDefault(); answer(false); }}>
              <textarea
                autoFocus rows={3} maxLength={500} value={note} onChange={e => setNote(e.target.value)} aria-label={t('What is still wrong?')}
                placeholder={t('The hole is back after the rain.')} className="mb-[1em] w-full resize-none rounded-[18px] border-0 bg-paper p-[0.8em] text-ink placeholder:text-muted"
              />
              <div className="desk-acts">
                <button type="submit" disabled={busy} className="desk-go">{busy ? t('Sending…') : t('Send it back')}</button>
                <button type="button" disabled={busy} onClick={() => setNo(false)} className="desk-link">{t('Back')}</button>
              </div>
            </form>
          ) : ask ? (
            <div className="desk-acts">
              <button type="button" disabled={busy} onClick={() => answer(true)} className="desk-go">{t('Yes, it is fixed')}</button>
              <button type="button" disabled={busy} onClick={() => setNo(true)} className="desk-link">{t('No, still broken')}</button>
            </div>
          ) : (
            <div className="desk-acts">
              <Link to="/citizen/postcards" className="desk-go">{t('Back to my postcards')}</Link>
            </div>
          )}
          <div className="desk-acts mt-[0.8em]">
            <button type="button" onClick={openDetails} className="desk-link">{t('Messages, map and details')}</button>
            <MotionButton />
          </div>
        </section>
        {flat && <Drawing draw={reply.draw} className="absolute right-[4vw] top-[24vh] w-[min(48vw,760px)]" />}
        <div className="desk-foot desk-in">
          <Postmarks steps={shownSteps} />
        </div>
      </div>

      <section ref={details} tabIndex={-1} aria-label={t('Messages, map and details')} className="desk-sheet">
        <div className="mx-auto max-w-[1360px] space-y-6 px-5 pb-20 pt-12 md:px-10">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-[62ch]">
              <h2 className="text-[2.4rem]">{kindName(ticket.category)}</h2>
              <p className="mt-3 whitespace-pre-line text-lg">{ticket.description}</p>
              {!!ticket.support_count && <p className="mt-2 font-semibold">{supportWords(ticket.support_count)}</p>}
            </div>
            {!ticket.is_duplicate && !ticket.is_spam && <Share id={ticket.id} title={`${kindName(ticket.category)}, UrbanPulse`} />}
          </div>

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
      </section>
    </>
  );
};
