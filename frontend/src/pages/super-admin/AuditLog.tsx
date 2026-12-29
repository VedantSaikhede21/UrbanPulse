import React, { useState } from 'react';
import { Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from '../../components/ui/Dropdown';
import { SearchBox } from '../../components/ui/SearchBox';
import { Table, type Column } from '../../components/ui/Table';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { shortId, useLoad } from '../../lib/staff';
import type { AuditEntry, Officer } from '../../lib/types';
import { LoadError, Page, RefreshError, Spinner, fieldClass, plainButton } from '../../components/ui/kit';

const LIMIT = 500;

const ACTION_LABELS: Record<string, string> = {
  'ticket.create': 'Report filed',
  'ticket.assign': 'Report assigned',
  'ticket.status_change': 'Status changed',
  'ticket.resolve': 'Repair submitted',
  'ticket.review': 'Repair reviewed',
  'ticket.escalate': 'Raised as late',
  'ticket.retry_triage': 'Agents run again',
  'ticket.resident_answer': 'Resident answered for a repair',
  'ticket.join': 'Resident joined a report',
  'ticket.correct': 'Type corrected',
  'ticket.spam': 'Spam flag changed',
  'ticket.delete': 'Report deleted',
  'officer.create': 'Officer added',
  'officer.update': 'Officer changed',
  'sla.update': 'Deadlines changed',
  'routing.update': 'Routing changed',
  'reputation.verified_report': 'Resident trust raised',
  'reputation.spam_report': 'Resident trust lowered',
  'staff_request.create': 'Staff access requested',
  'staff_request.approve': 'Staff request approved',
  'staff_request.reject': 'Staff request rejected',
  'citizen.link_phone': 'Phone number linked',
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
  useDocumentTitle('Audit log');
  const [action, setAction] = useState('all');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data, error, loading, reload } = useLoad(async get => {
    const [entries, officers] = await Promise.all([
      get<AuditEntry[]>(`/api/audit?limit=${LIMIT}`),
      get<Officer[]>('/api/officers').catch(() => [] as Officer[]),
    ]);
    return { entries, names: new Map(officers.map(o => [o.id, o.name])) };
  }, 60_000);

  if (loading) return <Spinner label="Loading the audit log" shape={['field', 'table']} />;
  if (!data) return <LoadError title="The audit log did not load" message={error!} onRetry={reload} />;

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
      accessor: e => <span className="whitespace-nowrap text-muted">{e.created_at ? new Date(e.created_at).toLocaleString('en-IN') : 'Unknown'}</span>,
    },
    { key: 'action', header: 'What', sortable: true, sortValue: e => actionLabel(e.action), accessor: e => <span className="font-semibold">{actionLabel(e.action)}</span> },
    { key: 'actor', header: 'By', sortable: true, sortValue: e => actor(e.user_id), accessor: e => actor(e.user_id) },
    {
      key: 'record', header: 'Record',
      accessor: e => <span className="text-muted" title={e.record_id ?? ''}>{e.record_id ? `${e.target_table.replace('tickets', 'reports').replace(/s$/, '').replace(/_/g, ' ')} ${shortId(e.record_id)}` : e.target_table}</span>,
    },
    { key: 'details', header: 'Details', accessor: e => <span className="block max-w-[22rem] break-words text-muted">{describe(e.details) || 'None'}</span> },
  ];

  return (
    <Page title="Who did what" lead={`Newest first. This page reads the latest ${LIMIT} entries.`}
      actions={<button type="button" className="btn" onClick={reload}>Refresh</button>}>
      <RefreshError error={error} onRetry={reload} />
      <section aria-label="Entries">
        <div className="mb-6 flex flex-wrap items-end gap-3">
          <SearchBox label="Search the audit log" placeholder="Search by person, record or detail" value={search} onChange={setSearch} />
          <Dropdown value={action} onChange={setAction}>
            <DropdownTrigger aria-label="Filter by action">{action === 'all' ? 'All actions' : actionLabel(action)}</DropdownTrigger>
            <DropdownMenu minWidth="220px">
              <DropdownItem value="all">All actions</DropdownItem>
              {actions.map(a => <DropdownItem key={a} value={a}>{actionLabel(a)}</DropdownItem>)}
            </DropdownMenu>
          </Dropdown>
          <label><span className="field-label">From</span>
            <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={`${fieldClass} !w-40`} />
          </label>
          <label><span className="field-label">To</span>
            <input type="date" value={to} onChange={e => setTo(e.target.value)} className={`${fieldClass} !w-40`} />
          </label>
          {filtered && <button type="button" className={`${plainButton} mb-1`} onClick={() => { setAction('all'); setSearch(''); setFrom(''); setTo(''); }}>Clear</button>}
        </div>
        <Table columns={columns} data={rows} keyAccessor={e => String(e.id)} pageSize={25}
          emptyState={entries.length
            ? { title: 'Nothing matches', message: 'Change or clear the filters.' }
            : { title: 'No entries yet', message: 'Entries appear as reports are sent, assigned and fixed.' }} />
      </section>
    </Page>
  );
};
