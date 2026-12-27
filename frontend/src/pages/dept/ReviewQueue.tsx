import React, { useState } from 'react';
import { Section, plainButton } from '../../components/ui/kit';
import { formatDateTime, shortId, type StaffTicket } from '../../lib/staff';
import type { Officer } from '../../lib/types';
import { Evidence, ReviewActions } from './TicketPanel';

/** Repairs the automatic check would not pass, one decision at a time. */
export const ReviewQueue: React.FC<{ tickets: StaffTicket[]; officers: Officer[]; onDone: () => void }> = ({
  tickets, officers, onDone,
}) => {
  const [index, setIndex] = useState(0);
  if (tickets.length === 0) return null;
  // The list gets shorter as decisions are made.
  const at = Math.min(index, tickets.length - 1);
  const t = tickets[at];
  return (
    <Section
      title={tickets.length === 1 ? 'One repair needs your eye' : `${tickets.length} repairs need your eye`}
      note="The automatic check was not sure about these photos. You decide."
      actions={tickets.length > 1 && (
        <div className="flex items-center gap-3 text-sm">
          <button type="button" className={plainButton} disabled={at === 0} onClick={() => setIndex(at - 1)}>Previous</button>
          <span className="tnum text-muted">{at + 1} of {tickets.length}</span>
          <button type="button" className={plainButton} disabled={at === tickets.length - 1} onClick={() => setIndex(at + 1)}>Next</button>
        </div>
      )}
    >
      <article key={t.id} data-review={t.id} className="grid animate-fade-in gap-x-12 gap-y-8 border-t-[1.5px] border-sage pt-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Evidence ticket={t} />
        <div className="space-y-5">
          <div>
            <h3 className="text-xl font-semibold">{t.category}</h3>
            <p className="text-sm text-muted">
              {shortId(t.id)}, {officers.find(o => o.id === t.assigned_officer_id)?.name ?? 'no officer'}, reported {formatDateTime(t.created_at)}
            </p>
            {t.description && <p className="mt-3">{t.description}</p>}
          </div>
          <p><strong className="block">What the check said</strong>{t.verification_reason || 'It gave no reason.'}</p>
          <ReviewActions ticket={t} onDone={onDone} />
        </div>
      </article>
    </Section>
  );
};
