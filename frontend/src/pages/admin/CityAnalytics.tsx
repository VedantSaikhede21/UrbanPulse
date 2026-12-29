import React from 'react';
import { WardLeaderboard } from '../../components/map/WardLeaderboard';
import { Bars, Figures, LoadError, Notice, Page, RefreshError, Section, Spinner } from '../../components/ui/kit';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { countBy, statusRows } from '../../lib/counts';
import { isDone, isOpen, isOverdue, useLoad } from '../../lib/staff';
import { plural } from '../../lib/time';
import type { WardHealthRow } from '../../lib/uhs';
import type { CityPulse, Ticket } from '../../lib/types';

export const CityAnalytics: React.FC = () => {
  useDocumentTitle('City overview');
  const { data, error, loading, reload } = useLoad(async get => {
    const [tickets, pulse, wards] = await Promise.all([
      get<Ticket[]>('/api/tickets'),
      get<CityPulse>('/api/analytics/city-pulse'),
      get<WardHealthRow[]>('/api/analytics/wards'),
    ]);
    return { tickets, pulse, wards };
  }, 60_000);

  if (loading) return <Spinner label="Loading the city overview" shape={['figures5', 'bars2']} />;
  if (!data) return <LoadError title="The city overview did not load" message={error!} onRetry={reload} />;

  const { tickets, pulse, wards } = data;
  const critical = pulse.critical_wards;
  const late = tickets.filter(t => isOverdue(t)).length;

  return (
    <Page
      title={critical ? `${plural(critical, 'area')} ${critical === 1 ? 'is' : 'are'} in a critical state` : 'No area is in a critical state'}
      lead="Every report in the city over all time, and how each area is doing today."
    >
      <RefreshError error={error} onRetry={reload} />
      {pulse.pulse_alerts.length > 0 && (
        <Notice late title="Needs attention">{pulse.pulse_alerts.map(alert => <p key={alert}>{alert}</p>)}</Notice>
      )}
      <Figures items={[
        { label: 'All reports', value: tickets.length },
        { label: 'Open', value: tickets.filter(isOpen).length },
        { label: 'Late', value: late, late: late > 0 },
        { label: 'Fixed', value: tickets.filter(isDone).length },
        { label: 'Critical areas', value: critical },
      ]} />
      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-2">
        <WardLeaderboard wards={wards} />
        <div className="space-y-12">
          <Section title="What is open most">
            <Bars rows={pulse.trending_categories.map(c => ({ label: c.category, value: c.count }))} empty="No open reports to rank." />
          </Section>
          <Section title="By stage"><Bars rows={statusRows(tickets)} /></Section>
          <Section title="By type, over all time"><Bars rows={countBy(tickets, t => t.category)} /></Section>
        </div>
      </div>
    </Page>
  );
};
