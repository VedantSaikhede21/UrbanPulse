import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Breadcrumbs } from '../../components/ui/Breadcrumbs';
import { Table, type Column } from '../../components/ui/Table';
import { Tab, TabList, TabPanel, Tabs } from '../../components/ui/Tabs';
import { useBreadcrumbs } from '../../hooks/useBreadcrumbs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiJson, formatDateTime, isDone, shortId, useLoad, type StaffTicket } from '../../lib/staff';
import { StaffDirectory } from '../dept/StaffDirectory';
import { LoadError, Spinner, fieldClass } from '../dept/ui';

interface Resident {
  id: string;
  total: number;
  open: number;
  categories: string[];
  latest: string;
}

/** There is no resident list on the server, so this is built from who has filed reports. */
function residentsFrom(tickets: StaffTicket[]): Resident[] {
  const byId = new Map<string, Resident>();
  for (const t of tickets) {
    if (!t.citizen_id) continue;
    const r = byId.get(t.citizen_id) ?? { id: t.citizen_id, total: 0, open: 0, categories: [], latest: t.created_at };
    r.total += 1;
    if (!isDone(t)) r.open += 1;
    if (!r.categories.includes(t.category)) r.categories.push(t.category);
    if (t.created_at > r.latest) r.latest = t.created_at;
    byId.set(t.citizen_id, r);
  }
  return [...byId.values()].sort((a, b) => b.latest.localeCompare(a.latest));
}

const Residents: React.FC = () => {
  const [search, setSearch] = useState('');
  const { data, error, loading, reload } = useLoad(async () => residentsFrom(await apiJson<StaffTicket[]>('/api/tickets')));

  if (loading) return <Spinner label="Loading residents" />;
  if (!data) return <LoadError title="Failed to load residents" message={error!} onRetry={reload} />;

  const needle = search.trim().toLowerCase().replace(/^#/, '');
  const rows = data.filter(r => `${r.id} ${r.categories.join(' ')}`.toLowerCase().includes(needle));
  const columns: Column<Resident>[] = [
    { key: 'id', header: 'Resident ID', accessor: r => <span className="font-mono" title={r.id}>{shortId(r.id)}</span> },
    { key: 'total', header: 'Reports', sortable: true, align: 'right', sortValue: r => r.total, accessor: r => r.total },
    { key: 'open', header: 'Still open', sortable: true, align: 'right', sortValue: r => r.open, accessor: r => r.open },
    { key: 'categories', header: 'Kinds of problem', accessor: r => r.categories.join(', ') },
    { key: 'latest', header: 'Last report', sortable: true, sortValue: r => new Date(r.latest), accessor: r => formatDateTime(r.latest) },
  ];

  return (
    <div className="space-y-3">
      <p className="text-xs text-text-tertiary">{data.length} resident{data.length === 1 ? '' : 's'} with at least one report. Names and contact details are not shown here.</p>
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
        <input data-search-input type="search" aria-label="Search residents" placeholder="Search by resident ID or kind of problem"
          value={search} onChange={e => setSearch(e.target.value)} className={`${fieldClass} pl-9`} />
      </div>
      <div className="bg-panel-card border border-panel-border rounded-lg overflow-hidden">
        <Table columns={columns} data={rows} keyAccessor={r => r.id} pageSize={15}
          emptyState={{ title: data.length ? 'No one matches' : 'No reports yet', message: data.length ? 'Change the search.' : 'Residents appear once they file a report.' }} />
      </div>
    </div>
  );
};

export const UserManagement: React.FC = () => {
  useDocumentTitle('User Management');
  const breadcrumbs = useBreadcrumbs();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'residents' ? 'residents' : 'staff';

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 min-h-screen">
      <Breadcrumbs items={breadcrumbs} />
      <div className="border-b border-border-default pb-6">
        <h1 className="text-2xl font-serif italic font-bold">User Management</h1>
        <p className="text-text-tertiary text-xs mt-1">Staff accounts and requests, and the residents who have reported.</p>
      </div>
      <Tabs defaultValue="staff" value={tab} onChange={v => setParams({ tab: v }, { replace: true })}>
        <TabList>
          <Tab value="staff">Staff</Tab>
          <Tab value="residents">Residents</Tab>
        </TabList>
        <TabPanel value="staff" activeTab={tab}><StaffDirectory /></TabPanel>
        <TabPanel value="residents" activeTab={tab}><Residents /></TabPanel>
      </Tabs>
    </div>
  );
};
