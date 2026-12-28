import { useState } from 'react';
import { t } from '../../lib/i18n';
import { apiJson } from '../../lib/staff';
import type { Ticket } from '../../lib/types';
import { useToast } from '../ui/Toast';
import { kindName, kindOf } from './kinds';
import { Scene } from './Scene';

/** A repair that the person who reported it has not answered for yet. */
export const needsAnswer = (ticket: Ticket): boolean =>
  ['verified', 'needs_review'].includes(ticket.status) && !ticket.resident_verdict && !ticket.is_duplicate && !ticket.is_spam;

/** Sends the answer and says what happens next. Gives the new state of the report, or null when it was not saved. */
export function useAnswer() {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const send = async (ticket: Ticket, fixed: boolean, note: string): Promise<Ticket | null> => {
    setBusy(true);
    try {
      const updated = await apiJson<Ticket>(`/api/tickets/${ticket.id}/answer`, { method: 'POST', body: JSON.stringify({ fixed, note }) });
      toast(fixed
        ? { type: 'success', title: t('Thank you'), message: t('The repair now counts as confirmed by you.') }
        : { type: 'success', title: t('It is open again'), message: updated.status === 'needs_review' ? t('A supervisor looks at it next.') : t('It went back with a new deadline.') });
      return updated;
    } catch (err) {
      toast({ type: 'error', title: t('Your answer was not saved'), message: (err as Error).message });
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { send, busy };
}

/** "Is it really fixed?" A "no" sends the report back to work. */
export const AskFixed = ({ ticket, onDone, className = '' }: { ticket: Ticket; onDone: (ticket: Ticket) => void; className?: string }) => {
  const { send, busy } = useAnswer();
  const [no, setNo] = useState(false);
  const [note, setNote] = useState('');

  const answer = async (fixed: boolean) => {
    const updated = await send(ticket, fixed, note);
    if (updated) onDone(updated);
  };

  return (
    <section aria-label={t(kindOf(ticket.category).ask)} className={`flex flex-col overflow-hidden rounded-[36px] bg-leaf ${className}`}>
      {!no && <Scene category={ticket.category} wide className="min-h-[150px] w-full flex-1 basis-0" />}
      <div className="p-6">
        <h2 className="text-[1.9rem]">{no ? t('What is still wrong?') : t(kindOf(ticket.category).ask)}</h2>
        {!no && ticket.description && <p className="mt-1.5 line-clamp-1 text-muted">{ticket.description}</p>}
      {no ? (
        <form className="mt-4 space-y-3" onSubmit={e => { e.preventDefault(); answer(false); }}>
          <textarea
            autoFocus rows={3} maxLength={500} value={note} onChange={e => setNote(e.target.value)} className="field !bg-white"
            aria-label={t('What is still wrong?')} placeholder={t('The hole is back after the rain.')}
          />
          <div className="flex gap-2.5">
            <button type="submit" disabled={busy} className="btn btn-main">{busy ? t('Sending…') : t('Open it again')}</button>
            <button type="button" disabled={busy} onClick={() => setNo(false)} className="btn btn-white">{t('Back')}</button>
          </div>
        </form>
      ) : (
        <div className="mt-4 flex gap-2.5">
          <button type="button" disabled={busy} onClick={() => answer(true)} aria-label={`${t('Yes, fixed')}: ${kindName(ticket.category)}`} className="btn btn-dark">{t('Yes, fixed')}</button>
          <button type="button" disabled={busy} onClick={() => setNo(true)} aria-label={`${t('No')}: ${kindName(ticket.category)}`} className="btn btn-white">{t('No')}</button>
        </div>
      )}
      </div>
    </section>
  );
};
