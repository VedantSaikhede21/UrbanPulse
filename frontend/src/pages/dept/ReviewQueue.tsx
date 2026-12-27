import React, { useState } from 'react';
import { formatDateTime, shortId, type StaffTicket } from '../../lib/staff';
import type { Officer } from '../../lib/types';
import { Evidence, ReviewActions } from './TicketPanel';

/** Repairs the automatic check would not pass, waiting for a supervisor. */
export const ReviewQueue: React.FC<{ tickets: StaffTicket[]; officers: Officer[]; onDone: () => void }> = ({
  tickets, officers, onDone,
}) => {
  const [shown, setShown] = useState(5);
  return (
    <section aria-label="Repairs to review" className="space-y-3">
      <h2 className="text-sm font-semibold">Repairs to review ({tickets.length})</h2>
      {tickets.length === 0 && <p className="text-xs text-text-tertiary">No repair is waiting for a decision.</p>}
      {tickets.slice(0, shown).map(t => (
        <article key={t.id} data-review={t.id} className="bg-panel-card border border-status-progress/30 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold">{t.category} <span className="font-mono text-xs text-text-tertiary">{shortId(t.id)}</span></p>
            <p className="text-xs text-text-tertiary">
              {officers.find(o => o.id === t.assigned_officer_id)?.name ?? 'No officer'} · reported {formatDateTime(t.created_at)}
            </p>
          </div>
          {t.description && <p className="text-xs text-text-secondary">{t.description}</p>}
          <p className="text-xs text-status-progress">{t.verification_reason || 'The repair check gave no reason.'}</p>
          <Evidence ticket={t} />
          <ReviewActions ticket={t} onDone={onDone} />
        </article>
      ))}
      {tickets.length > shown && (
        <button type="button" onClick={() => setShown(shown + 5)} className="focus-ring text-xs text-brand-lime underline">
          Show more ({tickets.length - shown} left)
        </button>
      )}
    </section>
  );
};
