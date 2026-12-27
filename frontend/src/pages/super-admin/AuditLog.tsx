import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { Breadcrumbs } from '../../components/ui/Breadcrumbs';
import { Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from '../../components/ui/Dropdown';
import { Table, type Column } from '../../components/ui/Table';
import { useBreadcrumbs } from '../../hooks/useBreadcrumbs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiJson, shortId, useLoad } from '../../lib/staff';
import type { AuditEntry, Officer } from '../../lib/types';
import { LoadError, Spinner, fieldClass, plainButton } from '../dept/ui';

const LIMIT = 500;

const ACTION_LABELS: Record<string, string> = {
  'ticket.create': 'Report filed',
  'ticket.assign': 'Ticket assigned',
  'ticket.status_change': 'Status changed',
  'ticket.resolve': 'Repair submitted',
  'ticket.review': 'Repair reviewed',
  'ticket.delete': 'Ticket deleted',
  'officer.create': 'Officer added',
  'officer.update': 'Officer changed',
  'sla.update': 'Deadlines changed',
  'routing.update': 'Routing changed',
  'staff_request.create': 'Staff access requested',
  'staff_request.approve': 'Staff request approved',
  'staff_request.reject': 'Staff request rejected',
  'citizen.merge': 'Resident accounts merged',
};

const actionLabel = (action: string) =>
  ACTION_LABELS[action] ?? action.replace(/[._]/g, ' ').replace(/^\w/, c => c.toUpperCase());

function describe(details?: Record<string, unknown> | null): string {
  if (!details) return '';
  return Object.entries(details)
    .filter(([, v]) => v !== null && v !== '')
    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${typeof v === 'object' ? JSON.stringify(v) : String(v).replace(/_/g, ' ')}`)
    .join(' · ');
}

/** Local calendar day, to compare with what a date input holds. */
const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('en-CA') : '');

export const AuditLog: React.FC = () => {
  useDocumentTitle('Audit Log');
  const breadcrumbs = useBreadcrumbs();
  const [action, setAction] = useState('all');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data, error, loading, reload } = useLoad(async () => {
    const [entries, officers] = await Promise.all([
      apiJson<AuditEntry[]>(`/api/audit?limit=${LIMIT}`),
      apiJson<Officer[]>('/api/officers').catch(() => [] as Officer[]),
    ]);
    return { entries, names: new Map(officers.map(o => [o.id, o.name])) };
  });

  if (loading) return <Spinner label="Loading the audit log" />;
  if (!data) return <LoadError title="Failed to load audit log" message={error!} onRetry={reload} />;

  const { entries, names } = data;
  const actor = (id?: string | null) => (!id ? 'System' : names.get(id) ?? `User ${shortId(id)}`);
  const needle = search.trim().toLowerCase().replace(/^#/, '');
  const rows = entries.filter(e =>
    (action === 'all' || e.action === action)
    && (!from || day(e.created_at) >= from)
    && (!to || day(e.created_at) <= to)
    && (!needle || `${actionLabel(e.action)} ${actor(e.user_id)} ${e.user_id} ${e.record_id} ${describe(e.details)}`.toLowerCase().includes(needle)));
  const actions = [...new Set(entries.map(e => e.action))].sort();
  const filtered = action !== 'all' || search || from || to;

  const columns: Column<AuditEntry>[] = [
    {
      key: 'time', header: 'When', sortable: true, sortValue: e => (e.created_at ? new Date(e.created_at) : null),
      accessor: e => <span className="whitespace-nowrap text-text-tertiary">{e.created_at ? new Date(e.created_at).toLocaleString('en-IN') : 'Unknown'}</span>,
    },
    { key: 'action', header: 'Action', sortable: true, sortValue: e => actionLabel(e.action), accessor: e => <span className="text-brand-lime font-semibold">{actionLabel(e.action)}</span> },
    { key: 'actor', header: 'By', sortable: true, sortValue: e => actor(e.user_id), accessor: e => actor(e.user_id) },
    {
      key: 'record', header: 'Record',
      accessor: e => <span className="font-mono text-text-tertiary" title={e.record_id ?? ''}>{e.record_id ? `${e.target_table.replace(/s$/, '')} ${shortId(e.record_id)}` : e.target_table}</span>,
    },
    { key: 'details', header: 'Details', accessor: e => <span className="block max-w-[22rem] break-words text-text-tertiary">{describe(e.details) || 'None'}</span> },
  ];

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 min-h-screen">
      <div className="border-b border-panel-border pb-6">
        <Breadcrumbs items={breadcrumbs} />
        <h1 className="text-2xl font-serif italic font-bold">System Audit Trail</h1>
        <p className="text-text-tertiary text-xs mt-1">Who did what, newest first. This page reads the latest {LIMIT} entries.</p>
      </div>

      {error && <p role="alert" className="text-xs text-status-escalated">Refresh failed: {error}</p>}

      <div className="flex flex-wrap items-end gap-3">
        <Dropdown value={action} onChange={setAction}>
          <DropdownTrigger aria-label="Filter by action">{action === 'all' ? 'All actions' : actionLabel(action)}</DropdownTrigger>
          <DropdownMenu minWidth="220px">
            <DropdownItem value="all">All actions</DropdownItem>
            {actions.map(a => <DropdownItem key={a} value={a}>{actionLabel(a)}</DropdownItem>)}
          </DropdownMenu>
        </Dropdown>
        <div className="relative flex-1 min-w-[14rem]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
          <input data-search-input type="search" aria-label="Search the audit log" placeholder="Search by person, record ID or detail"
            value={search} onChange={e => setSearch(e.target.value)} className={`${fieldClass} pl-9`} />
        </div>
        <label className="text-xs text-text-tertiary">From
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={`${fieldClass} block !w-40`} />
        </label>
        <label className="text-xs text-text-tertiary">To
          <input type="date" value={to} onChange={e => setTo(e.target.value)} className={`${fieldClass} block !w-40`} />
        </label>
        <button type="button" className={plainButton} disabled={!filtered} onClick={() => { setAction('all'); setSearch(''); setFrom(''); setTo(''); }}>Clear</button>
        <button type="button" className={plainButton} onClick={reload}>Refresh</button>
      </div>

      <div className="bg-panel-card border border-panel-border rounded-lg overflow-hidden">
        <Table columns={columns} data={rows} keyAccessor={e => String(e.id)} pageSize={25}
          emptyState={entries.length
            ? { title: 'Nothing matches', message: 'Change or clear the filters.' }
            : { title: 'No audit entries found', message: 'Entries appear as tickets are created, assigned and resolved.' }} />
      </div>
    </div>
  );
};
