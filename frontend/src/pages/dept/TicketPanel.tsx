/**
 * One ticket as staff need to see it, with the actions their role allows.
 * The resident's report page is closed to staff, so this is the staff view.
 */
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import { useToast } from '../../components/ui/Toast';
import {
  apiJson, assignableOfficers, canSupervise, directionsUrl, formatDateTime, isDone, mediaSrc,
  priorityLevel, shortId, type Routing, type StaffTicket,
} from '../../lib/staff';
import type { Officer } from '../../lib/types';
import { Modal, StatusBadge, fieldClass, plainButton, primaryButton } from './ui';

export const Evidence: React.FC<{ ticket: StaffTicket }> = ({ ticket }) => (
  <div className="grid grid-cols-2 gap-3">
    {([['Reported photo', ticket.original_media_url], ['Repair photo', ticket.closure_media_url]] as const).map(([label, url]) => (
      <figure key={label} className="space-y-1">
        <figcaption className="text-[10px] font-mono uppercase tracking-wider text-text-tertiary">{label}</figcaption>
        {url ? (
          <a href={mediaSrc(url)} target="_blank" rel="noreferrer" className="focus-ring block rounded">
            {/\.(mp4|mov|webm)(\?|$)/i.test(url)
              ? <video src={mediaSrc(url)} controls className="h-40 w-full rounded border border-border-default object-cover" />
              : <img src={mediaSrc(url)} alt={label} className="h-40 w-full rounded border border-border-default object-cover" />}
          </a>
        ) : (
          <p className="flex h-40 items-center justify-center rounded border border-dashed border-border-default text-xs text-text-quaternary">
            No photo
          </p>
        )}
      </figure>
    ))}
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
        title: decision === 'approve' ? 'Repair approved' : 'Ticket reopened',
        message: decision === 'approve' ? 'The ticket is now verified.' : 'It is back with the officer as in progress.',
      });
      onDone();
    } catch (err) {
      toast({ type: 'error', title: 'Review not saved', message: (err as Error).message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2">
      <label className="block text-xs text-text-tertiary">
        Note (optional)
        <input value={note} onChange={e => setNote(e.target.value)} maxLength={500} className={`${fieldClass} mt-1`} />
      </label>
      <div className="flex gap-2">
        <button type="button" className={primaryButton} disabled={busy !== null} onClick={() => decide('approve')}>
          {busy === 'approve' ? 'Approving…' : 'Approve repair'}
        </button>
        <button type="button" className={plainButton} disabled={busy !== null} onClick={() => decide('reopen')}>
          {busy === 'reopen' ? 'Reopening…' : 'Reopen ticket'}
        </button>
      </div>
    </div>
  );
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

  const assign = async () => {
    setBusy(true);
    try {
      await apiJson(`/api/tickets/${ticket.id}/assign`, { method: 'PATCH', body: JSON.stringify({ officer_id: officerId }) });
      toast({ type: 'success', title: 'Ticket assigned', message: `${shortId(ticket.id)} is now with ${officers.find(o => o.id === officerId)?.name}.` });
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
    <Modal title={`${ticket.category} ${shortId(ticket.id)}`} onClose={onClose} wide>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={ticket.status} />
        <Badge type="priority" value={priorityLevel(ticket.priority_score)} />
        <SlaCountdown expectedResolutionAt={ticket.expected_resolution_at} status={ticket.status} />
        {ticket.escalated_at && <span className="text-[10px] font-mono uppercase text-status-escalated">Escalated {formatDateTime(ticket.escalated_at)}</span>}
      </div>

      <p className="text-sm text-text-secondary">{ticket.description || 'No description was given.'}</p>
      {ticket.priority_reason && <p className="text-xs italic text-text-tertiary">{ticket.priority_reason}</p>}

      <Evidence ticket={ticket} />
      {ticket.voice_note_url && <audio controls src={mediaSrc(ticket.voice_note_url)} className="w-full" aria-label="Voice note" />}

      {ticket.verification_reason && (
        <p className={`rounded border p-3 text-xs ${ticket.status === 'needs_review' ? 'border-status-progress/30 bg-status-progress/10 text-status-progress' : 'border-border-default text-text-secondary'}`}>
          Repair check: {ticket.verification_reason}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-text-tertiary">
        <dt>Reported</dt><dd className="text-text-secondary">{formatDateTime(ticket.created_at)}</dd>
        <dt>Due</dt><dd className="text-text-secondary">{ticket.expected_resolution_at ? formatDateTime(ticket.expected_resolution_at) : 'No deadline set'}</dd>
        <dt>Assigned to</dt><dd className="text-text-secondary">{assigned?.name ?? (ticket.assigned_officer_id ? shortId(ticket.assigned_officer_id) : 'Nobody yet')}</dd>
      </dl>

      <div className="flex flex-wrap gap-2">
        <a href={directionsUrl(ticket)} target="_blank" rel="noreferrer" className={plainButton}>
          Directions ({ticket.latitude.toFixed(4)}, {ticket.longitude.toFixed(4)})
        </a>
        <Link to={`/shared/trace/${ticket.id}`} className={plainButton}>AI trace</Link>
        {canSupervise(role) && (
          <button type="button" className={plainButton} disabled={busy} onClick={() => setSpam(!ticket.is_spam)}>
            {ticket.is_spam ? 'Not spam' : 'Mark as spam'}
          </button>
        )}
      </div>
      {ticket.is_spam && (
        <p className="rounded border border-status-progress/30 bg-status-progress/10 p-3 text-xs text-status-progress">
          Held as possible spam. It is hidden from the public map until a supervisor clears it.
        </p>
      )}

      {canSupervise(role) && !isDone(ticket) && (
        <div className="space-y-2 border-t border-border-default pt-4">
          <label className="block text-xs text-text-tertiary" htmlFor="assign-officer">
            {ticket.assigned_officer_id ? 'Reassign to' : 'Assign to'}
          </label>
          <div className="flex gap-2">
            <select id="assign-officer" value={officerId} onChange={e => setOfficerId(e.target.value)} className={fieldClass}>
              <option value="">Choose an officer</option>
              {eligible.officers.filter(o => o.id !== ticket.assigned_officer_id).map(o => (
                <option key={o.id} value={o.id}>{o.name} ({o.department})</option>
              ))}
            </select>
            <button type="button" className={primaryButton} disabled={!officerId || busy} onClick={assign}>
              {busy ? 'Saving…' : ticket.assigned_officer_id ? 'Reassign' : 'Assign'}
            </button>
          </div>
          {!eligible.matched && <p className="text-[11px] text-status-progress">This ticket has no department recorded, so every active officer is listed.</p>}
          {eligible.matched && eligible.officers.length === 0 && <p className="text-[11px] text-status-progress">No active officer in this ticket's department.</p>}
        </div>
      )}

      {canSupervise(role) && ticket.status === 'needs_review' && (
        <div className="border-t border-border-default pt-4">
          <ReviewActions ticket={ticket} onDone={onChanged} />
        </div>
      )}
    </Modal>
  );
};
