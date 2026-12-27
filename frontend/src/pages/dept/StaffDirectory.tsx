/** Officers and staff requests: the roster, and the actions an admin has over it. */
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, UserPlus } from 'lucide-react';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { Table, type Column } from '../../components/ui/Table';
import { useToast } from '../../components/ui/Toast';
import {
  ROLE_LABELS, apiJson, formatDateTime, isDone, isManager, ownOfficers, useLoad,
  type Me, type Routing, type StaffTicket,
} from '../../lib/staff';
import type { Officer } from '../../lib/types';
import { LoadError, Modal, Spinner, fieldClass, plainButton, primaryButton } from './ui';

interface StaffRequest {
  id: string;
  name: string;
  email: string | null;
  department: string;
  reason: string | null;
  created_at: string;
}

interface OfficerForm {
  name: string;
  role: string;
  department: string;
  user_id: string;
}

type Editing = { kind: 'create' } | { kind: 'edit'; officer: Officer } | { kind: 'approve'; request: StaffRequest };

export const StaffDirectory: React.FC = () => {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [form, setForm] = useState<OfficerForm>({ name: '', role: 'officer', department: '', user_id: '' });
  const [toggling, setToggling] = useState<Officer | null>(null);
  const [rejecting, setRejecting] = useState<StaffRequest | null>(null);
  const [busy, setBusy] = useState(false);

  const { data, error, loading, reload } = useLoad(async () => {
    const me = await apiJson<Me>('/api/me');
    const [officers, tickets, routing, requests] = await Promise.all([
      apiJson<Officer[]>('/api/officers'),
      apiJson<StaffTicket[]>('/api/tickets'),
      apiJson<Routing>('/api/routing').catch(() => null),
      isManager(me.role)
        ? apiJson<StaffRequest[]>('/api/staff-requests?status=pending').then(
          list => ({ list, error: null as string | null }),
          (err: Error) => ({ list: [] as StaffRequest[], error: err.message }),
        )
        : null,
    ]);
    return { me, officers: ownOfficers(officers, me), tickets, routing, requests };
  });

  if (loading) return <Spinner label="Loading officers" />;
  if (!data) return <LoadError title="Failed to load officer data" message={error!} onRetry={reload} />;

  const { me, officers, tickets, routing, requests } = data;
  const manage = isManager(me.role);
  const departments = routing?.departments ?? [...new Set(officers.map(o => o.department))].sort();
  const roles = ['officer', 'dept_head', 'admin', ...(me.role === 'super_admin' ? ['super_admin'] : [])];
  const load = (id: string) => {
    const mine = tickets.filter(t => t.assigned_officer_id === id);
    return { open: mine.filter(t => !isDone(t)).length, total: mine.length };
  };

  const startCreate = () => {
    setForm({ name: '', role: 'officer', department: departments[0] ?? '', user_id: '' });
    setEditing({ kind: 'create' });
  };
  const startEdit = (officer: Officer) => {
    setForm({ name: officer.name, role: officer.role, department: officer.department, user_id: '' });
    setEditing({ kind: 'edit', officer });
  };
  const startApprove = (request: StaffRequest) => {
    setForm({ name: request.name, role: 'officer', department: request.department, user_id: '' });
    setEditing({ kind: 'approve', request });
  };

  const run = async (path: string, method: string, body: unknown, done: string) => {
    setBusy(true);
    try {
      await apiJson(path, { method, body: JSON.stringify(body) });
      toast({ type: 'success', title: done });
      setEditing(null);
      setToggling(null);
      setRejecting(null);
      await reload();
    } catch (err) {
      toast({ type: 'error', title: 'Not saved', message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const { name, role, department, user_id } = form;
    if (editing.kind === 'create') {
      run('/api/officers', 'POST', { name: name.trim(), role, department, user_id: user_id.trim() || undefined }, `${name.trim()} added`);
    } else if (editing.kind === 'approve') {
      run(`/api/staff-requests/${editing.request.id}`, 'PATCH', { status: 'approved', role, department }, `${editing.request.name} approved`);
    } else {
      // Send only what changed: one's own role is not editable here.
      const changes = Object.fromEntries(
        Object.entries({ name: name.trim(), role, department })
          .filter(([key, value]) => value !== editing.officer[key as 'name' | 'role' | 'department']),
      );
      if (Object.keys(changes).length === 0) return setEditing(null);
      run(`/api/officers/${editing.officer.id}`, 'PATCH', changes, 'Officer updated');
    }
  };

  const needle = search.trim().toLowerCase();
  const rows = officers.filter(o => `${o.name} ${o.department} ${ROLE_LABELS[o.role]} ${o.id}`.toLowerCase().includes(needle));

  const columns: Column<Officer>[] = [
    { key: 'name', header: 'Name', sortable: true, sortValue: o => o.name, accessor: o => <span className="font-medium">{o.name}{o.id === me.id && ' (you)'}</span> },
    { key: 'role', header: 'Role', sortable: true, sortValue: o => ROLE_LABELS[o.role], accessor: o => ROLE_LABELS[o.role] ?? o.role },
    { key: 'department', header: 'Department', sortable: true, sortValue: o => o.department, accessor: o => o.department },
    { key: 'open', header: 'Open tickets', sortable: true, align: 'right', sortValue: o => load(o.id).open, accessor: o => load(o.id).open },
    { key: 'total', header: 'All assigned', sortable: true, align: 'right', sortValue: o => load(o.id).total, accessor: o => load(o.id).total },
    {
      key: 'active', header: 'Access', sortable: true, sortValue: o => (o.is_active ? 'Active' : 'Inactive'),
      accessor: o => <span className={o.is_active ? 'text-status-resolved' : 'text-status-escalated'}>{o.is_active ? 'Active' : 'Inactive'}</span>,
    },
    ...(manage ? [{
      key: 'actions', header: '', align: 'right' as const,
      accessor: (o: Officer) => (
        <div className="flex justify-end gap-2">
          <button type="button" className={plainButton} onClick={() => startEdit(o)} aria-label={`Edit ${o.name}`}>Edit</button>
          <button type="button" className={plainButton} onClick={() => setToggling(o)} disabled={o.id === me.id}
            title={o.id === me.id ? 'You cannot deactivate yourself' : undefined}
            aria-label={`${o.is_active ? 'Deactivate' : 'Activate'} ${o.name}`}>
            {o.is_active ? 'Deactivate' : 'Activate'}
          </button>
        </div>
      ),
    }] : []),
  ];

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="text-xs text-status-escalated">Refresh failed: {error}</p>}

      {requests && (
        <section aria-label="Staff requests" className="space-y-3">
          <h2 className="text-sm font-semibold">Staff requests waiting ({requests.list.length})</h2>
          {requests.error && <p role="alert" className="text-xs text-status-progress">Requests could not be loaded. {requests.error}</p>}
          {!requests.error && requests.list.length === 0 && <p className="text-xs text-text-tertiary">Nobody is waiting for approval.</p>}
          {requests.list.map(r => (
            <div key={r.id} className="flex items-center justify-between gap-4 bg-panel-card border border-status-progress/30 rounded-lg p-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{r.name} <span className="font-normal text-text-tertiary">{r.email}</span></p>
                <p className="text-xs text-text-secondary">{r.department} · asked {formatDateTime(r.created_at)}</p>
                {r.reason && <p className="text-xs text-text-tertiary">{r.reason}</p>}
              </div>
              <div className="flex gap-2 shrink-0">
                <button type="button" className={primaryButton} onClick={() => startApprove(r)} aria-label={`Approve ${r.name}`}>Approve</button>
                <button type="button" className={plainButton} onClick={() => setRejecting(r)} aria-label={`Reject ${r.name}`}>Reject</button>
              </div>
            </div>
          ))}
        </section>
      )}

      <section aria-label="Officers" className="space-y-3">
        <div className="flex gap-3">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
            <input data-search-input type="search" aria-label="Search staff" placeholder="Search by name, department, role or login ID"
              value={search} onChange={e => setSearch(e.target.value)} className={`${fieldClass} pl-9`} />
          </div>
          {manage && (
            <button type="button" className={primaryButton} onClick={startCreate}><UserPlus size={14} /> Add officer</button>
          )}
        </div>
        <div className="bg-panel-card border border-panel-border rounded-lg overflow-hidden">
          <Table columns={columns} data={rows} keyAccessor={o => o.id} pageSize={15}
            emptyState={{ title: officers.length ? 'No one matches' : 'No officers yet', message: officers.length ? 'Change the search.' : 'Add an officer or approve a request.' }} />
        </div>
        {!manage && <p className="text-xs text-text-tertiary">Only a city admin can add or change staff accounts.</p>}
      </section>

      {editing && (
        <Modal onClose={() => setEditing(null)}
          title={editing.kind === 'create' ? 'Add officer' : editing.kind === 'edit' ? `Edit ${editing.officer.name}` : `Approve ${editing.request.name}`}>
          {editing.kind === 'create' && (
            <p className="text-xs text-text-secondary">
              Easiest way: ask the person to sign up on the <Link to="/auth/staff-register" className="text-brand-lime underline">staff registration page</Link>.
              Their request appears here and approving it links their sign-in for you. Add someone by hand only if you have their login ID;
              without it the record can receive tickets but nobody can sign in to it.
            </p>
          )}
          <form onSubmit={submit} className="space-y-3">
            {editing.kind !== 'approve' && (
              <label className="block text-xs text-text-tertiary">Name
                <input required maxLength={100} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={`${fieldClass} mt-1`} />
              </label>
            )}
            <label className="block text-xs text-text-tertiary">Role
              <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })} className={`${fieldClass} mt-1`}
                disabled={editing.kind === 'edit' && (editing.officer.id === me.id || !roles.includes(editing.officer.role))}>
                {[...new Set([...roles, form.role])].map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
            </label>
            <label className="block text-xs text-text-tertiary">Department
              <select required value={form.department} onChange={e => setForm({ ...form, department: e.target.value })} className={`${fieldClass} mt-1`}>
                {[...new Set([...departments, form.department])].filter(Boolean).map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            {editing.kind === 'create' && (
              <label className="block text-xs text-text-tertiary">Login ID (optional)
                <input value={form.user_id} onChange={e => setForm({ ...form, user_id: e.target.value })}
                  pattern="\s*[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\s*"
                  title="A 36 character ID such as 123e4567-e89b-12d3-a456-426614174000" className={`${fieldClass} mt-1 font-mono`} />
              </label>
            )}
            <button type="submit" disabled={busy} className={`${primaryButton} w-full`}>
              {busy ? 'Saving…' : editing.kind === 'approve' ? 'Approve and create account' : 'Save'}
            </button>
          </form>
        </Modal>
      )}

      <ConfirmModal
        isOpen={toggling !== null}
        onClose={() => setToggling(null)}
        onConfirm={() => toggling && run(`/api/officers/${toggling.id}`, 'PATCH', { is_active: !toggling.is_active },
          `${toggling.name} ${toggling.is_active ? 'deactivated' : 'activated'}`)}
        confirmLoading={busy}
        variant={toggling?.is_active ? 'danger' : 'info'}
        title={toggling?.is_active ? `Deactivate ${toggling.name}?` : `Activate ${toggling?.name}?`}
        description={toggling?.is_active
          ? `They lose staff access and cannot be given tickets. ${load(toggling.id).open} open ticket(s) stay in their name until you reassign them.`
          : 'They get their staff access back and can be given tickets.'}
        confirmLabel={toggling?.is_active ? 'Deactivate' : 'Activate'}
      />
      <ConfirmModal
        isOpen={rejecting !== null}
        onClose={() => setRejecting(null)}
        onConfirm={() => rejecting && run(`/api/staff-requests/${rejecting.id}`, 'PATCH', { status: 'rejected' }, 'Request rejected')}
        confirmLoading={busy}
        title={`Reject ${rejecting?.name}?`}
        description="They will not get staff access. They can send a new request later."
        confirmLabel="Reject request"
      />
    </div>
  );
};
