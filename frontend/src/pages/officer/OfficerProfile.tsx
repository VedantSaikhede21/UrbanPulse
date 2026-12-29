import React, { useState } from 'react';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import { EmptyState } from '../../components/ui/EmptyState';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  ROLE_LABELS, byUrgency, isDone, isOverdue, priorityLevel, shortId, useLoad,
  type Me, type StaffTicket,
} from '../../lib/staff';
import { plural } from '../../lib/time';
import type { Officer } from '../../lib/types';
import { TicketPanel } from '../dept/TicketPanel';
import { Figures, LoadError, Page, RefreshError, Section, Spinner } from '../../components/ui/kit';

export const OfficerProfile: React.FC = () => {
  useDocumentTitle('My record');
  const [openId, setOpenId] = useState<string | null>(null);

  const { data, error, loading, reload } = useLoad(async get => {
    const [me, officers, tickets] = await Promise.all([
      get<Me>('/api/me'),
      get<Officer[]>('/api/officers'),
      get<StaffTicket[]>('/api/tickets'),
    ]);
    return { me, officers, mine: tickets.filter(t => t.assigned_officer_id === me.id) };
  }, 60_000);

  if (loading) return <Spinner label="Loading your record" shape={['figures4', 'record']} />;
  if (!data) return <LoadError title="Your record did not load" message={error!} onRetry={reload} />;

  const { me, officers, mine } = data;
  const department = me.department ?? officers.find(o => o.id === me.id)?.department;
  const active = mine.filter(t => !isDone(t)).sort(byUrgency);
  const done = mine.filter(isDone).length;
  const late = active.filter(t => isOverdue(t)).length;

  return (
    <Page
      title={done ? `You have fixed ${plural(done, 'problem')}` : 'Your first repair is still ahead'}
      lead={[me.name || 'No name set', ROLE_LABELS[me.role] ?? me.role, department].filter(Boolean).join(', ')}
    >
      <RefreshError error={error} onRetry={reload} />
      <Figures items={[
        { label: 'Fixed', value: done },
        { label: 'To do', value: active.filter(t => t.status !== 'needs_review').length },
        { label: 'Late', value: late, late: late > 0 },
        { label: 'Being checked', value: active.filter(t => t.status === 'needs_review').length },
      ]} />

      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_330px]">
        <Section title="In your name">
          {active.length === 0 ? <EmptyState title="Nothing in your name" message="New jobs appear here once they are assigned to you." /> : (
            <ul className="divide-y divide-line border-t-[1.5px] border-sage">
              {active.map(t => (
                <li key={t.id}>
                  <button type="button" onClick={() => setOpenId(t.id)} className="group grid w-full gap-x-6 gap-y-2 py-4 text-left md:grid-cols-[minmax(0,1fr)_230px]">
                    <span className="min-w-0">
                      <span className="block text-lg font-semibold underline-offset-4 group-hover:underline">{t.category} <span className="ml-1 text-sm font-normal text-muted">{shortId(t.id)}</span></span>
                      <span className="block truncate text-muted">{t.description}</span>
                    </span>
                    <span className="space-y-1">
                      <StatusBadge ticket={t} hideFlag />
                      <span className="flex flex-wrap items-baseline gap-x-3 text-sm text-muted">
                        <SlaCountdown expectedResolutionAt={t.expected_resolution_at} status={t.status} />
                        {priorityLevel(t.priority_score)} priority
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Your account">
          <dl className="divide-y divide-line border-t-[1.5px] border-sage">
            {[['Email', me.email || 'Not set'], ['Phone', me.phone || 'Not set'], ['Department', department ?? 'None'], ['Login ID', me.id]].map(([label, value]) => (
              <div key={label} className="py-3">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="break-words font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </Section>
      </div>

      {mine.filter(t => t.id === openId).map(t => (
        <TicketPanel key={t.id} ticket={t} officers={officers} role={me.role} onClose={() => setOpenId(null)} onChanged={reload} />
      ))}
    </Page>
  );
};
