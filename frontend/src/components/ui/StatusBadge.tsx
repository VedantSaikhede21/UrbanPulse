import { deadlineFlag, statusDescription, statusLabel, statusMarkSvg } from '../../lib/ticketStatus';
import { t } from '../../lib/i18n';
import type { Ticket } from '../../lib/types';

/** The ring for a status. The markup is built from constants only, never from user text. */
export function StatusMark({ status, late, size }: { status: string; late?: boolean; size?: number }) {
  return <span className="inline-block shrink-0" dangerouslySetInnerHTML={{ __html: statusMarkSvg(status, late, size) }} />;
}

type Dated = Pick<Ticket, 'status' | 'expected_resolution_at' | 'escalated_at'>;

/** The status by its own name, plus a flag when the deadline has passed. */
export function StatusBadge({ ticket, hideFlag }: { ticket: Dated; hideFlag?: boolean }) {
  const flag = deadlineFlag(ticket);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
      <span className="inline-flex items-center gap-2 whitespace-nowrap font-semibold" title={statusDescription(ticket.status)}>
        <StatusMark status={ticket.status} late={!!flag} />
        {statusLabel(ticket.status)}
      </span>
      {flag && !hideFlag && <span className="marked whitespace-nowrap">{flag === 'Overdue' ? t('Late') : t('Late, raised')}</span>}
    </span>
  );
}
