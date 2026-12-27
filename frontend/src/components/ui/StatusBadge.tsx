import { deadlineFlag, statusBadgeValue, statusDescription, statusLabel } from '../../lib/ticketStatus';
import type { Ticket } from '../../lib/types';

const TONE: Record<string, string> = {
  new: 'bg-status-new/10 text-status-new',
  progress: 'bg-status-progress/10 text-status-progress',
  resolved: 'bg-status-resolved/10 text-status-resolved',
  verified: 'bg-status-verified/10 text-status-verified',
};

const BASE = 'inline-flex items-center h-5 px-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] rounded whitespace-nowrap';

/** The status by its own name, plus a flag when the deadline has passed. */
export function StatusBadge({ ticket }: { ticket: Pick<Ticket, 'status' | 'expected_resolution_at' | 'escalated_at'> }) {
  const flag = deadlineFlag(ticket);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`${BASE} ${TONE[statusBadgeValue(ticket.status)]}`} title={statusDescription(ticket.status)}>
        {statusLabel(ticket.status)}
      </span>
      {flag && <span className={`${BASE} bg-status-escalated/10 text-status-escalated`}>{flag}</span>}
    </span>
  );
}
