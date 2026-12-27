import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Calendar, CheckCircle2, Clock, RotateCcw } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Breadcrumbs } from '../../components/ui/Breadcrumbs';
import { EmptyState } from '../../components/ui/EmptyState';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import { Tab, TabList, TabPanel, Tabs } from '../../components/ui/Tabs';
import { useBreadcrumbs } from '../../hooks/useBreadcrumbs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  apiJson, formatDateTime, isDone, isOverdue, priorityLevel, shortId, useLoad,
  type Me, type Routing, type StaffTicket,
} from '../../lib/staff';
import type { Officer } from '../../lib/types';
import { TicketPanel } from '../dept/TicketPanel';
import { LoadError, Spinner, StatusBadge, plainButton } from '../dept/ui';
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

const CARDS: { view: View; label: string; tone: string }[] = [
  { view: 'all', label: 'Open tickets', tone: '' },
  { view: 'overdue', label: 'Overdue', tone: 'text-status-escalated' },
  { view: 'soon', label: 'Due soon', tone: 'text-status-progress' },
  { view: 'ontime', label: 'On time', tone: 'text-status-resolved' },
  { view: 'escalated', label: 'Escalated', tone: 'text-status-escalated' },
];

const Escalations: React.FC = () => {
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

  if (loading) return <Spinner label="Loading escalations" />;
  if (!data) return <LoadError title="Failed to load escalation data" message={error!} onRetry={reload} />;

  const { me, tickets, officers, routing, now } = data;
  const due = (t: StaffTicket) => (t.expected_resolution_at ? new Date(t.expected_resolution_at).getTime() : Infinity);
  const open = tickets.filter(t => !isDone(t)).sort((a, b) => due(a) - due(b) || 0);
  const rows = open.filter(t => inView(t, view, now));

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="text-xs text-status-escalated">Refresh failed: {error}</p>}
      <div className="grid grid-cols-5 gap-4">
        {CARDS.map(card => (
          <button type="button" key={card.view} aria-pressed={view === card.view} onClick={() => { setView(card.view); setShown(20); }}
            className={`focus-ring text-left bg-panel-card border p-4 rounded ${view === card.view ? 'border-brand-lime' : 'border-panel-border'}`}>
            <span className="text-[10px] font-mono uppercase tracking-wider text-text-tertiary block">{card.label}</span>
            <span className={`text-2xl font-serif italic font-bold block mt-1 ${card.tone}`}>{open.filter(t => inView(t, card.view, now)).length}</span>
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between text-xs text-text-tertiary">
        <span>
          Closest deadline first. Due soon means three quarters of the time has passed.
          {open.some(t => !t.expected_resolution_at) && (
            <> <button type="button" className="underline" onClick={() => setView('none')}>{open.filter(t => !t.expected_resolution_at).length} without a deadline</button>.</>
          )}
        </span>
        <button type="button" className={plainButton} onClick={reload}><RotateCcw size={12} /> Refresh</button>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={CheckCircle2} title="Nothing here" message={open.length ? 'No open ticket matches this view.' : 'There are no open tickets.'} />
      ) : (
        <div className="space-y-3">
          {rows.slice(0, shown).map(t => {
            const share = used(t, now);
            const late = isOverdue(t, now);
            return (
              <article key={t.id} data-ticket={t.id} className={`bg-panel-card border rounded-lg p-5 space-y-3 ${late ? 'border-status-escalated/30' : 'border-panel-border'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono text-text-tertiary">{shortId(t.id)}</span>
                      {late && (
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-status-escalated/10 text-status-escalated border border-status-escalated/30 flex items-center gap-1">
                          <AlertTriangle size={10} /> Past deadline
                        </span>
                      )}
                      <Badge type="priority" value={priorityLevel(t.priority_score)} />
                      <StatusBadge status={t.status} />
                    </div>
                    <h3 className="font-semibold">{t.category}</h3>
                    <p className="text-sm text-text-secondary">{t.description}</p>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-text-tertiary">
                      <span className="flex items-center gap-1"><Calendar size={12} /> Reported {formatDateTime(t.created_at)}</span>
                      <span className="flex items-center gap-1"><Clock size={12} /> {t.expected_resolution_at ? `Due ${formatDateTime(t.expected_resolution_at)}` : 'No deadline set'}</span>
                      <SlaCountdown expectedResolutionAt={t.expected_resolution_at} status={t.status} />
                      {t.escalated_at && <span className="text-status-escalated">Escalated {formatDateTime(t.escalated_at)}</span>}
                      <span>{officers.find(o => o.id === t.assigned_officer_id)?.name ?? 'Unassigned'}</span>
                    </div>
                  </div>
                  <button type="button" className={plainButton} onClick={() => setOpenId(t.id)} aria-label={`Open ticket ${shortId(t.id)}`}>
                    {t.assigned_officer_id ? 'Reassign' : 'Assign'}
                  </button>
                </div>
                {share !== null && (
                  <div className="h-2 bg-border-default rounded-full overflow-hidden" role="progressbar" aria-label="Time used"
                    aria-valuenow={Math.min(100, Math.round(share * 100))} aria-valuemin={0} aria-valuemax={100}>
                    <div className={`h-full ${late ? 'bg-status-escalated' : share >= 0.75 ? 'bg-status-progress' : 'bg-status-resolved'}`}
                      style={{ width: `${Math.min(100, Math.max(0, share * 100))}%` }} />
                  </div>
                )}
              </article>
            );
          })}
          {rows.length > shown && <button type="button" className={plainButton} onClick={() => setShown(shown + 20)}>Show more ({rows.length - shown} left)</button>}
        </div>
      )}

      {tickets.filter(t => t.id === openId).map(t => (
        <TicketPanel key={t.id} ticket={t} officers={officers} routing={routing} role={me.role} onClose={() => setOpenId(null)} onChanged={reload} />
      ))}
    </div>
  );
};

export const EscalationMonitor: React.FC = () => {
  useDocumentTitle('Escalation Monitor');
  const breadcrumbs = useBreadcrumbs();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'rules' ? 'rules' : 'escalations';

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 min-h-screen">
      <div className="border-b border-panel-border pb-6">
        <Breadcrumbs items={breadcrumbs} />
        <h1 className="text-2xl font-serif italic font-bold">SLA Escalation Monitor</h1>
        <p className="text-text-tertiary text-xs mt-1">Open tickets against their deadlines, and the rules that set them.</p>
      </div>
      <Tabs defaultValue="escalations" value={tab} onChange={v => setParams({ tab: v }, { replace: true })}>
        <TabList>
          <Tab value="escalations">Escalations</Tab>
          <Tab value="rules">Deadlines and routing</Tab>
        </TabList>
        <TabPanel value="escalations" activeTab={tab}><Escalations /></TabPanel>
        <TabPanel value="rules" activeTab={tab}><RoutingEditor /></TabPanel>
      </Tabs>
    </div>
  );
};
