/**
 * One report as staff need to see it, with the actions their role allows.
 * The resident's report page is closed to staff, so this is the staff view.
 */
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Messages } from '../../components/app/Messages';
import { supportWords } from '../../components/app/JoinButton';
import { KINDS } from '../../components/app/kinds';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useToast } from '../../components/ui/Toast';
import {
  apiJson, assignableOfficers, canSupervise, directionsUrl, formatDateTime, isDone, mediaSrc,
  priorityLevel, shortId, type Routing, type StaffTicket,
} from '../../lib/staff';
import type { Officer } from '../../lib/types';
import { Modal, Notice, fieldClass, plainButton, primaryButton } from '../../components/ui/kit';

export const Evidence: React.FC<{ ticket: StaffTicket }> = ({ ticket }) => (
  <div className="grid grid-cols-2 gap-3">
    {([['Reported', ticket.original_media_url], ['Repaired', ticket.closure_media_url]] as const).map(([label, url]) => {
      const box = 'aspect-[4/3] w-full rounded-xl bg-sage/25 object-cover';
      return (
        <figure key={label}>
          {!url ? <p className={`${box} grid place-items-center text-sm text-muted`}>No photo</p>
            : /\.(mp4|mov|webm)(\?|$)/i.test(url) ? <video src={mediaSrc(url)} controls className={box} />
            : (
              <a href={mediaSrc(url)} target="_blank" rel="noreferrer" className="block rounded-xl">
                <img src={mediaSrc(url)} alt={`${label} photo, open full size`} className={box} />
              </a>
            )}
          <figcaption className="mt-2 text-sm font-semibold">{label}</figcaption>
        </figure>
      );
    })}
  </div>
);

