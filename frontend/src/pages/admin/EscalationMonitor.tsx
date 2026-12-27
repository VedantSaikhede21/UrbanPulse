import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/ui/EmptyState';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Tab, TabList, TabPanel, Tabs } from '../../components/ui/Tabs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  apiJson, formatDateTime, isDone, isOverdue, priorityLevel, shortId, useLoad,
  type Me, type Routing, type StaffTicket,
} from '../../lib/staff';
import type { Officer } from '../../lib/types';
import { TicketPanel } from '../dept/TicketPanel';
import { LoadError, Page, RefreshError, plainButton } from '../../components/ui/kit';
import { RoutingEditor } from '../super-admin/RoutingConfig';

/** Share of the time between report and deadline already used; null without a deadline. */
function used(t: StaffTicket, now: number): number | null {
  if (!t.expected_resolution_at) return null;
  const start = new Date(t.created_at).getTime();
  const budget = new Date(t.expected_resolution_at).getTime() - start;
  return budget > 0 ? (now - start) / budget : 1;
}

type View = 'all' | 'overdue' | 'soon' | 'ontime' | 'escalated' | 'none';

function inView(t: StaffTicket, view: View, now: number): boolean {
  const share = used(t, now);
  switch (view) {
    case 'all': return true;
    case 'overdue': return isOverdue(t, now);
    case 'soon': return !isOverdue(t, now) && share !== null && share >= 0.75;
    case 'ontime': return !isOverdue(t, now) && share !== null && share < 0.75;
    case 'escalated': return Boolean(t.escalated_at);
    case 'none': return share === null;
  }
}

const VIEWS: [View, string][] = [
  ['all', 'All open'], ['overdue', 'Late'], ['soon', 'Due soon'], ['ontime', 'On time'], ['escalated', 'Raised'], ['none', 'No deadline'],
];

const LateReports: React.FC = () => {
  const [view, setView] = useState<View>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [shown, setShown] = useState(20);
  const { data, error, loading, reload } = useLoad(async () => {
    const [me, tickets, officers, routing] = await Promise.all([
      apiJson<Me>('/api/me'),
      apiJson<StaffTicket[]>('/api/tickets'),
      apiJson<Officer[]>('/api/officers'),
      apiJson<Routing>('/api/routing').catch(() => null),
    ]);
    return { me, tickets, officers, routing, now: Date.now() };
  }, 30_000);

  if (loading) return <SkeletonRows rows={6} className="h-20" />;
  if (!data) return <LoadError title="The deadlines did not load" message={error!} onRetry={reload} />;

  const { me, tickets, officers, routing, now } = data;
  const due = (t: StaffTicket) => (t.expected_resolution_at ? new Date(t.expected_resolution_at).getTime() : Infinity);
  const open = tickets.filter(t => !isDone(t)).sort((a, b) => due(a) - due(b) || 0);
  const count = (v: View) => open.filter(t => inView(t, v, now)).length;
  const rows = open.filter(t => inView(t, view, now));

  return (
    <div className="space-y-6">
      <RefreshError error={error} onRetry={reload} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-x-6 gap-y-2">
          {VIEWS.filter(([v]) => v !== 'none' || count('none') > 0).map(([v, label]) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); setShown(20); }}
              className={`flex items-baseline gap-2 border-b-[3px] py-2 ${view === v ? 'border-forest font-semibold' : 'border-transparent text-muted hover:text-ink'}`}>
              {label} <span className={`tnum ${v === 'overdue' && count(v) > 0 ? 'marked' : ''}`}>{count(v)}</span>
            </button>
          ))}
        </div>
        <button type="button" className={plainButton} onClick={reload}>Refresh</button>
      </div>
      <p className="text-sm text-muted">Closest deadline first. Due soon means three quarters of the time has passed.</p>

      {rows.length === 0 ? (
        <EmptyState title="Nothing here" message={open.length ? 'No open report fits this view.' : 'There are no open reports.'} />
      ) : (
        <ul className="divide-y divide-line border-t-[1.5px] border-sage">
          {rows.slice(0, shown).map(t => {
            const share = used(t, now);
            const late = isOverdue(t, now);
            return (
              <li key={t.id}>
                <article data-ticket={t.id} className="grid items-center gap-x-8 gap-y-3 py-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto]">
                  <div className="min-w-0">
                    <h3 className="text-lg font-semibold">{t.category} <span className="ml-1 text-sm font-normal text-muted">{shortId(t.id)}</span></h3>
                    <p className="truncate text-muted">{t.description}</p>
                  </div>
                  <div>
                    <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <SlaCountdown expectedResolutionAt={t.expected_resolution_at} status={t.status} variant="full" />
                      {t.expected_resolution_at && <span className="text-sm text-muted">{formatDateTime(t.expected_resolution_at)}</span>}
                    </p>
                    {share !== null && (
                      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-line/70" role="progressbar" aria-label="Time used"
                        aria-valuenow={Math.min(100, Math.round(share * 100))} aria-valuemin={0} aria-valuemax={100}>
                        <div className={`h-full rounded-full ${late ? 'bg-pink' : 'bg-forest'}`} style={{ width: `${Math.min(100, Math.max(0, share * 100))}%` }} />
                      </div>
                    )}
                    {t.escalated_at && <p className="mt-1.5 text-sm text-muted">Raised {formatDateTime(t.escalated_at)}</p>}
                  </div>
                  <div className="text-sm">
                    <StatusBadge ticket={t} hideFlag />
                    <p className="mt-1 text-muted">{officers.find(o => o.id === t.assigned_officer_id)?.name ?? 'Nobody yet'}, {priorityLevel(t.priority_score).toLowerCase()} priority</p>
                  </div>
                  <button type="button" className={`${plainButton} justify-self-start`} onClick={() => setOpenId(t.id)} aria-label={`Open report ${shortId(t.id)}`}>
                    {t.assigned_officer_id ? 'Reassign' : 'Assign'}
                  </button>
                </article>
              </li>
            );
          })}
        </ul>
      )}
      {rows.length > shown && <button type="button" className={plainButton} onClick={() => setShown(shown + 20)}>Show more ({rows.length - shown} left)</button>}

      {tickets.filter(t => t.id === openId).map(t => (
        <TicketPanel key={t.id} ticket={t} officers={officers} routing={routing} role={me.role} onClose={() => setOpenId(null)} onChanged={reload} />
      ))}
    </div>
  );
};

export const EscalationMonitor: React.FC = () => {
  useDocumentTitle('Late reports');
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'rules' ? 'rules' : 'escalations';

  return (
    <Page title="What is late, and what is next" lead="Open reports against their deadlines, and the rules that set those deadlines.">
      <Tabs defaultValue="escalations" value={tab} onChange={v => setParams({ tab: v }, { replace: true })}>
        <TabList>
          <Tab value="escalations">Reports</Tab>
          <Tab value="rules">Deadlines and routing</Tab>
        </TabList>
        <TabPanel value="escalations"><LateReports /></TabPanel>
        <TabPanel value="rules"><RoutingEditor /></TabPanel>
      </Tabs>
    </Page>
  );
};
