import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { lastAnswer } from '../../lib/api';
import { t } from '../../lib/i18n';
import { apiJson } from '../../lib/staff';
import { timeAgo } from '../../lib/time';

interface Message {
  id: string;
  from_staff: boolean;
  mine: boolean;
  body: string;
  created_at: string;
}

/** The conversation between the resident and the staff about one report. */
export const Messages = ({ ticketId, staff, canWrite = true }: { ticketId: string; staff?: boolean; canWrite?: boolean }) => {
  const path = `/api/tickets/${ticketId}/messages`;
  const [messages, setMessages] = useState<Message[] | null>(() => lastAnswer(path) ?? null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLUListElement>(null);

  const load = useCallback(() => {
    apiJson<Message[]>(path).then(rows => { setMessages(rows); setProblem(''); }, () => setProblem(t('The messages could not be loaded.')));
  }, [path]);
  useEffect(load, [load]);
  useAutoRefresh(load, 15000);

  const count = messages?.length ?? 0;
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [count]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const sent = await apiJson<Message>(path, { method: 'POST', body: JSON.stringify({ body: text }) });
      setMessages(rows => [...(rows ?? []), sent]);
      setText('');
      setProblem('');
    } catch (err) {
      setProblem((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {messages && count === 0 && (
        <p className="text-muted">{staff ? 'No messages yet. Ask the resident if something is unclear.' : t('No messages yet. Tell the team anything that helps, like which gate or which lamp.')}</p>
      )}
      {count > 0 && (
        <ul ref={list} aria-label={t('Messages')} className="max-h-80 space-y-2.5 overflow-y-auto pr-1 scrollbar-thin">
          {messages!.map(m => {
            const own = m.from_staff === !!staff;
            return (
              <li key={m.id} className={`flex flex-col ${own ? 'items-end' : 'items-start'}`}>
                <p className={`max-w-[85%] whitespace-pre-line break-words rounded-[22px] px-4 py-2.5 ${own ? 'rounded-br-md bg-forest text-white' : 'rounded-bl-md bg-sage/35'}`}>{m.body}</p>
                <p className="mt-0.5 px-2 text-sm text-muted">{m.mine ? t('You') : m.from_staff ? t('City team') : t('Resident')}, {timeAgo(m.created_at)}</p>
              </li>
            );
          })}
        </ul>
      )}
      {canWrite && (
        <form onSubmit={send} className="mt-4 flex gap-2">
          <input value={text} onChange={e => setText(e.target.value)} maxLength={1000} className="field" aria-label={t('Write a message')} placeholder={t('Write a message')} />
          <button type="submit" disabled={busy || !text.trim()} aria-label={t('Send')} className="btn btn-dark aspect-square !px-0"><ArrowUp size={22} aria-hidden="true" /></button>
        </form>
      )}
      {problem && <p role="alert" className="mt-2 text-sm"><span className="marked">{problem}</span></p>}
    </div>
  );
};
