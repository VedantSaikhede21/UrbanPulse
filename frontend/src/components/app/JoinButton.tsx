import { useState } from 'react';
import { Check, Hand } from 'lucide-react';
import { t } from '../../lib/i18n';
import { apiJson } from '../../lib/staff';
import type { PublicTicket } from '../../lib/types';
import { useToast } from '../ui/Toast';

/** "Me too": adds this resident to someone else's report, or takes them off again. */
export const JoinButton = ({ ticket, joined, onChange, className = 'btn btn-sm' }: {
  ticket: PublicTicket;
  joined: boolean;
  onChange: (ticket: PublicTicket, joined: boolean) => void;
  className?: string;
}) => {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const press = async () => {
    setBusy(true);
    try {
      onChange(await apiJson<PublicTicket>(`/api/tickets/${ticket.id}/join`, { method: joined ? 'DELETE' : 'POST' }), !joined);
      if (!joined) toast({ type: 'success', title: t('You are on it too'), message: t('We tell you when it moves on.') });
    } catch (err) {
      toast({ type: 'error', title: t('That did not work'), message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={press} disabled={busy} aria-pressed={joined} className={`${className} ${joined ? 'btn-dark' : 'btn-white'}`}>
      {joined ? <Check size={18} strokeWidth={3} aria-hidden="true" /> : <Hand size={18} strokeWidth={2.4} aria-hidden="true" />}
      {joined ? t('Joined') : t('Me too')}
    </button>
  );
};

/** "You and 3 others", or how many have joined so far. */
export const supportWords = (count = 0): string =>
  count === 0 ? '' : count === 1 ? t('1 more person has this problem') : t('{n} more people have this problem', { n: count });
