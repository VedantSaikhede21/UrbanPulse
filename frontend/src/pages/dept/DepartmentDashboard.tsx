import React, { useState } from 'react';
import { CheckCircle2, Search } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import { Table, type Column } from '../../components/ui/Table';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { OPEN_TICKET_STATUSES, RESOLVED_TICKET_STATUSES, statusLabel } from '../../lib/ticketStatus';
import {
  apiJson, byUrgency, isDone, isOpen, isOverdue, ownOfficers, priorityLevel, shortId, useLoad,
  type Me, type Routing, type StaffTicket,
} from '../../lib/staff';
import type { Officer } from '../../lib/types';
import { ReviewQueue } from './ReviewQueue';
import { TicketPanel } from './TicketPanel';
import { LoadError, Spinner, Stat, StatusBadge, fieldClass, plainButton } from './ui';

export const DepartmentDashboard: React.FC = () => {
  useDocumentTitle('Department Dashboard');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('open');
  const [openId, setOpenId] = useState<string | null>(null);

  const { data, error, loading, reload } = useLoad(async () => {
    const [me, tickets, officers, routing] = await Promise.all([
      apiJson<Me>('/api/me'),
      apiJson<StaffTicket[]>('/api/tickets'),
      apiJson<Officer[]>('/api/officers'),
      apiJson<Routing>('/api/routing').catch(() => null),
    ]);
    return { me, tickets, officers: ownOfficers(officers, me), routing };
  }, 30_000);

  if (loading) return <Spinner label="Loading the department" />;
  if (!data) return <LoadError title="Failed to load dashboard" message={error!} onRetry={reload} />;

  const { me, tickets, officers, routing } = data;
  const officerName = (id?: string | null) => officers.find(o => o.id === id)?.name;
  const needle = search.trim().toLowerCase();
  const matches = (t: StaffTicket) => {
    const inStatus = status === 'all' ? true
      : status === 'open' ? isOpen(t)
      : status === 'overdue' ? isOverdue(t)
      : status === 'unassigned' ? !isDone(t) && !t.assigned_officer_id
      : t.status === status;
    return inStatus && (!needle
      || `${t.id} ${t.category} ${t.description ?? ''} ${officerName(t.assigned_officer_id) ?? ''}`.toLowerCase().includes(needle));
  };
  const rows = tickets.filter(matches).sort(byUrgency);
  const selected = tickets.find(t => t.id === openId);

  const columns: Column<StaffTicket>[] = [
    { key: 'id', header: 'Ticket', accessor: t => <span className="font-mono text-text-tertiary">{shortId(t.id)}</span> },
    {
      key: 'category', header: 'Problem', sortable: true, sortValue: t => t.category,
      accessor: t => (
        <div className="max-w-[18rem]">
          <p className="font-medium">{t.category}</p>
          <p className="truncate text-text-tertiary">{t.description}</p>
        </div>
      ),
    },
    {
      key: 'status', header: 'Status', sortable: true, sortValue: t => statusLabel(t.status),
      accessor: t => <StatusBadge status={t.status} />,
    },
    { key: 'priority', header: 'Priority', sortable: true, sortValue: t => t.priority_score, accessor: t => <Badge type="priority" value={priorityLevel(t.priority_score)} /> },
    {
      key: 'due', header: 'Deadline', sortable: true,
      sortValue: t => (t.expected_resolution_at ? new Date(t.expected_resolution_at) : null),
      accessor: t => <SlaCountdown expectedResolutionAt={t.expected_resolution_at} status={t.status} />,
    },
    {
      key: 'officer', header: 'Officer', sortable: true, sortValue: t => officerName(t.assigned_officer_id),
      accessor: t => officerName(t.assigned_officer_id) ?? (t.assigned_officer_id ? shortId(t.assigned_officer_id) : <span className="text-status-progress">Unassigned</span>),
    },
    {
      key: 'open', header: '', align: 'right',
      accessor: t => (
        <button type="button" className={plainButton} aria-label={`Open ticket ${shortId(t.id)}`}
          onClick={e => { e.stopPropagation(); setOpenId(t.id); }}>
          {isDone(t) ? 'View' : t.assigned_officer_id ? 'Reassign' : 'Assign'}
        </button>
      ),
    },
  ];

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 min-h-screen">
      <div className="border-b border-panel-border pb-6">
        <h1 className="text-2xl font-serif italic font-bold">Department Dashboard</h1>
        <p className="text-text-tertiary text-xs mt-1">
          {me.role === 'dept_head' && me.department ? `${me.department} department` : 'All departments'}: assign work, review repairs and watch deadlines.
        </p>
      </div>

      {error && <p role="alert" className="text-xs text-status-escalated">Refresh failed: {error}</p>}

      <div className="grid grid-cols-5 gap-4">
        <Stat label="Total tickets" value={tickets.length} />
        <Stat label="Open" value={tickets.filter(isOpen).length} />
        <Stat label="Overdue" value={tickets.filter(t => isOverdue(t)).length} tone="text-status-escalated" />
        <Stat label="To review" value={tickets.filter(t => t.status === 'needs_review').length} tone="text-status-progress" />
        <Stat label="Active officers" value={officers.filter(o => o.is_active && o.role === 'officer').length} />
      </div>

      <ReviewQueue tickets={tickets.filter(t => t.status === 'needs_review').sort(byUrgency)} officers={officers} onDone={reload} />

      <section aria-label="Tickets" className="space-y-3">
        <h2 className="text-sm font-semibold">Tickets</h2>
        <div className="flex gap-3">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
            <input data-search-input type="search" aria-label="Search tickets" placeholder="Search by ticket, problem or officer"
              value={search} onChange={e => setSearch(e.target.value)} className={`${fieldClass} pl-9`} />
          </div>
          <select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value)} className={`${fieldClass} !w-48`}>
            <option value="open">All open</option>
            <option value="unassigned">Unassigned</option>
            <option value="overdue">Overdue</option>
            {[...OPEN_TICKET_STATUSES, ...RESOLVED_TICKET_STATUSES].map(s => <option key={s} value={s}>{statusLabel(s)}</option>)}
            <option value="all">Everything</option>
          </select>
        </div>
        {tickets.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="No tickets yet" message="Tickets appear here once residents submit reports." />
        ) : (
          <div className="bg-panel-card border border-panel-border rounded-lg overflow-hidden">
            <Table columns={columns} data={rows} keyAccessor={t => t.id} pageSize={10} onRowClick={t => setOpenId(t.id)}
              emptyState={{ title: 'Nothing matches', message: 'Change the search or the status filter.' }} />
          </div>
        )}
      </section>

      {selected && (
        <TicketPanel ticket={selected} officers={officers} routing={routing} role={me.role}
          onClose={() => setOpenId(null)} onChanged={reload} />
      )}
    </div>
  );
};