/** Approve or reopen a repair that the automatic check could not pass. */
export const ReviewActions: React.FC<{ ticket: StaffTicket; onDone: () => void }> = ({ ticket, onDone }) => {
  const { toast } = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const decide = async (decision: 'approve' | 'reopen') => {
    setBusy(decision);
    try {
      await apiJson(`/api/tickets/${ticket.id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, note: note.trim() || undefined }),
      });
      toast({
        type: 'success',
        title: decision === 'approve' ? 'Repair approved' : 'Report reopened',
        message: decision === 'approve' ? 'The report is now checked and closed.' : 'It is back with the officer as in progress.',
      });
      onDone();
    } catch (err) {
      toast({ type: 'error', title: 'Review not saved', message: (err as Error).message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <label className="block">
        <span className="field-label">Note for the record (optional)</span>
        <input value={note} onChange={e => setNote(e.target.value)} maxLength={500} className={fieldClass} />
      </label>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={primaryButton} disabled={busy !== null} onClick={() => decide('approve')}>
          {busy === 'approve' ? 'Approving…' : 'Approve repair'}
        </button>
        <button type="button" className="btn" disabled={busy !== null} onClick={() => decide('reopen')}>
          {busy === 'reopen' ? 'Sending back…' : 'Send back to the officer'}
        </button>
      </div>
    </div>
  );
};

/** Staff correct a report that was sorted wrongly; the right department gets it at once. */
export const CorrectType: React.FC<{ ticket: StaffTicket; onDone: () => void }> = ({ ticket, onDone }) => {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiJson(`/api/tickets/${ticket.id}/category`, { method: 'PATCH', body: JSON.stringify({ category, reason }) });
      toast({ type: 'success', title: 'Type corrected', message: `It is now ${category}, with the team for that type. The resident is told.` });
      setOpen(false);
      onDone();
    } catch (err) {
      toast({ type: 'error', title: 'Not corrected', message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  if (!['reported', 'assigned', 'in_progress'].includes(ticket.status)) return null;
  if (!open) return <button type="button" className={plainButton} onClick={() => setOpen(true)}>Wrong type?</button>;
  return (
    <form onSubmit={save} className="w-full space-y-3 rounded-xl bg-sage/25 p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field-label !mb-0">What it really is
          <select required value={category} onChange={e => setCategory(e.target.value)} className={`${fieldClass} mt-1.5 font-normal`}>
            <option value="">Choose a type</option>
            {KINDS.filter(k => k.category !== ticket.category).map(k => <option key={k.id}>{k.category}</option>)}
          </select>
        </label>
        <label className="field-label !mb-0">Why
          <input required maxLength={300} value={reason} onChange={e => setReason(e.target.value)} placeholder="The photo shows a leak" className={`${fieldClass} mt-1.5 font-normal`} />
        </label>
      </div>
      <p className="text-sm text-muted">If another department handles that type, the report moves there and leaves your list.</p>
      <div className="flex gap-3">
        <button type="submit" className="btn btn-sm btn-dark" disabled={busy}>{busy ? 'Saving…' : 'Correct it'}</button>
        <button type="button" className={plainButton} disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
};

/** What residents have said about a report, for the staff who work on it. */
export const ResidentWords: React.FC<{ ticket: StaffTicket }> = ({ ticket }) => {
  const words = [
    supportWords(ticket.support_count),
    ticket.resident_verdict === 'fixed' && 'The resident confirmed the repair',
    ticket.reopened_count && `Opened again by the resident ${ticket.reopened_count === 1 ? 'once' : `${ticket.reopened_count} times`}`,
  ].filter(Boolean);
  return words.length ? <p className="w-fit marked">{words.join('. ')}.</p> : null;
};

interface Props {
  ticket: StaffTicket;
  officers: Officer[];
  routing?: Routing | null;
  role?: string | null;
  onClose: () => void;
  onChanged: () => void;
}

export const TicketPanel: React.FC<Props> = ({ ticket, officers, routing = null, role, onClose, onChanged }) => {
  const { toast } = useToast();
  const [officerId, setOfficerId] = useState('');
  const [busy, setBusy] = useState(false);
  const eligible = assignableOfficers(ticket, officers, routing);
  const assigned = officers.find(o => o.id === ticket.assigned_officer_id);
  const reviewing = canSupervise(role) && ticket.status === 'needs_review';

  const assign = async () => {
    setBusy(true);
    try {
      await apiJson(`/api/tickets/${ticket.id}/assign`, { method: 'PATCH', body: JSON.stringify({ officer_id: officerId }) });
      toast({ type: 'success', title: 'Report assigned', message: `${shortId(ticket.id)} is now with ${officers.find(o => o.id === officerId)?.name}.` });
      setOfficerId('');
      onChanged();
    } catch (err) {
      toast({ type: 'error', title: 'Could not assign', message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const setSpam = async (isSpam: boolean) => {
    setBusy(true);
    try {
      await apiJson(`/api/tickets/${ticket.id}/spam`, { method: 'POST', body: JSON.stringify({ is_spam: isSpam }) });
      toast({ type: 'success', title: isSpam ? 'Marked as spam' : 'Spam flag removed', message: isSpam ? 'It no longer shows on the public map.' : 'It counts as a normal report again.' });
      onChanged();
    } catch (err) {
      toast({ type: 'error', title: 'Not saved', message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={ticket.category} onClose={onClose} side>
      <div className="!mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <StatusBadge ticket={ticket} hideFlag />
        <SlaCountdown expectedResolutionAt={ticket.expected_resolution_at} status={ticket.status} />
        <span className="text-sm text-muted">{shortId(ticket.id)}</span>
      </div>

      <div>
        <p className="text-lg">{ticket.description || 'No description was given.'}</p>
        {ticket.priority_reason && <p className="mt-2 text-muted">{ticket.priority_reason}</p>}
        <div className="mt-3"><ResidentWords ticket={ticket} /></div>
      </div>

      {ticket.is_spam && (
        <Notice title="Held as possible spam">It is hidden from the public map until a supervisor clears it.</Notice>
      )}

      <Evidence ticket={ticket} />
      {ticket.voice_note_url && <audio controls src={mediaSrc(ticket.voice_note_url)} className="w-full" aria-label="Voice note" />}
      {ticket.verification_reason && <Notice title="What the repair check said">{ticket.verification_reason}</Notice>}

      {reviewing && <ReviewActions ticket={ticket} onDone={onChanged} />}

      <dl className="divide-y divide-line border-y border-line">
        {[
          ['Priority', priorityLevel(ticket.priority_score)],
          ['Reported', formatDateTime(ticket.created_at)],
          ['Due', ticket.expected_resolution_at ? formatDateTime(ticket.expected_resolution_at) : 'No deadline set'],
          ...(ticket.escalated_at ? [['Raised as late', formatDateTime(ticket.escalated_at)]] : []),
          ['With', assigned?.name ?? (ticket.assigned_officer_id ? shortId(ticket.assigned_officer_id) : 'Nobody yet')],
        ].map(([label, value]) => (
          <div key={label} className="grid grid-cols-[140px_minmax(0,1fr)] gap-4 py-2.5">
            <dt className="text-muted">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      {canSupervise(role) && !isDone(ticket) && (
        <div>
          <label className="field-label" htmlFor="assign-officer">
            {ticket.assigned_officer_id ? 'Give it to someone else' : 'Give it to'}
          </label>
          <div className="flex gap-3">
            <select id="assign-officer" value={officerId} onChange={e => setOfficerId(e.target.value)} className={fieldClass}>
              <option value="">Choose an officer</option>
              {eligible.officers.filter(o => o.id !== ticket.assigned_officer_id).map(o => (
                <option key={o.id} value={o.id}>{o.name} ({o.department})</option>
              ))}
            </select>
            <button type="button" className={reviewing ? 'btn' : primaryButton} disabled={!officerId || busy} onClick={assign}>
              {busy ? 'Saving…' : ticket.assigned_officer_id ? 'Reassign' : 'Assign'}
            </button>
          </div>
          {!eligible.matched && <p className="mt-2 text-sm text-muted">This report has no department recorded, so every active officer is listed.</p>}
          {eligible.matched && eligible.officers.length === 0 && <p className="mt-2 text-sm text-muted">No active officer in this report's department.</p>}
        </div>
      )}

      <div>
        <h3 className="mb-3 text-lg font-semibold">Messages with the resident</h3>
        <Messages ticketId={ticket.id} staff />
      </div>

      <div className="flex flex-wrap gap-3">
        <a href={directionsUrl(ticket)} target="_blank" rel="noreferrer" className={plainButton}
          title={`${ticket.latitude.toFixed(4)}, ${ticket.longitude.toFixed(4)}`}>Directions</a>
        <Link to={`/shared/trace/${ticket.id}`} className={plainButton}>See the AI steps</Link>
        {canSupervise(role) && <CorrectType ticket={ticket} onDone={onChanged} />}
        {canSupervise(role) && (
          <button type="button" className={plainButton} disabled={busy} onClick={() => setSpam(!ticket.is_spam)}>
            {ticket.is_spam ? 'Not spam' : 'Mark as spam'}
          </button>
        )}
      </div>
    </Modal>
  );
};
