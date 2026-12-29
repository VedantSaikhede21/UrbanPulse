import React from 'react';
import { WardLeaderboard } from '../../components/map/WardLeaderboard';
import { EmptyState } from '../../components/ui/EmptyState';
import { Bars, Figures, LoadError, Page, RefreshError, Section, Spinner } from '../../components/ui/kit';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { isDone, useLoad } from '../../lib/staff';
import { countBy, statusRows } from '../../lib/counts';
import type { WardHealthRow } from '../../lib/uhs';
import type { Ticket } from '../../lib/types';

const SEVERITIES = ['critical', 'high', 'medium', 'low'];

export const DepartmentAnalytics: React.FC = () => {
  useDocumentTitle('Performance');
  const { data, error, loading, reload } = useLoad(async get => {
    const [tickets, wards] = await Promise.all([
      get<Ticket[]>('/api/tickets'),
      get<WardHealthRow[]>('/api/analytics/wards'),
    ]);
    return { tickets, wards };
  }, 60_000);

  if (loading) return <Spinner label="Loading performance" shape={['figures4', 'bars3']} />;
  if (!data) return <LoadError title="Performance did not load" message={error!} onRetry={reload} />;

  const { tickets, wards } = data;
  const categories = countBy(tickets, t => t.category);
  const severities = countBy(tickets, t => t.severity).sort((a, b) => SEVERITIES.indexOf(a.label) - SEVERITIES.indexOf(b.label));
  const fixed = tickets.filter(isDone).length;

  return (
    <Page
      title={tickets.length ? `${Math.round((fixed / tickets.length) * 100)}% of all reports are fixed` : 'Nothing to measure yet'}
      lead="Every report you can see, over all time. Area scores cover the whole city."
    >
      <RefreshError error={error} onRetry={reload} />
      {tickets.length === 0 && wards.length === 0 ? (
        <EmptyState title="No numbers yet" message="Counts appear here once residents send reports." />
      ) : (
        <>
          <Figures items={[
            { label: 'All reports', value: tickets.length },
            { label: 'Fixed', value: fixed },
            { label: 'Types of problem', value: categories.length },
            { label: 'Areas covered', value: wards.length },
          ]} />
          <div className="grid gap-x-16 gap-y-12 lg:grid-cols-3">
            <Section title="By type"><Bars rows={categories} /></Section>
            <Section title="By stage"><Bars rows={statusRows(tickets)} /></Section>
            <Section title="By severity">
              <Bars rows={severities.map(row => ({ ...row, label: row.label.charAt(0).toUpperCase() + row.label.slice(1) }))} />
            </Section>
          </div>
          {wards.length > 0 && <WardLeaderboard wards={wards} />}
        </>
      )}
    </Page>
  );
};
