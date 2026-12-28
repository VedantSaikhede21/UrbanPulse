import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AccountTabs } from '../../components/layout/AccountTabs';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Figures, Notice, Page, Section, plainButton } from '../../components/ui/kit';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiFetch, lastAnswer } from '../../lib/api';
import { isResolvedStatus } from '../../lib/ticketStatus';
import type { Ticket } from '../../lib/types';
import { LinkPhone } from './LinkPhone';

const RECENT = 6;

export const Profile: React.FC = () => {
  useDocumentTitle('My profile');
  const [tickets, setTickets] = useState<Ticket[] | null>(() => lastAnswer('/api/tickets') ?? null);
  const [error, setError] = useState(false);
  const [me, setMe] = useState<{ name?: string | null; email?: string | null; phone?: string | null } | null>(() => lastAnswer('/api/me') ?? null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/me')
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (!cancelled) setMe(data); })
      .catch(() => {});
    apiFetch('/api/tickets')
      .then(async res => {
        if (!res.ok) throw new Error('tickets');
        const data = await res.json();
        const items = Array.isArray(data) ? data : data.tickets;
        if (!Array.isArray(items)) throw new Error('tickets');
        if (!cancelled) {
          setTickets(items);
          setError(false);
        }
      })
      .catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [attempt]);

  // Both mean the work was reported done; only `verified` has been checked.
  const fixed = tickets?.filter(t => isResolvedStatus(t.status)).length ?? 0;
  const checked = tickets?.filter(t => t.status === 'verified').length ?? 0;
  const total = tickets?.length ?? 0;
  const unknown = error && !tickets ? '?' : undefined;

  return (
    <Page
      title={!tickets || total === 0 ? 'Your account' : fixed ? `You helped fix ${fixed} ${fixed === 1 ? 'thing' : 'things'} in the city` : 'Your reports are with the city'}
      lead="Your details, and what came of the reports you sent."
      actions={<AccountTabs />}
    >
      {error && (
        <Notice role="alert" late title="We couldn't load your reports" action={<button type="button" onClick={() => setAttempt(n => n + 1)} className={plainButton}>Try again</button>} />
      )}

      <Figures items={[
        { label: 'Reports sent', value: tickets ? total : unknown, note: tickets && `${total - fixed} still open` },
        { label: 'Fixed', value: tickets ? fixed : unknown, note: tickets && `${checked} of them checked` },
        { label: 'Share fixed', value: tickets ? (total ? `${Math.round((fixed / total) * 100)}%` : '0%') : unknown },
      ]} />

      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-2">
        <Section title="Your details" actions={<Link to="/settings" className="link">Change your name</Link>}>
          {me ? (
            <dl className="border-t-[1.5px] border-sage">
              {([['Name', me.name], ['Email', me.email], ['Phone', me.phone]] as const).map(([label, value]) => (
                <div key={label} className="grid grid-cols-[110px_1fr] gap-4 border-b border-line py-3">
                  <dt className="text-muted">{label}</dt>
                  <dd className="break-all">{value || <span className="text-muted">Not set</span>}</dd>
                </div>
              ))}
            </dl>
          ) : <SkeletonRows rows={3} className="h-10" />}
          {me && !me.phone && <LinkPhone onLinked={() => setAttempt(n => n + 1)} />}
        </Section>

        <Section title="Latest reports" actions={total > RECENT && <Link to="/citizen" className="link">See all {total}</Link>}>
          {!tickets ? (!error && <SkeletonRows rows={5} className="h-12" />)
            : total === 0 ? <p className="text-muted">Reports you send will appear here.</p>
            : (
              <ul className="divide-y divide-line border-t-[1.5px] border-sage">
                {tickets.slice(0, RECENT).map(ticket => (
                  <li key={ticket.id}>
                    <Link to={`/citizen/report/${ticket.id}`} className="group flex items-center justify-between gap-4 py-3">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold underline-offset-4 group-hover:underline">{ticket.category}</span>
                        <span className="text-sm text-muted">{new Date(ticket.created_at).toLocaleDateString(undefined, { dateStyle: 'medium' })}</span>
                      </span>
                      <StatusBadge ticket={ticket} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
        </Section>
      </div>
    </Page>
  );
};
