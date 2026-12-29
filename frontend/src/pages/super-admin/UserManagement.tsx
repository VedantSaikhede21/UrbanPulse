import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SearchBox } from '../../components/ui/SearchBox';
import { Waiting } from '../../components/ui/Waiting';
import { Table, type Column } from '../../components/ui/Table';
import { Tab, TabList, TabPanel, Tabs } from '../../components/ui/Tabs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { formatDateTime, isDone, shortId, useLoad, type StaffTicket } from '../../lib/staff';
import { plural } from '../../lib/time';
import { StaffDirectory } from '../dept/StaffDirectory';
import { LoadError, Page, RefreshError } from '../../components/ui/kit';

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
  const { data, error, loading, reload } = useLoad(async get => residentsFrom(await get<StaffTicket[]>('/api/tickets')), 60_000);

  if (loading) return <Waiting shape={['field', 'table']} />;
  if (!data) return <LoadError title="The residents did not load" message={error!} onRetry={reload} />;

  const needle = search.trim().toLowerCase().replace(/^#/, '');
  const rows = data.filter(r => `${r.id} ${r.categories.join(' ')}`.toLowerCase().includes(needle));
  const columns: Column<Resident>[] = [
    { key: 'id', header: 'Resident', accessor: r => <span className="font-semibold" title={r.id}>{shortId(r.id)}</span> },
    { key: 'total', header: 'Reports', sortable: true, align: 'right', sortValue: r => r.total, accessor: r => r.total },
    { key: 'open', header: 'Still open', sortable: true, align: 'right', sortValue: r => r.open, accessor: r => r.open },
    { key: 'categories', header: 'Kinds of problem', accessor: r => r.categories.join(', ') },
    { key: 'latest', header: 'Last report', sortable: true, sortValue: r => new Date(r.latest), accessor: r => formatDateTime(r.latest) },
  ];

  return (
    <div>
      <RefreshError error={error} onRetry={reload} />
      <p className="mb-5 text-muted">{plural(data.length, 'resident')} with at least one report. Names and contact details are not shown here.</p>
      <div className="mb-5 flex">
        <SearchBox label="Search residents" placeholder="Search by resident ID or kind of problem" value={search} onChange={setSearch} />
      </div>
      <Table columns={columns} data={rows} keyAccessor={r => r.id} pageSize={15}
        emptyState={{ title: data.length ? 'No one matches' : 'No reports yet', message: data.length ? 'Change the search.' : 'Residents appear once they send a report.' }} />
    </div>
  );
};

export const UserManagement: React.FC = () => {
  useDocumentTitle('People and access');
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'residents' ? 'residents' : 'staff';

  return (
    <Page title="Who can do what" lead="Staff accounts and requests, and the residents who have reported.">
      <Tabs defaultValue="staff" value={tab} onChange={v => setParams({ tab: v }, { replace: true })}>
        <TabList>
          <Tab value="staff">Staff</Tab>
          <Tab value="residents">Residents</Tab>
        </TabList>
        <TabPanel value="staff"><StaffDirectory /></TabPanel>
        <TabPanel value="residents"><Residents /></TabPanel>
      </Tabs>
    </Page>
  );
};
