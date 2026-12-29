import React, { useState } from 'react';
import { EmptyState } from '../../components/ui/EmptyState';
import { SearchBox } from '../../components/ui/SearchBox';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Table, type Column } from '../../components/ui/Table';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { OPEN_TICKET_STATUSES, RESOLVED_TICKET_STATUSES, statusLabel } from '../../lib/ticketStatus';
import {
  byUrgency, isDone, isOpen, isOverdue, ownOfficers, priorityLevel, shortId, useLoad,
  type Me, type Routing, type StaffTicket,
} from '../../lib/staff';
import { plural } from '../../lib/time';
import type { Officer } from '../../lib/types';
import { ReviewQueue } from './ReviewQueue';
import { TicketPanel } from './TicketPanel';
import { Figures, LoadError, Page, RefreshError, Section, Spinner, fieldClass, plainButton } from '../../components/ui/kit';

export const DepartmentDashboard: React.FC = () => {
  useDocumentTitle('Department overview');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('open');
  const [openId, setOpenId] = useState<string | null>(null);

  const { data, error, loading, reload } = useLoad(async get => {
    const [me, tickets, officers, routing] = await Promise.all([
      get<Me>('/api/me'),
      get<StaffTicket[]>('/api/tickets'),
      get<Officer[]>('/api/officers'),
      get<Routing>('/api/routing').catch(() => null),
    ]);
    return { me, tickets, officers: ownOfficers(officers, me), routing };
  }, 30_000);

  if (loading) return <Spinner label="Loading the department" shape={['figures5', 'heading', 'field', 'table']} />;
  if (!data) return <LoadError title="The department did not load" message={error!} onRetry={reload} />;

  const { me, tickets, officers, routing } = data;
  const officerName = (id?: string | null) => officers.find(o => o.id === id)?.name;
  const needle = search.trim().toLowerCase();
  const unassigned = (t: StaffTicket) => !isDone(t) && !t.assigned_officer_id;
  const matches = (t: StaffTicket) => {
    const inStatus = status === 'all' ? true
      : status === 'open' ? isOpen(t)
      : status === 'overdue' ? isOverdue(t)
      : status === 'unassigned' ? unassigned(t)
      : t.status === status;
    return inStatus && (!needle
      || `${t.id} ${t.category} ${t.description ?? ''} ${officerName(t.assigned_officer_id) ?? ''}`.toLowerCase().includes(needle));
  };
  const rows = tickets.filter(matches).sort(byUrgency);
  const selected = tickets.find(t => t.id === openId);
  const open = tickets.filter(isOpen).length;
  const late = tickets.filter(t => isOverdue(t)).length;
  const nobody = tickets.filter(unassigned).length;

  const columns: Column<StaffTicket>[] = [
    {
      key: 'category', header: 'Problem', sortable: true, sortValue: t => t.category,
      accessor: t => (
        <div className="max-w-[14rem] xl:max-w-[24rem]">
          <p className="font-semibold">{t.category} <span className="ml-1 text-sm font-normal text-muted">{shortId(t.id)}</span></p>
          <p className="truncate text-muted">{t.description}</p>
        </div>
      ),
    },
    {
      key: 'status', header: 'Status', sortable: true, sortValue: t => statusLabel(t.status),
      accessor: t => <StatusBadge ticket={t} hideFlag />,
    },
    { key: 'priority', header: 'Priority', sortable: true, sortValue: t => t.priority_score, accessor: t => <span className={t.priority_score >= 3 ? 'font-semibold' : 'text-muted'}>{priorityLevel(t.priority_score)}</span> },
    {
      key: 'due', header: 'Deadline', sortable: true,
      sortValue: t => (t.expected_resolution_at ? new Date(t.expected_resolution_at) : null),
      accessor: t => <SlaCountdown expectedResolutionAt={t.expected_resolution_at} status={t.status} />,
    },
    {
      key: 'officer', header: 'With', sortable: true, sortValue: t => officerName(t.assigned_officer_id),
      accessor: t => officerName(t.assigned_officer_id) ?? (t.assigned_officer_id ? shortId(t.assigned_officer_id) : <span className="font-semibold">Nobody yet</span>),
    },
    {
      key: 'open', header: '', align: 'right',
      accessor: t => (
        <button type="button" className={plainButton} aria-label={`Open report ${shortId(t.id)}`}
          onClick={e => { e.stopPropagation(); setOpenId(t.id); }}>
          {isDone(t) ? 'View' : t.assigned_officer_id ? 'Reassign' : 'Assign'}
        </button>
      ),
    },
  ];

  return (
    <Page
      title={open === 0 ? 'Nothing is open right now'
        : nobody ? `${plural(nobody, 'report')} ${nobody === 1 ? 'is' : 'are'} waiting for an officer`
        : `All ${open} open reports have an officer`}
      lead={`${me.role === 'dept_head' && me.department ? `${me.department} department` : 'All departments'}. Assign work, check repairs and watch deadlines.`}
    >
      <RefreshError error={error} onRetry={reload} />

      <Figures items={[
        { label: 'Open', value: open },
        { label: 'Late', value: late, late: late > 0 },
        { label: 'Being checked', value: tickets.filter(t => t.status === 'needs_review').length },
        { label: 'All reports', value: tickets.length },
        { label: 'Active officers', value: officers.filter(o => o.is_active && o.role === 'officer').length },
      ]} />

      <ReviewQueue tickets={tickets.filter(t => t.status === 'needs_review').sort(byUrgency)} officers={officers} onDone={reload} />

      <Section title="Reports" note="Highest priority first, then the closest deadline.">
        {tickets.length === 0 ? (
          <EmptyState title="No reports yet" message="Reports appear here once residents send them." />
        ) : (
          <>
            <div className="mb-5 flex flex-wrap gap-3">
              <SearchBox label="Search reports" placeholder="Search by report, problem or officer" value={search} onChange={setSearch} />
              <select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value)} className={`${fieldClass} !w-52`}>
                <option value="open">All open</option>
                <option value="unassigned">Nobody assigned</option>
                <option value="overdue">Late</option>
                {[...OPEN_TICKET_STATUSES, ...RESOLVED_TICKET_STATUSES].map(s => <option key={s} value={s}>{statusLabel(s)}</option>)}
                <option value="all">Everything</option>
              </select>
            </div>
            <Table columns={columns} data={rows} keyAccessor={t => t.id} pageSize={10} onRowClick={t => setOpenId(t.id)}
              emptyState={{ title: 'Nothing matches', message: 'Change the search or the status filter.' }} />
          </>
        )}
      </Section>

      {selected && (
        <TicketPanel ticket={selected} officers={officers} routing={routing} role={me.role}
          onClose={() => setOpenId(null)} onChanged={reload} />
      )}
    </Page>
  );
};
