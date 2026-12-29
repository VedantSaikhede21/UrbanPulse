import React, { useState } from 'react';
import { SearchBox } from '../../components/ui/SearchBox';
import { SlaCountdown } from '../../components/ui/SlaCountdown';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Table, type Column } from '../../components/ui/Table';
import { useAuth } from '../../context/AuthContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { formatDateTime, isDone, isOpen, isOverdue, priorityLevel, shortId, useLoad, type StaffTicket } from '../../lib/staff';
import { statusLabel } from '../../lib/ticketStatus';
import { plural } from '../../lib/time';
import type { Officer } from '../../lib/types';
import { TicketPanel } from '../dept/TicketPanel';
import { Figures, LoadError, Page, RefreshError, Section, Spinner, plainButton } from '../../components/ui/kit';

export const AdminDashboard: React.FC = () => {
  useDocumentTitle('Everything at a glance');
  const { role } = useAuth();
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(async get => {
    const [tickets, officers] = await Promise.all([
      get<StaffTicket[]>('/api/tickets'),
      get<Officer[]>('/api/officers'),
    ]);
    return { tickets, officers };
  }, 60_000);

  if (loading) return <Spinner label="Loading the overview" shape={['figures5', 'heading', 'field', 'table']} />;
  if (!data) return <LoadError title="The overview did not load" message={error!} onRetry={reload} />;

  const { tickets, officers } = data;
  const open = tickets.filter(isOpen).length;
  const late = tickets.filter(t => isOverdue(t)).length;
  // The server does not promise an order, so the newest are picked here.
  const recent = [...tickets].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const needle = search.trim().toLowerCase().replace(/^#/, '');
  const officerName = (id?: string | null) => officers.find(o => o.id === id)?.name ?? '';
  // Eight at a glance; a search looks through all of them.
  const rows = needle
    ? recent.filter(t => `${t.id} ${t.category} ${t.description ?? ''} ${statusLabel(t.status)} ${officerName(t.assigned_officer_id)}`.toLowerCase().includes(needle))
    : recent.slice(0, 8);

  const columns: Column<StaffTicket>[] = [
    {
      key: 'category', header: 'Problem',
      accessor: t => <span className="font-semibold">{t.category} <span className="ml-1 text-sm font-normal text-muted">{shortId(t.id)}</span></span>,
    },
    { key: 'status', header: 'Status', accessor: t => <StatusBadge ticket={t} hideFlag /> },
    { key: 'priority', header: 'Priority', accessor: t => <span className={t.priority_score >= 3 ? 'font-semibold' : 'text-muted'}>{priorityLevel(t.priority_score)}</span> },
    { key: 'created', header: 'Sent', accessor: t => <span className="whitespace-nowrap text-muted">{formatDateTime(t.created_at)}</span> },
    { key: 'due', header: 'Deadline', accessor: t => <SlaCountdown expectedResolutionAt={t.expected_resolution_at} status={t.status} /> },
    {
      key: 'open', header: '', align: 'right',
      accessor: t => (
        <button type="button" className={plainButton} aria-label={`Open report ${shortId(t.id)}`}
          onClick={e => { e.stopPropagation(); setOpenId(t.id); }}>Open</button>
      ),
    },
  ];

  return (
    <Page
      title={open ? `${open} of ${tickets.length} reports are open` : 'Nothing is open right now'}
      lead="The whole system on one page: reports, deadlines and the people working on them."
    >
      <RefreshError error={error} onRetry={reload} />
      <Figures items={[
        { label: 'Open', value: open },
        { label: 'Late', value: late, late: late > 0 },
        { label: 'Fixed', value: tickets.filter(isDone).length },
        { label: 'All reports', value: tickets.length },
        // Field officers only, as on the department overview.
        { label: 'Active officers', value: officers.filter(o => o.is_active && o.role === 'officer').length },
      ]} />
      <Section title={needle ? `${plural(rows.length, 'report')} found` : 'Latest reports'}>
        {tickets.length > 0 && <div className="mb-5 flex"><SearchBox label="Search all reports" placeholder="Search all reports by number, problem, stage or officer" value={search} onChange={setSearch} /></div>}
        <Table columns={columns} data={rows} pageSize={needle ? 10 : undefined} keyAccessor={t => t.id} onRowClick={t => setOpenId(t.id)}
          emptyState={needle ? { title: 'Nothing matches', message: 'Change the search.' } : { title: 'No reports yet', message: 'The newest reports appear here.' }} />
      </Section>
      {tickets.filter(t => t.id === openId).map(t => (
        <TicketPanel key={t.id} ticket={t} officers={officers} role={role} onClose={() => setOpenId(null)} onChanged={reload} />
      ))}
    </Page>
  );
};
